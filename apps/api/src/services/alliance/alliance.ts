import {
  ALLIANCE,
  canAllianceAction,
  MAX_ALLIANCE_MEMBERS,
  type AllianceAction,
} from '@orions-frontier/game-config';
import {
  AppError,
  ErrorCode,
  type AllianceProfile,
  type AllianceRole,
  type AllianceSummary,
  type MyAlliance,
} from '@orions-frontier/shared';
import { getDb, type QueryDb, type Tx } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { findUserById, findUserByUsername, findUserForUpdate, updateUser } from '../auth/index.js';
import { recordAllianceEntries } from '../logbook/index.js';
import {
  countMembers,
  deleteAlliance,
  deleteMember,
  deleteRequest,
  deleteRequestsOfUser,
  findAlliance,
  findAllianceForUpdate,
  findMembership,
  findRequest,
  insertAlliance,
  insertMember,
  listAlliancesWithMemberCount,
  listMembers,
  listOpenRequests,
  listTagsByUserIds,
  setMemberRole,
  updateAlliance,
  upsertRequest,
  type AllianceRow,
} from './repositories/alliances.js';

interface ProfileInput {
  tag?: string;
  name?: string;
  description?: string;
}
type Entry = Parameters<typeof recordAllianceEntries>[1][number];

const fail = (code: ErrorCode, message: string): never => {
  throw new AppError(code, message);
};

const label = (alliance: Pick<AllianceRow, 'tag' | 'name'>) => `[${alliance.tag}] ${alliance.name}`;

const entry = (userId: string, event: string, summary: string, now: Date): Entry => ({
  userId,
  eventId: `alliance:${event}:${now.getTime()}`,
  summary,
  occurredAt: now,
});

/** Trims and checks tag, name and description against the alliance rules. */
function validateProfile(input: ProfileInput): ProfileInput {
  const out: ProfileInput = {};
  if (input.tag !== undefined) {
    out.tag = input.tag.trim();
    if (!ALLIANCE.TAG_PATTERN.test(out.tag)) {
      fail(ErrorCode.VALIDATION_ERROR, 'Tag must be 2–5 letters, digits or . _ -');
    }
  }
  if (input.name !== undefined) {
    out.name = input.name.trim().replace(/\s+/g, ' ');
    if (out.name.length < ALLIANCE.NAME_MIN || out.name.length > ALLIANCE.NAME_MAX) {
      fail(
        ErrorCode.VALIDATION_ERROR,
        `Name must be ${ALLIANCE.NAME_MIN}–${ALLIANCE.NAME_MAX} characters`
      );
    }
  }
  if (input.description !== undefined) {
    out.description = input.description.trim();
    if (out.description.length > ALLIANCE.DESCRIPTION_MAX) {
      fail(ErrorCode.VALIDATION_ERROR, 'Description is too long');
    }
  }
  return out;
}

const joinBlockedUntil = (user: { allianceLeftAt: Date | null }, now: Date): Date | null => {
  if (!user.allianceLeftAt) return null;
  const until = new Date(user.allianceLeftAt.getTime() + ALLIANCE.JOIN_COOLDOWN_MS);
  return until > now ? until : null;
};

/** Locks the player's row and rejects members, players in the join cooldown and bots. */
async function lockFreePlayer(tx: Tx, userId: string, now: Date) {
  const user = await findUserForUpdate(tx, userId);
  if (!user) return fail(ErrorCode.NOT_FOUND, 'Player not found');
  if (user.role === 'bot') fail(ErrorCode.VALIDATION_ERROR, 'Bots do not join alliances');
  if (await findMembership(tx, userId)) {
    fail(ErrorCode.VALIDATION_ERROR, 'Player is already in an alliance');
  }
  if (joinBlockedUntil(user, now)) {
    fail(ErrorCode.VALIDATION_ERROR, 'Player left an alliance less than 24 hours ago');
  }
  return user;
}

/** The actor's membership in this alliance, if their rank allows the action. */
async function requireRight(
  db: QueryDb,
  userId: string,
  allianceId: string,
  action: AllianceAction,
  target?: AllianceRole
) {
  const membership = await findMembership(db, userId);
  if (membership?.allianceId !== allianceId) {
    return fail(ErrorCode.FORBIDDEN, 'You are not a member of this alliance');
  }
  if (!canAllianceAction(membership.role, action, target)) {
    fail(ErrorCode.FORBIDDEN, 'Your rank does not allow this');
  }
  return membership;
}

async function lockAlliance(tx: Tx, allianceId: string) {
  return (
    (await findAllianceForUpdate(tx, allianceId)) ?? fail(ErrorCode.NOT_FOUND, 'Alliance not found')
  );
}

const isInactive = (lastSeenAt: Date, now: Date) =>
  now.getTime() - lastSeenAt.getTime() >= ALLIANCE.FOUNDER_INACTIVE_MS;

/**
 * Hands the founder role to the longest-serving active officer (else member) once the founder has
 * been away too long. Evaluated on read and idempotent: the alliance lock and the re-check let only
 * the first reader swap roles.
 */
async function membersWithActiveFounder(allianceId: string, now: Date) {
  const members = await listMembers(getDb(), allianceId);
  const founder = members.find((m) => m.role === 'founder');
  if (!founder || !isInactive(founder.lastSeenAt, now)) return members;
  return getDb().transaction(async (tx) => {
    const alliance = await findAllianceForUpdate(tx, allianceId);
    if (!alliance) return [];
    const current = await listMembers(tx, allianceId);
    const stale = current.find((m) => m.role === 'founder');
    // Listed founder first, then officers, each by join date: the first active one serves longest.
    const successor = current.find((m) => m.role !== 'founder' && !isInactive(m.lastSeenAt, now));
    if (!stale || !isInactive(stale.lastSeenAt, now) || !successor) return current;
    await setMemberRole(tx, stale.userId, 'officer');
    await setMemberRole(tx, successor.userId, 'founder');
    await recordAllianceEntries(tx, [
      entry(
        stale.userId,
        `${allianceId}:succession`,
        `Founder role of ${label(alliance)} passed on after inactivity`,
        now
      ),
      entry(
        successor.userId,
        `${allianceId}:succession`,
        `You are now founder of ${label(alliance)}`,
        now
      ),
    ]);
    return listMembers(tx, allianceId);
  });
}

export async function getAlliance(allianceId: string, now = gameNow()): Promise<AllianceProfile> {
  const alliance = await findAlliance(getDb(), allianceId);
  if (!alliance) return fail(ErrorCode.NOT_FOUND, 'Alliance not found');
  const members = await membersWithActiveFounder(allianceId, now);
  return {
    id: alliance.id,
    tag: alliance.tag,
    name: alliance.name,
    description: alliance.description,
    createdAt: alliance.createdAt.toISOString(),
    maxMembers: MAX_ALLIANCE_MEMBERS,
    members: members.map((m) => ({
      userId: m.userId,
      username: m.username,
      role: m.role,
      joinedAt: m.joinedAt.toISOString(),
    })),
  };
}

export async function listAlliances(): Promise<AllianceSummary[]> {
  return listAlliancesWithMemberCount(getDb());
}

export async function getMyAlliance(userId: string, now = gameNow()): Promise<MyAlliance> {
  const db = getDb();
  const [user, membership] = await Promise.all([findUserById(userId), findMembership(db, userId)]);
  if (!user) return fail(ErrorCode.NOT_FOUND, 'Player not found');
  const alliance = membership ? await getAlliance(membership.allianceId, now) : null;
  const role = alliance?.members.find((m) => m.userId === userId)?.role ?? null;
  const requests = await listOpenRequests(
    db,
    {
      userId,
      allianceId:
        alliance && role && canAllianceAction(role, 'manage_requests') ? alliance.id : undefined,
    },
    now
  );
  return {
    alliance,
    role,
    requests: requests.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
    })),
    joinBlockedUntil: joinBlockedUntil(user, now)?.toISOString() ?? null,
  };
}

export async function createAlliance(
  userId: string,
  input: { tag: string; name: string; description?: string },
  now = gameNow()
): Promise<MyAlliance> {
  const { tag = '', name = '', description = '' } = validateProfile(input);
  await getDb().transaction(async (tx) => {
    await lockFreePlayer(tx, userId, now);
    const alliance = await insertAlliance(tx, { tag, name, description, createdAt: now });
    if (!alliance) return fail(ErrorCode.ALREADY_EXISTS, 'Alliance tag or name already taken');
    await insertMember(tx, { userId, allianceId: alliance.id, role: 'founder', joinedAt: now });
    await deleteRequestsOfUser(tx, userId);
    await recordAllianceEntries(tx, [
      entry(userId, `${alliance.id}:founded`, `You founded ${label(alliance)}`, now),
    ]);
  });
  return getMyAlliance(userId, now);
}

export async function updateAllianceProfile(
  userId: string,
  allianceId: string,
  input: ProfileInput,
  now = gameNow()
): Promise<AllianceProfile> {
  const values = validateProfile(input);
  await getDb().transaction(async (tx) => {
    await lockAlliance(tx, allianceId);
    await requireRight(tx, userId, allianceId, 'edit_profile');
    if (Object.keys(values).length === 0) return;
    const updated = await updateAlliance(tx, allianceId, values);
    if (!updated) fail(ErrorCode.ALREADY_EXISTS, 'Alliance tag or name already taken');
  });
  return getAlliance(allianceId, now);
}

export async function applyToAlliance(
  userId: string,
  allianceId: string,
  message: string,
  now = gameNow()
): Promise<MyAlliance> {
  await getDb().transaction(async (tx) => {
    if (!(await findAlliance(tx, allianceId))) fail(ErrorCode.NOT_FOUND, 'Alliance not found');
    await lockFreePlayer(tx, userId, now);
    const request = await upsertRequest(tx, {
      allianceId,
      userId,
      kind: 'application',
      message: message.trim().slice(0, ALLIANCE.MESSAGE_MAX),
      createdAt: now,
      expiresAt: new Date(now.getTime() + ALLIANCE.REQUEST_TTL_MS),
    });
    if (!request) fail(ErrorCode.ALREADY_EXISTS, 'There is already an open request');
  });
  return getMyAlliance(userId, now);
}

export async function invitePlayer(
  actorId: string,
  allianceId: string,
  username: string,
  message: string,
  now = gameNow()
): Promise<MyAlliance> {
  await getDb().transaction(async (tx) => {
    await lockAlliance(tx, allianceId);
    await requireRight(tx, actorId, allianceId, 'manage_requests');
    const target = await findUserByUsername(tx, username.trim());
    if (!target || target.role === 'bot') return fail(ErrorCode.NOT_FOUND, 'Player not found');
    if (await findMembership(tx, target.id)) {
      fail(ErrorCode.VALIDATION_ERROR, 'Player is already in an alliance');
    }
    const request = await upsertRequest(tx, {
      allianceId,
      userId: target.id,
      kind: 'invitation',
      message: message.trim().slice(0, ALLIANCE.MESSAGE_MAX),
      createdAt: now,
      expiresAt: new Date(now.getTime() + ALLIANCE.REQUEST_TTL_MS),
    });
    if (!request) fail(ErrorCode.ALREADY_EXISTS, 'There is already an open request');
  });
  return getMyAlliance(actorId, now);
}

const requestGone = () => fail(ErrorCode.NOT_FOUND, 'Request not found or expired');

/**
 * Accepts an application (founder or officer) or an invitation (the invited player). The alliance
 * row lock serializes joins, so the member limit holds when two officers accept at once.
 */
export async function acceptRequest(
  actorId: string,
  requestId: string,
  now = gameNow()
): Promise<MyAlliance> {
  const request = await findRequest(getDb(), requestId);
  if (!request || request.expiresAt <= now) return requestGone();
  await getDb().transaction(async (tx) => {
    const alliance = await lockAlliance(tx, request.allianceId);
    if (request.kind === 'invitation') {
      if (actorId !== request.userId) fail(ErrorCode.FORBIDDEN, 'Not your invitation');
    } else {
      await requireRight(tx, actorId, alliance.id, 'manage_requests');
    }
    const fresh = await findRequest(tx, requestId);
    if (!fresh || fresh.expiresAt <= now) requestGone();
    await lockFreePlayer(tx, request.userId, now);
    if (
      MAX_ALLIANCE_MEMBERS !== null &&
      (await countMembers(tx, alliance.id)) >= MAX_ALLIANCE_MEMBERS
    ) {
      fail(ErrorCode.VALIDATION_ERROR, 'Alliance is full');
    }
    await insertMember(tx, {
      userId: request.userId,
      allianceId: alliance.id,
      role: 'member',
      joinedAt: now,
    });
    await deleteRequestsOfUser(tx, request.userId);
    await recordAllianceEntries(tx, [
      entry(request.userId, `${alliance.id}:joined`, `You joined ${label(alliance)}`, now),
    ]);
  });
  return getMyAlliance(actorId, now);
}

/** Declines or withdraws: the player concerned or a founder or officer of the alliance. */
export async function deleteAllianceRequest(
  actorId: string,
  requestId: string,
  now = gameNow()
): Promise<MyAlliance> {
  const db = getDb();
  const request = await findRequest(db, requestId);
  if (!request) return requestGone();
  if (request.userId !== actorId) {
    await requireRight(db, actorId, request.allianceId, 'manage_requests');
  }
  await db.transaction((tx) => deleteRequest(tx, requestId));
  return getMyAlliance(actorId, now);
}

/** Founder only: names or removes officers, or hands over the founder role. */
export async function setAllianceRole(
  actorId: string,
  allianceId: string,
  targetUserId: string,
  role: AllianceRole,
  now = gameNow()
): Promise<AllianceProfile> {
  await getDb().transaction(async (tx) => {
    const alliance = await lockAlliance(tx, allianceId);
    await requireRight(
      tx,
      actorId,
      allianceId,
      role === 'founder' ? 'transfer_founder' : 'set_role'
    );
    const target = await findMembership(tx, targetUserId);
    if (target?.allianceId !== allianceId) return fail(ErrorCode.NOT_FOUND, 'Member not found');
    if (targetUserId === actorId)
      fail(ErrorCode.VALIDATION_ERROR, 'Hand over the founder role instead');
    if (target.role === role) return;
    if (role === 'founder') {
      // Demote first: one founder per alliance is a unique index.
      await setMemberRole(tx, actorId, 'officer');
      await setMemberRole(tx, targetUserId, 'founder');
      await recordAllianceEntries(tx, [
        entry(
          actorId,
          `${allianceId}:role:${targetUserId}`,
          `You handed the founder role of ${label(alliance)} over`,
          now
        ),
        entry(
          targetUserId,
          `${allianceId}:role:${targetUserId}`,
          `You are now founder of ${label(alliance)}`,
          now
        ),
      ]);
      return;
    }
    await setMemberRole(tx, targetUserId, role);
    await recordAllianceEntries(tx, [
      entry(
        targetUserId,
        `${allianceId}:role:${targetUserId}`,
        `Your rank in ${label(alliance)} is now ${role}`,
        now
      ),
    ]);
  });
  return getAlliance(allianceId, now);
}

/**
 * Leaving (target is the actor) or kicking. The founder leaves only as the last member, which
 * disbands the alliance. Both start the join cooldown.
 */
export async function removeAllianceMember(
  actorId: string,
  allianceId: string,
  targetUserId: string,
  now = gameNow()
): Promise<MyAlliance> {
  await getDb().transaction(async (tx) => {
    const alliance = await lockAlliance(tx, allianceId);
    const actor = await findMembership(tx, actorId);
    if (actor?.allianceId !== allianceId) {
      return fail(ErrorCode.FORBIDDEN, 'You are not a member of this alliance');
    }
    const target = await findMembership(tx, targetUserId);
    if (target?.allianceId !== allianceId) return fail(ErrorCode.NOT_FOUND, 'Member not found');

    if (targetUserId === actorId) {
      if (actor.role === 'founder') {
        if ((await countMembers(tx, allianceId)) > 1) {
          fail(ErrorCode.VALIDATION_ERROR, 'Hand over the founder role before leaving');
        }
        await deleteAlliance(tx, allianceId);
      } else {
        await deleteMember(tx, actorId);
      }
      await updateUser(tx, actorId, { allianceLeftAt: now });
      await recordAllianceEntries(tx, [
        entry(actorId, `${allianceId}:left`, `You left ${label(alliance)}`, now),
      ]);
      return;
    }

    if (!canAllianceAction(actor.role, 'kick', target.role)) {
      fail(ErrorCode.FORBIDDEN, 'Your rank does not allow this');
    }
    await deleteMember(tx, targetUserId);
    await updateUser(tx, targetUserId, { allianceLeftAt: now });
    await recordAllianceEntries(tx, [
      entry(targetUserId, `${allianceId}:kicked`, `You were removed from ${label(alliance)}`, now),
    ]);
  });
  return getMyAlliance(actorId, now);
}

/** Founder only. Members may join elsewhere at once: disbanding starts no cooldown. */
export async function disbandAlliance(
  actorId: string,
  allianceId: string,
  now = gameNow()
): Promise<MyAlliance> {
  await getDb().transaction(async (tx) => {
    const alliance = await lockAlliance(tx, allianceId);
    await requireRight(tx, actorId, allianceId, 'disband');
    const members = await listMembers(tx, allianceId);
    await deleteAlliance(tx, allianceId);
    await recordAllianceEntries(
      tx,
      members.map((m) =>
        entry(m.userId, `${allianceId}:disbanded`, `${label(alliance)} was disbanded`, now)
      )
    );
  });
  return getMyAlliance(actorId, now);
}

/** Tag per allied user, one query for a whole list (ranking, map, reports). */
export async function getAllianceTags(
  db: QueryDb,
  userIds: string[]
): Promise<Map<string, string>> {
  const rows = await listTagsByUserIds(db, [...new Set(userIds)]);
  return new Map(rows.map((r) => [r.userId, r.tag]));
}

export async function areAllied(db: QueryDb, userA: string, userB: string): Promise<boolean> {
  const [a, b] = await Promise.all([findMembership(db, userA), findMembership(db, userB)]);
  return a !== undefined && a.allianceId === b?.allianceId;
}
