import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import { getDb } from '../../lib/db/index.js';
import { SeededRng } from '../../lib/world-gen/rng.js';
import {
  countBotsByStrength,
  insertBotControllerIfAbsent,
} from './repositories/bot-controllers.js';
import { listFreeSpawnSlots } from '../map/index.js';
import { findUserByEmail, insertUser } from '../auth/index.js';
import { createStation, listStationIdsByUser } from '../station/index.js';
import {
  GOAL_BOT_STRATEGY,
  GOAL_BOT_STRATEGY_VERSION,
  profileForKey,
  strengthBehindMix,
} from './profiles.js';

/** 1 or 2 bots, fixed by world seed and player. */
export const botCountForPlayer = (worldSeed: string, userId: string) =>
  new SeededRng(`${worldSeed}:bots:${userId}`).nextInt(1, 2);

const STRENGTH_MIX = { weak: 60, even: 30, strong: 10 };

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

/** Short commander callsign such as "Kestrel-42", fixed by world seed, player, bot and attempt. */
export function botUsername(worldSeed: string, userId: string, index: number, attempt: number) {
  const rng = new SeededRng(`${worldSeed}:bot-name:${userId}:${index}:${attempt}`);
  return `${rng.pick(BOT_CALLSIGNS)}-${rng.nextInt(10, 99)}`;
}

/**
 * Settles the player's bots on free slots of the player's sector. Only the first station brings
 * bots, and a full sector gets fewer or none: bots never open a sector. Safe to run twice.
 */
export async function seedBotsForNewPlayer(
  userId: string,
  sectorId: string,
  context: GameExecutionContext = createRealtimeExecutionContext()
): Promise<void> {
  const db = getDb();
  if ((await listStationIdsByUser(db, userId)).length !== 1) return;

  const playerKey = userId.replaceAll('-', '');
  for (let index = 1; index <= botCountForPlayer(context.worldSeed, userId); index += 1) {
    // The email is the bot's stable identity; the display name retries when another user has it.
    const botKey = `orion-bot-${playerKey.slice(0, 24)}-${index}`;
    const email = `${botKey}@system.invalid`;
    let user = await findUserByEmail(db, email);
    for (let attempt = 0; !user && attempt < 5; attempt += 1) {
      user = await insertUser(db, {
        id: context.nextId('user'),
        username: botUsername(context.worldSeed, userId, index, attempt),
        email,
        passwordHash: `disabled:${context.nextId('disabled-password')}`,
        role: 'bot',
        createdAt: context.now,
        updatedAt: context.now,
      });
    }
    user ??= await findUserByEmail(db, email);
    // A player who registered this name or email is not a bot and gets no bot station.
    if (user?.role !== 'bot') continue;
    // A rerun keeps the bot's station; a destroyed one stays destroyed.
    if ((await listStationIdsByUser(db, user.id)).length > 0) continue;
    if ((await listFreeSpawnSlots(db, { sectorId }).limit(1)).length === 0) return;

    await insertBotControllerIfAbsent(db, {
      userId: user.id,
      strategy: GOAL_BOT_STRATEGY,
      strategyVersion: GOAL_BOT_STRATEGY_VERSION,
      profile: profileForKey(botKey),
      strength: strengthBehindMix(await countBotsByStrength(db), STRENGTH_MIX),
      nextDecisionAt: context.now,
      updatedAt: context.now,
    });
    await createStation(user.id, { name: user.username, kind: 'bot', sectorId }, context);
  }
}
