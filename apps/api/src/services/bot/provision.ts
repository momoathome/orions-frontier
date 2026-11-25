import {
  createRealtimeExecutionContext,
  type GameExecutionContext,
} from '../../lib/game-execution-context.js';
import { getDb } from '../../lib/db/index.js';
import { SeededRng } from '../../lib/world-gen/rng.js';
import { insertBotControllerIfAbsent } from './repositories/bot-controllers.js';
import { listFreeSpawnSlots } from '../map/index.js';
import { findUserByEmail, insertUser } from '../auth/index.js';
import { createStation, listStationIdsByUser } from '../station/index.js';
import { GOAL_BOT_STRATEGY, GOAL_BOT_STRATEGY_VERSION, profileForKey } from './profiles.js';

/** 1 or 2 bots, fixed by world seed and player. */
export const botCountForPlayer = (worldSeed: string, userId: string) =>
  new SeededRng(`${worldSeed}:bots:${userId}`).nextInt(1, 2);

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
    const username = `orion-bot-${playerKey.slice(0, 24)}-${index}`;
    const email = `${username}@system.invalid`;
    const createdUser = await insertUser(db, {
      id: context.nextId('user'),
      username,
      email,
      passwordHash: `disabled:${context.nextId('disabled-password')}`,
      role: 'bot',
      createdAt: context.now,
      updatedAt: context.now,
    });
    const user = createdUser ?? (await findUserByEmail(db, email));
    // A player who registered this name or email is not a bot and gets no bot station.
    if (user?.role !== 'bot') continue;
    // A rerun keeps the bot's station; a destroyed one stays destroyed.
    if ((await listStationIdsByUser(db, user.id)).length > 0) continue;
    if ((await listFreeSpawnSlots(db, { sectorId }).limit(1)).length === 0) return;

    await insertBotControllerIfAbsent(db, {
      userId: user.id,
      strategy: GOAL_BOT_STRATEGY,
      strategyVersion: GOAL_BOT_STRATEGY_VERSION,
      profile: profileForKey(username),
      nextDecisionAt: context.now,
      updatedAt: context.now,
    });
    await createStation(user.id, { name: `Prospector ${index}`, kind: 'bot', sectorId }, context);
  }
}
