import bcrypt from 'bcrypt';
import { getDb } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { utcDay } from '../../lib/utc-day.js';
import {
  countActivePlayer,
  deleteActiveDaysBefore,
  insertActiveDay,
} from './repositories/player-activity.js';
import {
  findUser,
  findUserByEmail,
  hasUserWithEmail,
  hasUserWithUsername,
  insertUser,
  replacePassword,
  touchActiveUser,
  type UserRow,
} from './repositories/users.js';
import { AppError, ErrorCode } from '@orions-frontier/shared';
import type { AuthenticatedUser, JwtPayload } from '@orions-frontier/shared';

const BCRYPT_ROUNDS = 12;
/** Compared against for unknown emails, so a login takes as long whether the account exists or not. */
const DUMMY_HASH = '$2b$12$Nla5fysvrRgC5HoYYVLMpOxqXftKaKZfTzP/L4WVQRVHBf547vH9W';

export const toAuthenticatedUser = (user: UserRow): AuthenticatedUser => ({
  id: user.id,
  username: user.username,
  email: user.email,
  role: user.role,
  status: user.status,
  createdAt: user.createdAt.toISOString(),
  updatedAt: user.updatedAt.toISOString(),
});

/** The active account a login token belongs to, or null once the token is outdated. */
export const findSessionUser = async (session: JwtPayload): Promise<UserRow | null> => {
  const user = await findUser(getDb(), session.userId);
  const valid = user?.status === 'active' && user.tokenVersion === (session.tokenVersion ?? 0);
  return valid ? user : null;
};

export const findUserById = async (id: string) => {
  const user = await findUser(getDb(), id);
  return user ?? null;
};

const LAST_SEEN_THROTTLE_MS = 10 * 60 * 1_000;

/** A shorter gap is no absence: the active play style looks in every 10 to 30 minutes. */
const AWAY_MS = 30 * 60 * 1_000;

const ACTIVITY_KEPT_MS = 90 * 24 * 60 * 60 * 1_000;

/**
 * Keeps `lastSeenAt` within ten minutes without a write on every request, and records each day a
 * player is in the game once, for the return rate.
 */
export const markUserSeen = async (user: UserRow, now = gameNow()): Promise<void> => {
  const day = utcDay(now);
  if (
    user.lastSeenAt &&
    utcDay(user.lastSeenAt) === day &&
    now.getTime() - user.lastSeenAt.getTime() < LAST_SEEN_THROTTLE_MS
  ) {
    return;
  }
  await getDb().transaction(async (tx) => {
    const awayBefore = new Date(now.getTime() - AWAY_MS);
    if (!(await touchActiveUser(tx, user.id, now, awayBefore)) || user.role !== 'player') return;
    if (await insertActiveDay(tx, user.id, day)) {
      await countActivePlayer(tx, utcDay(user.createdAt), day);
    }
  });
};

/** The privacy page promises this limit; the sums per signup day stay. */
export const pruneActivity = (now = gameNow()): Promise<void> =>
  deleteActiveDaysBefore(getDb(), utcDay(new Date(now.getTime() - ACTIVITY_KEPT_MS)));

// Login: validate credentials, return authenticated user
// JWT signing stays in the route (HTTP concern)

/** The user and the version their login token must carry. */
export type Session = AuthenticatedUser & { tokenVersion: number };

export const loginUser = async (email: string, password: string): Promise<Session> => {
  const user = await findUserByEmail(getDb(), email);
  const passwordValid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !passwordValid) {
    throw new AppError(ErrorCode.INVALID_CREDENTIALS, 'Invalid email or password');
  }

  // Only a locked one gets here: no password matches a closed account.
  if (user.status !== 'active') {
    throw new AppError(
      ErrorCode.FORBIDDEN,
      'This account is locked. Write to the address in the imprint.'
    );
  }

  return { ...toAuthenticatedUser(user), tokenVersion: user.tokenVersion };
};

/** For actions that need the password again although the player is logged in. */
export const confirmPassword = async (userId: string, password: string): Promise<UserRow> => {
  const user = await findUser(getDb(), userId);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError(ErrorCode.INVALID_CREDENTIALS, 'The password is wrong');
  }
  return user;
};

/** Ends every other session; the caller signs a new token for this one. */
export const changePassword = async (
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<Session> => {
  const user = await confirmPassword(userId, currentPassword);
  if (user.role === 'admin') {
    throw new AppError(
      ErrorCode.FORBIDDEN,
      'The admin password comes from ADMIN_PASSWORD on every start; change it there'
    );
  }
  const tokenVersion = await setPassword(user.id, user.tokenVersion, newPassword);
  if (tokenVersion === undefined) {
    throw new AppError(ErrorCode.INVALID_INPUT, 'The password was just changed elsewhere');
  }
  return { ...toAuthenticatedUser(user), tokenVersion };
};

const setPassword = async (userId: string, tokenVersion: number, password: string) =>
  replacePassword(getDb(), userId, tokenVersion, await bcrypt.hash(password, BCRYPT_ROUNDS));

// known-limit: a mistyped email cannot be reset; add confirming and changing emails once it happens.
/** The account a reset link goes to; null for unknown, closed, admin and bot accounts. */
export const findResettableUser = async (email: string): Promise<UserRow | null> => {
  const user = await findUserByEmail(getDb(), email);
  return user?.status === 'active' && user.role === 'player' ? user : null;
};

/** A link carries the version it was made for, so the first use ends it and all older ones. */
export const resetPassword = async (session: JwtPayload, newPassword: string): Promise<void> => {
  const version = await setPassword(session.userId, session.tokenVersion ?? 0, newPassword);
  if (version === undefined) {
    throw new AppError(ErrorCode.INVALID_INPUT, 'This link was already used or has expired');
  }
};

// Register: uniqueness checks, hash password, create user
// JWT signing stays in the route (HTTP concern)

export const registerUser = async (
  username: string,
  email: string,
  password: string
): Promise<AuthenticatedUser> => {
  const [existingEmail, existingUsername] = await Promise.all([
    hasUserWithEmail(getDb(), email),
    hasUserWithUsername(getDb(), username),
  ]);

  if (existingEmail) {
    throw new AppError(ErrorCode.ALREADY_EXISTS, 'Email already in use');
  }
  if (existingUsername) {
    throw new AppError(ErrorCode.ALREADY_EXISTS, 'Username already taken');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await insertUser(getDb(), { username, email, passwordHash });
  if (!user) throw new AppError(ErrorCode.ALREADY_EXISTS, 'Username or email already taken');
  return toAuthenticatedUser(user);
};
