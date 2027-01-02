import {
  AppError,
  ErrorCode,
  type AdminAddBotsRequest,
  type AdminBotActionRequest,
  type AdminBotArrivals,
  type AdminBotSettings,
  type AdminChange,
  type AdminFreeSlot,
} from '@orions-frontier/shared';
import { getDb, type Tx } from '../../lib/db/index.js';
import { createRealtimeExecutionContext, gameNow } from '../../lib/game-execution-context.js';
import { calcDistance } from '../../lib/travel.js';
import { closeAccount } from '../account/index.js';
import { insertAdminAction } from '../auth/index.js';
import {
  BOT_REACH,
  type BotSettingsRow,
  claimArrivalNumber,
  countBotsByStrength,
  deleteBotController,
  findBotControllerForUpdate,
  findBotSettings,
  findBotSettingsForUpdate,
  isActivePlayer,
  settleBot,
  SLOTS_KEPT_FREE,
  updateBotController,
  updateBotSettings,
} from '../bot/index.js';
import { findOpenAttackLandsAt } from '../combat/index.js';
import { listFreeSpawnSlots } from '../map/index.js';
import { listActiveStationOwners, listActiveStationsByUser } from '../station/index.js';

/** The panel names this many stations with the fewest bots in reach. */
const FEWEST_SHOWN = 10;

const refuse = (message: string) => new AppError(ErrorCode.INVALID_INPUT, message);

const toSettings = (row: BotSettingsRow): AdminBotSettings => ({
  enabled: row.enabled,
  intervalMinutes: row.intervalMinutes,
  nearPlayersShare: row.nearPlayersShare,
  maxBots: row.maxBots,
  mix: { weak: row.weakShare, even: row.evenShare, strong: row.strongShare },
});

/** How new bots arrive, how many there are, and the active players' stations with few in reach. */
export async function getBotArrivals(now = gameNow()): Promise<AdminBotArrivals> {
  const db = getDb();
  const [settings, present, slots, stations] = await Promise.all([
    findBotSettings(db),
    countBotsByStrength(db),
    listFreeSpawnSlots(db, { keepFree: SLOTS_KEPT_FREE }),
    listActiveStationOwners(db),
  ]);
  const bots = stations.filter((station) => station.role === 'bot');
  const reach = stations
    .filter((station) => isActivePlayer(station, now))
    .map(({ stationId, name, x, y, userId, username, role }) => ({
      id: stationId,
      name,
      x,
      y,
      owner: { id: userId, name: username, role },
      bots: bots.filter((bot) => calcDistance({ x, y }, bot) <= BOT_REACH).length,
    }))
    .sort((a, b) => a.bots - b.bots);
  return {
    settings: toSettings(settings),
    bots: present.weak + present.even + present.strong,
    nextArrivalAt: settings.enabled ? (settings.nextArrivalAt?.toISOString() ?? null) : null,
    slotsForBots: slots.length,
    reach: { distance: BOT_REACH, stations: reach.length, fewest: reach.slice(0, FEWEST_SHOWN) },
  };
}

/** known-limit: lists every free slot of the world, as for moving a station. */
export async function listSlotsForBots(): Promise<AdminFreeSlot[]> {
  return (await listFreeSpawnSlots(getDb())).map(({ slot, sectorX, sectorY }) => ({
    id: slot.id,
    sectorX,
    sectorY,
    x: slot.x,
    y: slot.y,
  }));
}

/** Every setting that differs, for the log. */
function changesOf(before: AdminBotSettings, after: AdminBotSettings): AdminChange {
  const mixOf = ({ mix }: AdminBotSettings) => `${mix.weak} / ${mix.even} / ${mix.strong}`;
  const fields = [
    { field: 'enabled', from: before.enabled, to: after.enabled },
    { field: 'interval_minutes', from: before.intervalMinutes, to: after.intervalMinutes },
    { field: 'near_players_share', from: before.nearPlayersShare, to: after.nearPlayersShare },
    { field: 'max_bots', from: before.maxBots, to: after.maxBots },
    { field: 'mix', from: mixOf(before), to: mixOf(after) },
  ];
  return fields.filter(({ from, to }) => from !== to);
}

/** Changes how bots arrive and logs it, both or neither. */
export async function saveBotSettings(
  adminId: string,
  settings: AdminBotSettings,
  now = gameNow()
): Promise<void> {
  await getDb().transaction(async (tx) => {
    const before = toSettings(await findBotSettingsForUpdate(tx));
    const change = changesOf(before, settings);
    if (change.length === 0) return;
    const { enabled, intervalMinutes, nearPlayersShare, maxBots, mix } = settings;
    const restarts = !before.enabled || before.intervalMinutes !== intervalMinutes;
    await updateBotSettings(tx, {
      enabled,
      intervalMinutes,
      nearPlayersShare,
      maxBots,
      weakShare: mix.weak,
      evenShare: mix.even,
      strongShare: mix.strong,
      ...(restarts ? { nextArrivalAt: new Date(now.getTime() + intervalMinutes * 60_000) } : {}),
    });
    await insertAdminAction(tx, { adminId, action: 'bot_settings', change, createdAt: now });
  });
}

/**
 * Settles bots at once, until the limit is reached or no slot fits; says how many.
 * known-limit: the entry in the log follows the last bot, so a crash in between leaves none.
 */
export async function addBots(
  adminId: string,
  { count, strength, profile, place }: AdminAddBotsRequest,
  now = gameNow()
): Promise<number> {
  const db = getDb();
  const context = createRealtimeExecutionContext(now);
  const settings = await findBotSettings(db);
  let added = 0;
  while (added < count) {
    const key = `orion-arrival-${await claimArrivalNumber(db)}`;
    if (!(await settleBot({ key, place, strength, profile }, settings, context))) break;
    added += 1;
  }
  if (added === 0) {
    throw refuse('No bot was added: the limit is reached, or no free slot fits');
  }
  await db.transaction((tx) =>
    insertAdminAction(tx, {
      adminId,
      action: 'add_bots',
      change: [{ field: 'bots', from: null, to: added }],
      createdAt: now,
    })
  );
  return added;
}

const noBot = () => new AppError(ErrorCode.NOT_FOUND, 'No such bot');

async function removeBot(tx: Tx, botId: string, now: Date) {
  // known-limit: an attack launched in this very moment slips through; its fleet flies home.
  for (const { id } of await listActiveStationsByUser(tx, botId)) {
    if (await findOpenAttackLandsAt(tx, id)) {
      throw refuse('An attack on or from a station of this bot is under way');
    }
  }
  const closed = await closeAccount(
    tx,
    botId,
    (user) => {
      if (user?.role !== 'bot' || user.status !== 'active') throw noBot();
    },
    createRealtimeExecutionContext(now)
  );
  await deleteBotController(tx, botId);
  return closed;
}

/** Adjusts or removes a bot and logs it, both or neither. Applies from its next decision. */
export async function applyBotAction(
  adminId: string,
  botId: string,
  request: AdminBotActionRequest,
  now = gameNow()
): Promise<void> {
  await getDb().transaction(async (tx) => {
    const entry = { adminId, userId: botId, action: request.action, createdAt: now };
    if (request.action === 'remove_bot') {
      // After the account, which takes its earlier entries with it.
      const { username } = await removeBot(tx, botId, now);
      await insertAdminAction(tx, { ...entry, previousName: username });
      return;
    }
    const controller = await findBotControllerForUpdate(tx, botId);
    if (!controller) throw noBot();
    if (request.action === 'bot_strength') {
      const { strength } = request;
      if (controller.strength === strength) throw refuse('The bot already has this strength');
      await updateBotController(tx, botId, { strength });
      const change = [{ field: 'strength', from: controller.strength, to: strength }];
      await insertAdminAction(tx, { ...entry, change });
      return;
    }
    const { profile } = request;
    if (controller.profile === profile) throw refuse('The bot already has this profile');
    // What it learned belongs to the old profile.
    await updateBotController(tx, botId, { profile, categoryWeights: null });
    const change = [{ field: 'profile', from: controller.profile, to: profile }];
    await insertAdminAction(tx, { ...entry, change });
  });
}
