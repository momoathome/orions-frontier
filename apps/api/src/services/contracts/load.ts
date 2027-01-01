import type { ResourceMap } from '@orions-frontier/shared';
import { calculateInfluence, CONTRACTS, spacecrafts } from '@orions-frontier/game-config';
import { getDb } from '../../lib/db/index.js';
import type { GameExecutionContext } from '../../lib/game-execution-context.js';
import { utcDay } from '../../lib/utc-day.js';
import { sumArrivedCargo } from '../fleet/index.js';
import {
  getBuildSlots,
  getResearchState,
  getStationHangar,
  listActiveStationsByUser,
  listBuildingLevelsByStations,
  listSpacecraftAmountsByStations,
  listStationResourcesByStations,
} from '../station/index.js';
import { sumMineableReserves } from '../world/index.js';
import { valueOf, type ContractPlayer, type ContractStation } from './player.js';

const HOUR_MS = 60 * 60 * 1_000;
const MINERS = spacecrafts.filter(({ role }) => role === 'miner').map(({ key }) => key);

/** The day whose offers are open at `now`. */
export const contractDay = (now: Date): string =>
  utcDay(new Date(now.getTime() - CONTRACTS.DAY_STARTS_AT * HOUR_MS));

/**
 * What the miners bring home per hour, with what a full storage lost, or a full warehouse would make
 * a contract easier. Salvage is luck and does not count.
 */
async function miningRateOver(hours: number, userId: string, now: Date): Promise<ResourceMap> {
  const period = { since: new Date(now.getTime() - hours * HOUR_MS), until: now };
  const db = getDb();
  const rows = await Promise.all([
    sumArrivedCargo(db, userId, period, 'cargoManifest', ['mining_return'], MINERS),
    sumArrivedCargo(db, userId, period, 'cargoLost', ['mining_return'], MINERS),
  ]);
  const rate: ResourceMap = {};
  for (const { resourceKey, amount } of rows.flat()) {
    rate[resourceKey] = (rate[resourceKey] ?? 0) + amount / hours;
  }
  return rate;
}

/** The long-term rate, or the recent one if the player has grown beyond it. */
async function miningRate(userId: string, founded: Date, now: Date): Promise<ResourceMap> {
  const { RECENT, LONG } = CONTRACTS.RATE_HOURS;
  const age = (now.getTime() - founded.getTime()) / HOUR_MS;
  const [recent, long] = await Promise.all([
    miningRateOver(RECENT, userId, now),
    miningRateOver(Math.min(LONG, Math.max(RECENT, age)), userId, now),
  ]);
  return valueOf(recent) > valueOf(long) ? recent : long;
}

/**
 * The player as the Relay sees them; null without a standing station. Running and queued upgrades
 * and research count as done, or a contract would pay for what is already ordered.
 */
export async function loadContractPlayer(userId: string, context: GameExecutionContext) {
  const db = getDb();
  const rows = await listActiveStationsByUser(db, userId);
  if (rows.length === 0) return null;
  const ids = rows.map(({ id }) => id);
  const founded = new Date(Math.min(...rows.map(({ createdAt }) => createdAt.getTime())));
  const ships = await listSpacecraftAmountsByStations(db, ids);
  const owned = ships.filter(({ amount }) => amount > 0).map((ship) => ship.spacecraftKey);
  const [levels, stocks, research, minedPerHour, reachableReserves, details] = await Promise.all([
    listBuildingLevelsByStations(db, ids),
    listStationResourcesByStations(db, ids),
    getResearchState(userId, context),
    miningRate(userId, founded, context.now),
    sumMineableReserves(userId, owned),
    Promise.all(
      ids.map(async (id) => ({
        slots: await getBuildSlots(id, context.now),
        hangar: await getStationHangar(id),
      }))
    ),
  ]);

  const stations = ids.flatMap((id, index): ContractStation[] => {
    const detail = details[index];
    if (!detail) return [];
    const { slots, hangar } = detail;
    const ordered = [...slots.running, ...slots.queue];
    const level = (key: string) =>
      Math.max(
        levels.find((row) => row.stationId === id && row.buildingKey === key)?.level ?? 0,
        ...ordered.filter((job) => job.key === key).map((job) => job.targetLevel)
      );
    return [
      {
        id,
        buildings: {
          core: level('core'),
          shipyard: level('shipyard'),
          warehouse: level('warehouse'),
          scanner: level('scanner'),
          hangar: level('hangar'),
          laboratory: level('laboratory'),
        },
        defenses: {
          armor_plating: level('armor_plating'),
          guardian_cannon: level('guardian_cannon'),
          defense_drones: level('defense_drones'),
          minefield: level('minefield'),
        },
        stock: Object.fromEntries(
          stocks
            .filter((row) => row.stationId === id)
            .map(({ resourceKey, amount }) => [resourceKey, amount])
        ),
        freeCrew: Math.max(0, hangar.capacity - hangar.used),
      },
    ];
  });
  const fleet: Record<string, number> = {};
  for (const { spacecraftKey, amount } of ships) {
    fleet[spacecraftKey] = (fleet[spacecraftKey] ?? 0) + amount;
  }
  const player: ContractPlayer = {
    // As in the ranking: what stands now, without what is only ordered.
    influence: calculateInfluence({
      levels: levels.map(({ buildingKey: key, level }) => ({ key, level })),
      research: Object.fromEntries(
        research.technologies.map(({ definition, level }) => [definition.key, level])
      ),
      spacecrafts: ships.map(({ spacecraftKey: key, amount }) => ({ key, amount })),
    }).total,
    stations,
    research: Object.fromEntries(
      research.technologies.map(({ definition, queuedLevel }) => [definition.key, queuedLevel])
    ),
    minedPerHour,
    reachableReserves,
    fleet,
  };
  return { player, stationNames: new Map(rows.map(({ id, name }) => [id, name])) };
}
