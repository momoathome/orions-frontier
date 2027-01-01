import {
  required,
  type AdminContractOffer,
  type AdminContracts,
  type AdminContractTarget,
} from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import { addDays } from '../../lib/utc-day.js';
import { listPlayersWithActivity } from '../auth/index.js';
import {
  contractDay,
  drawOffers,
  incomeOf,
  loadContractPlayer,
  targetKey,
  valueOf,
  type ContractTarget,
} from '../contracts/index.js';
import { cached } from './cache.js';

/** Today and two more, to see how much the offers vary. */
const DAYS = 3;
const VISITED_WITHIN_MS = 7 * 24 * 60 * 60 * 1_000;
/** known-limit: one player after the other, so the list ends here; add pages with more players. */
const MAX_PLAYERS = 50;

/** Only what the panel shows, with the station's name instead of its id. */
function describeTarget(
  target: ContractTarget,
  stationNames: ReadonlyMap<string, string>
): AdminContractTarget {
  switch (target.kind) {
    case 'mining': {
      const { kind, resourceKey, amount, atCurrentPace } = target;
      return { kind, resourceKey, amount, atCurrentPace };
    }
    case 'building':
    case 'defense': {
      const { stationId, ...rest } = target;
      return { ...rest, station: required(stationNames.get(stationId), 'station name') };
    }
    case 'research':
      return target;
    case 'shipyard': {
      const { kind, spacecraftKey, amount } = target;
      return { kind, spacecraftKey, amount };
    }
  }
}

/** The offers of the days, each knowing the day before; the first one has none before it. */
function drawDays(
  userId: string,
  { player, stationNames }: NonNullable<Awaited<ReturnType<typeof loadContractPlayer>>>,
  days: readonly string[]
): AdminContractOffer[][] {
  let yesterday = new Set<string>();
  return days.map((day) => {
    const offers = drawOffers(player, userId, day, yesterday);
    yesterday = new Set(offers.map(({ target }) => targetKey(target)));
    return offers.map(({ target, effort, hours, value, reward }) => ({
      target: describeTarget(target, stationNames),
      effort,
      hours,
      value,
      reward: { resources: reward.resources, spacecraft: reward.spacecraft, goal: reward.goal },
    }));
  });
}

/** Trial run of the Orion Relay: draws offers for the real players and stores nothing. */
export async function computeContracts(context: GameExecutionContext): Promise<AdminContracts> {
  const { now } = context;
  const today = contractDay(now);
  const days = Array.from({ length: DAYS }, (_, index) => addDays(today, index));
  const visitOf = ({ lastSeenAt }: { lastSeenAt: Date | null }) => lastSeenAt?.getTime() ?? 0;
  const users = (await listPlayersWithActivity(getDb(), today))
    .filter((user) => user.status === 'active' && now.getTime() - visitOf(user) < VISITED_WITHIN_MS)
    .sort((a, b) => visitOf(b) - visitOf(a));

  const players: AdminContracts['players'] = [];
  for (const { id, username } of users) {
    if (players.length >= MAX_PLAYERS) break;
    const loaded = await loadContractPlayer(id, context);
    if (!loaded) continue;
    const { influence, minedPerHour } = loaded.player;
    const income = incomeOf(loaded.player);
    players.push({
      id,
      name: username,
      influence,
      income,
      incomeIsFloor: income > valueOf(minedPerHour),
      minedPerHour,
      offers: drawDays(id, loaded, days),
    });
  }
  return { computedAt: now.toISOString(), days, players };
}

const load = cached((_: 'all') => computeContracts(createRealtimeExecutionContext()));

export const getContracts = () => load('all');
