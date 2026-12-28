import { createHash, randomBytes } from 'node:crypto';
import {
  API_TOKEN_DAYS,
  API_TOKEN_LIMIT,
  API_TOKEN_PREFIX,
  AppError,
  ErrorCode,
  type ApiToken,
  type CreateApiTokenRequest,
  type CreatedApiToken,
} from '@orions-frontier/shared';
import { getDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { confirmPassword } from './auth.js';
import {
  deleteApiToken,
  deleteOutdatedApiTokens,
  insertApiToken,
  listValidApiTokens,
  type ApiTokenRow,
} from './repositories/api-tokens.js';
import { findUserByApiToken, findUserForUpdate, type UserRow } from './repositories/users.js';

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

const shown = ({ id, name, createdAt, expiresAt }: ApiTokenRow): ApiToken => ({
  id,
  name,
  createdAt: createdAt.toISOString(),
  expiresAt: expiresAt.toISOString(),
});

/** The active account an API token reads for; null once revoked, expired or the password changed. */
export const findApiTokenUser = async (token: string): Promise<UserRow | null> =>
  (await findUserByApiToken(getDb(), hashOf(token), gameNow())) ?? null;

export const listApiTokens = async (userId: string): Promise<ApiToken[]> =>
  (await listValidApiTokens(getDb(), userId, gameNow())).map(shown);

/** Asks for the password, so a stolen session cannot leave lasting access behind. */
export async function createApiToken(
  userId: string,
  { name, password }: CreateApiTokenRequest,
  now = gameNow()
): Promise<CreatedApiToken> {
  const { tokenVersion } = await confirmPassword(userId, password);
  const token = API_TOKEN_PREFIX + randomBytes(32).toString('base64url');
  const row = await getDb().transaction(async (tx) => {
    // The lock keeps parallel requests within the limit and a password change out.
    const user = await findUserForUpdate(tx, userId);
    if (user?.status !== 'active' || user.tokenVersion !== tokenVersion) {
      throw new AppError(ErrorCode.UNAUTHORIZED, 'Authentication required');
    }
    await deleteOutdatedApiTokens(tx, userId, tokenVersion, now);
    if ((await listValidApiTokens(tx, userId, now)).length >= API_TOKEN_LIMIT) {
      throw new AppError(
        ErrorCode.INVALID_INPUT,
        `You have ${API_TOKEN_LIMIT} API tokens already; revoke one first`
      );
    }
    return insertApiToken(tx, {
      userId,
      name,
      tokenHash: hashOf(token),
      tokenVersion,
      createdAt: now,
      expiresAt: new Date(now.getTime() + API_TOKEN_DAYS * 24 * 60 * 60 * 1_000),
    });
  });
  if (!row) throw new Error('The API token was not stored');
  return { ...shown(row), token };
}

export async function revokeApiToken(userId: string, id: string): Promise<void> {
  if (!(await deleteApiToken(getDb(), userId, id))) {
    throw new AppError(ErrorCode.NOT_FOUND, 'API token not found');
  }
}
