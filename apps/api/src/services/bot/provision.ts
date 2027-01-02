import { AppError, ErrorCode } from '@orions-frontier/shared';
import { getDb, type QueryDb } from '../../lib/db/index.js';
import type { BotProfile, BotStrength } from '../../lib/db/schema/bot-controllers.js';
import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import { SeededRng } from '../../lib/world-gen/rng.js';
import { findUserByEmail, insertUser } from '../auth/index.js';
import { listFreeSpawnSlots } from '../map/index.js';
import { createStation, listActiveStationOwners, listStationIdsByUser } from '../station/index.js';
import { type BotPlace, chooseSlot, type SettledStation, SLOTS_KEPT_FREE } from './placement.js';
import {
  GOAL_BOT_STRATEGY,
  GOAL_BOT_STRATEGY_VERSION,
  profileForKey,
  strengthsBehindMix,
} from './profiles.js';
import {
  countBotsByStrength,
  insertBotControllerIfAbsent,
} from './repositories/bot-controllers.js';
import {
  type BotSettingsRow,
  claimBotArrival,
  findBotSettings,
  scheduleFirstArrival,
} from './repositories/bot-settings.js';

const DAY_MS = 24 * 3_600_000;
/** A player seen within this time is active and attracts bots. */
const ACTIVE_MS = 7 * DAY_MS;
/** A new player gets no strong bot in reach for this long. */
const NEWCOMER_MS = 3 * DAY_MS;
const BOTS_PER_NEW_PLAYER = 2;
/** Another founder may take the chosen slot first; then the bot looks again. */
const PLACE_ATTEMPTS = 3;

const BOT_CALLSIGNS = [
  'Kestrel',
  'Falcon',
  'Heron',
  'Osprey',
  'Raven',
  'Wren',
  'Condor',
  'Merlin',
  'Talon',
  'Anvil',
  'Flint',
  'Cobalt',
  'Granite',
  'Basalt',
  'Quarry',
  'Bastion',
  'Atlas',
  'Vega',
  'Rigel',
  'Lyra',
  'Draco',
  'Nova',
  'Pulsar',
  'Halo',
  'Ember',
  'Frost',
  'Drift',
  'Static',
  'Ridge',
  'Harbor',
  'Beacon',
  'Lantern',
  'Nomad',
  'Ranger',
  'Warden',
  'Pilgrim',
  'Rook',
  'Bishop',
  'Mason',
  'Tinker',
] as const;

/** Short commander callsign such as "Kestrel-42", fixed by world seed, bot and attempt. */
export function botUsername(worldSeed: string, botKey: string, attempt: number) {
  const rng = new SeededRng(`${worldSeed}:bot-name:${botKey}:${attempt}`);
  return `${rng.pick(BOT_CALLSIGNS)}-${rng.nextInt(10, 99)}`;
}

/** Whether the owner of a station is a player who looked in lately. */
export const isActivePlayer = (
  owner: { role: string; joinedAt: Date; lastSeenAt: Date | null },
  now: Date
): boolean =>
  owner.role !== 'bot' &&
  now.getTime() - (owner.lastSeenAt ?? owner.joinedAt).getTime() <= ACTIVE_MS;

/** Every standing station as the placement sees it. */
async function listSettledStations(db: QueryDb, now: Date): Promise<SettledStation[]> {
  return (await listActiveStationOwners(db)).map((station) => {
    const isBot = station.role === 'bot';
    return {
      x: station.x,
      y: station.y,
      owner: isBot ? 'bot' : 'player',
      active: isActivePlayer(station, now),
      newcomer: !isBot && now.getTime() - station.joinedAt.getTime() <= NEWCOMER_MS,
    };
  });
}

export interface NewBot {
  /** The bot's stable identity: the same key never brings a second bot. */
  key: string;
  place: BotPlace | { slotId: string };
  /** Without one, the strength that lags furthest behind the mix and fits the place. */
  strength?: BotStrength | undefined;
  profile?: BotProfile | undefined;
}

/**
 * Settles one bot with its account, controller and station; false if the limit is reached, no slot
 * fits or the bot exists already. Bots never open a sector.
 */
export async function settleBot(
  bot: NewBot,
  settings: BotSettingsRow,
  context: GameExecutionContext
): Promise<boolean> {
  const db = getDb();
  // The email is the bot's identity; the display name retries when another user has it.
  const email = `${bot.key}@system.invalid`;
  let user = await findUserByEmail(db, email);
  // A rerun keeps the bot's station; a destroyed one stays destroyed.
  if (user && (await listStationIdsByUser(db, user.id)).length > 0) return false;
  const present = await countBotsByStrength(db);
  // known-limit: bots settled in the same moment can pass the limit by one or two.
  if (!user && present.weak + present.even + present.strong >= settings.maxBots) return false;
  const strengths = bot.strength
    ? [bot.strength]
    : strengthsBehindMix(present, {
        weak: settings.weakShare,
        even: settings.evenShare,
        strong: settings.strongShare,
      });

  for (let attempt = 0; attempt < PLACE_ATTEMPTS; attempt += 1) {
    const { place } = bot;
    let slotId: string | undefined;
    let strength = strengths[0];
    if (typeof place === 'object' && 'slotId' in place) {
      ({ slotId } = place);
    } else {
      const rng = new SeededRng(`${context.worldSeed}:bot-place:${bot.key}:${attempt}`);
      const slots = (await listFreeSpawnSlots(db, { keepFree: SLOTS_KEPT_FREE })).map(
        (row) => row.slot
      );
      const stations = await listSettledStations(db, context.now);
      for (strength of strengths) {
        slotId = chooseSlot(rng, slots, stations, place, strength)?.id;
        if (slotId) break;
      }
    }
    if (!slotId) return false;

    for (let name = 0; !user && name < 5; name += 1) {
      user = await insertUser(db, {
        id: context.nextId('user'),
        username: botUsername(context.worldSeed, bot.key, name),
        email,
        passwordHash: `disabled:${context.nextId('disabled-password')}`,
        role: 'bot',
        createdAt: context.now,
        updatedAt: context.now,
      });
    }
    user ??= await findUserByEmail(db, email);
    // A player who registered this name or email is not a bot and gets no bot station.
    if (user?.role !== 'bot') return false;
    await insertBotControllerIfAbsent(db, {
      userId: user.id,
      strategy: GOAL_BOT_STRATEGY,
      strategyVersion: GOAL_BOT_STRATEGY_VERSION,
      profile: bot.profile ?? profileForKey(bot.key),
      strength,
      nextDecisionAt: context.now,
      updatedAt: context.now,
    });
    try {
      await createStation(
        user.id,
        {
          name: user.username,
          kind: 'bot',
          slotId,
          // The operator may use the last free slots.
          keepFree: typeof place === 'object' && 'slotId' in place ? 0 : SLOTS_KEPT_FREE,
        },
        context
      );
      return true;
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== ErrorCode.ALREADY_EXISTS) throw error;
      // A parallel run founded it.
      if ((await listStationIdsByUser(db, user.id)).length > 0) return false;
    }
  }
  return false;
}

/**
 * Settles the player's bots in reach of the first station, a weak one and one by the mix. Without a
 * free slot there are fewer or none. Safe to run twice.
 */
export async function seedBotsForNewPlayer(
  userId: string,
  station: { x: number; y: number },
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<void> {
  const db = getDb();
  if ((await listStationIdsByUser(db, userId)).length !== 1) return;
  const settings = await findBotSettings(db);
  const playerKey = userId.replaceAll('-', '').slice(0, 24);
  for (let index = 1; index <= BOTS_PER_NEW_PLAYER; index += 1) {
    await settleBot(
      {
        key: `orion-bot-${playerKey}-${index}`,
        place: { x: station.x, y: station.y },
        strength: index === 1 ? 'weak' : undefined,
      },
      settings,
      context
    );
  }
}

/**
 * Settles one bot when its time has come. The claim comes first, so no arrival happens twice; one
 * whose process stops in between is lost. After a long downtime one bot arrives, not several.
 */
export async function runBotArrivalTick(
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<boolean> {
  const db = getDb();
  const settings = await findBotSettings(db);
  if (!settings.enabled) return false;
  const next = new Date(context.now.getTime() + settings.intervalMinutes * 60_000);
  if (!settings.nextArrivalAt) {
    await scheduleFirstArrival(db, next);
    return false;
  }
  if (settings.nextArrivalAt > context.now) return false;
  const claimed = await claimBotArrival(db, context.now, next);
  if (!claimed) return false;

  const key = `orion-arrival-${claimed.arrivals}`;
  const roll = new SeededRng(`${context.worldSeed}:bot-arrival:${key}`).nextInt(1, 100);
  const place = roll <= claimed.nearPlayersShare ? 'near_players' : 'anywhere';
  return settleBot({ key, place }, claimed, context);
}
