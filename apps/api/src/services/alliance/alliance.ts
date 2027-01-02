import {
  ALLIANCE,
  canAllianceAction,
  MAX_ALLIANCE_MEMBERS,
  MAX_BOT_ALLIANCE_MEMBERS,
  type AllianceAction,
} from '@orions-frontier/game-config';
import {
  AppError,
  ErrorCode,
  type AllianceRelation,
  type AllianceRelationKind,
  type AlliancePost,
  type AllianceProfile,
  type AllianceRole,
  type AllianceSummary,
  type MyAlliance,
} from '@orions-frontier/shared';
import { getDb, type QueryDb, type Tx } from '../../lib/db/index.js';
import { gameNow } from '../../lib/game-execution-context.js';
import { publishUserEvent } from '../../lib/realtime.js';
import { findUserById, findUserByUsername, findUserForUpdate, updateUser } from '../auth/index.js';
import { recordAllianceEntries } from '../logbook/index.js';
import {
  activateRelation,
  bumpCoverageVersion,
  findCoverageVersion,
  countAllyRelations,
  deleteRelation,
  findRelation,
  findRelationBetween,
  insertRelation,
  listRelations,
  orderedPair,
  countMembers,
  deleteAlliance,
  deleteMember,
  deletePost,
  deletePostsOfUser,
  deleteRequest,
  deleteRequestsOfUser,
  findAlliance,
  findAllianceForUpdate,
  findMembership,
  findPost,
  findRequest,
  insertAlliance,
  insertMember,
  insertPost,
  listAlliancesWithMemberCount,
  listMembers,
  listOpenRequests,
  listPosts,
  listTagsByUserIds,
  prunePosts,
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

export const fail = (code: ErrorCode, message: string): never => {
  throw new AppError(code, message);
};

export const label = (alliance: Pick<AllianceRow, 'tag' | 'name'>) =>
  `[${alliance.tag}] ${alliance.name}`;

type EntryData = Entry['data'];
export const entryData = (
  event: EntryData['event'],
  { id, tag, name }: AllianceRow,
  extra: Partial<Pick<EntryData, 'role' | 'relation'>> = {}
): EntryData => ({ event, alliance: { id, tag, name }, role: null, relation: null, ...extra });

const relationData = (
  event: EntryData['event'],
  acting: AllianceRow,
  kind: AllianceRelationKind,
  { id, tag, name }: AllianceRow
) => entryData(event, acting, { relation: { kind, with: { id, tag, name } } });

export const entry = (
  userId: string,
  event: string,
  summary: string,
  data: EntryData,
  now: Date
): Entry => ({
  userId,
  eventId: `alliance:${event}:${now.getTime()}`,
  summary,
  data,
  occurredAt: now,
});

/** Trims and checks tag, name and description against the alliance rules. */
export function validateProfile(input: ProfileInput): ProfileInput {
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

/** Locks the player's row and rejects members and, unless waived, players in the join cooldown. */
export async function lockFreePlayer(tx: Tx, userId: string, now: Date, waiveCooldown = false) {
  const user = await findUserForUpdate(tx, userId);
  if (!user) return fail(ErrorCode.NOT_FOUND, 'Player not found');
  if (await findMembership(tx, userId)) {
    fail(ErrorCode.VALIDATION_ERROR, 'Player is already in an alliance');
  }
  if (!waiveCooldown && joinBlockedUntil(user, now)) {
    fail(ErrorCode.VALIDATION_ERROR, 'Player left an alliance less than 24 hours ago');
  }
  return user;
}

/** An alliance takes either players or bots: whoever founded it set the kind. */
const isBotAlliance = async (db: QueryDb, allianceId: string) =>
  (await listMembers(db, allianceId)).some((member) => member.bot);

/** Bots and players never share an alliance, whichever way one of them would get in. */
export async function requireSameKind(tx: Tx, allianceId: string, user: { role: string }) {
  const bots = await isBotAlliance(tx, allianceId);
  if (bots !== (user.role === 'bot')) {
    fail(
      ErrorCode.VALIDATION_ERROR,
      bots ? 'This alliance takes only bots' : 'Bots do not join alliances of players'
    );
  }
}

const maxMembers = (bots: boolean) => (bots ? MAX_BOT_ALLIANCE_MEMBERS : MAX_ALLIANCE_MEMBERS);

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

export async function lockAlliance(tx: Tx, allianceId: string) {
  return (
    (await findAllianceForUpdate(tx, allianceId)) ?? fail(ErrorCode.NOT_FOUND, 'Alliance not found')
  );
}

/** Bots look in all the time, but nothing records it. */
const isInactive = (member: { bot: boolean; lastSeenAt: Date }, now: Date) =>
  !member.bot && now.getTime() - member.lastSeenAt.getTime() >= ALLIANCE.FOUNDER_INACTIVE_MS;

/**
 * Hands the founder role to the longest-serving active officer (else member) once the founder has
 * been away too long. Evaluated on read and idempotent: the alliance lock and the re-check let only
 * the first reader swap roles.
 */
async function membersWithActiveFounder(allianceId: string, now: Date) {
  const members = await listMembers(getDb(), allianceId);
  const founder = members.find((m) => m.role === 'founder');
  if (!founder || !isInactive(founder, now)) return members;
  return getDb().transaction(async (tx) => {
    const alliance = await findAllianceForUpdate(tx, allianceId);
    if (!alliance) return [];
    const current = await listMembers(tx, allianceId);
    const stale = current.find((m) => m.role === 'founder');
    // Listed founder first, then officers, each by join date: the first active one serves longest.
    const successor = current.find((m) => m.role !== 'founder' && !isInactive(m, now));
    if (!stale || !isInactive(stale, now) || !successor) return current;
    await setMemberRole(tx, stale.userId, 'officer');
    await setMemberRole(tx, successor.userId, 'founder');
    await recordAllianceEntries(tx, [
      entry(
        stale.userId,
        `${allianceId}:succession`,
        `Founder role of ${label(alliance)} passed on after inactivity`,
        entryData('role_changed', alliance, { role: 'officer' }),
        now
      ),
      entry(
        successor.userId,
        `${allianceId}:succession`,
        `You are now founder of ${label(alliance)}`,
        entryData('role_changed', alliance, { role: 'founder' }),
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
  const bots = members.some((member) => member.bot);
  return {
    id: alliance.id,
    tag: alliance.tag,
    name: alliance.name,
    description: alliance.description,
    createdAt: alliance.createdAt.toISOString(),
    maxMembers: maxMembers(bots),
    bots,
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
      entry(
        userId,
        `${alliance.id}:founded`,
        `You founded ${label(alliance)}`,
        entryData('founded', alliance),
        now
      ),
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

/** Tells the player concerned and everyone who may answer for the alliance; call after the commit. */
async function publishRequestChange(allianceId: string, userId: string) {
  const managers = (await listMembers(getDb(), allianceId)).filter((member) =>
    canAllianceAction(member.role, 'manage_requests')
  );
  for (const id of new Set([userId, ...managers.map((member) => member.userId)])) {
    publishUserEvent(id, 'alliance_requests_changed', {});
  }
}

export async function applyToAlliance(
  userId: string,
  allianceId: string,
  message: string,
  now = gameNow()
): Promise<MyAlliance> {
  await getDb().transaction(async (tx) => {
    if (!(await findAlliance(tx, allianceId))) fail(ErrorCode.NOT_FOUND, 'Alliance not found');
    await requireSameKind(tx, allianceId, await lockFreePlayer(tx, userId, now));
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
  await publishRequestChange(allianceId, userId);
  return getMyAlliance(userId, now);
}

export async function invitePlayer(
  actorId: string,
  allianceId: string,
  username: string,
  message: string,
  now = gameNow()
): Promise<MyAlliance> {
  const targetId = await getDb().transaction(async (tx) => {
    await lockAlliance(tx, allianceId);
    await requireRight(tx, actorId, allianceId, 'manage_requests');
    const target = await findUserByUsername(tx, username.trim());
    if (!target) return fail(ErrorCode.NOT_FOUND, 'Player not found');
    await requireSameKind(tx, allianceId, target);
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
    return target.id;
  });
  await publishRequestChange(allianceId, targetId);
  return getMyAlliance(actorId, now);
}

const requestGone = () => fail(ErrorCode.NOT_FOUND, 'Request not found or expired');

/** Makes a player a member whose row `lockFreePlayer` locked; the alliance is locked as well. */
export async function admitMember(
  tx: Tx,
  alliance: AllianceRow,
  userId: string,
  summary: string,
  now: Date
) {
  await insertMember(tx, { userId, allianceId: alliance.id, role: 'member', joinedAt: now });
  await bumpCoverageVersion(tx, alliance.id);
  await deleteRequestsOfUser(tx, userId);
  await recordAllianceEntries(tx, [
    entry(userId, `${alliance.id}:joined`, summary, entryData('joined', alliance), now),
  ]);
}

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
    const user = await lockFreePlayer(tx, request.userId, now);
    await requireSameKind(tx, alliance.id, user);
    const limit = maxMembers(user.role === 'bot');
    if (limit !== null && (await countMembers(tx, alliance.id)) >= limit) {
      fail(ErrorCode.VALIDATION_ERROR, 'Alliance is full');
    }
    await admitMember(tx, alliance, request.userId, `You joined ${label(alliance)}`, now);
  });
  await publishRequestChange(request.allianceId, request.userId);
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
  await publishRequestChange(request.allianceId, request.userId);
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
          entryData('role_changed', alliance, { role: 'officer' }),
          now
        ),
        entry(
          targetUserId,
          `${allianceId}:role:${targetUserId}`,
          `You are now founder of ${label(alliance)}`,
          entryData('role_changed', alliance, { role: 'founder' }),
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
        entryData('role_changed', alliance, { role }),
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
        await bumpCoverageVersion(tx, allianceId);
      }
      await updateUser(tx, actorId, { allianceLeftAt: now });
      await recordAllianceEntries(tx, [
        entry(
          actorId,
          `${allianceId}:left`,
          `You left ${label(alliance)}`,
          entryData('left', alliance),
          now
        ),
      ]);
      return;
    }

    if (!canAllianceAction(actor.role, 'kick', target.role)) {
      fail(ErrorCode.FORBIDDEN, 'Your rank does not allow this');
    }
    await deleteMember(tx, targetUserId);
    await bumpCoverageVersion(tx, allianceId);
    await updateUser(tx, targetUserId, { allianceLeftAt: now });
    await recordAllianceEntries(tx, [
      entry(
        targetUserId,
        `${allianceId}:kicked`,
        `You were removed from ${label(alliance)}`,
        entryData('kicked', alliance),
        now
      ),
    ]);
  });
  return getMyAlliance(actorId, now);
}

/**
 * Takes a member out of a locked alliance. A founder's role goes to the longest-serving officer, else
 * member; without anyone left the alliance ends. Returns who is left.
 */
export async function takeOutMember(tx: Tx, alliance: AllianceRow, userId: string, now: Date) {
  // The role is read under the lock; it may have passed on since an earlier read.
  const members = await listMembers(tx, alliance.id);
  const rest = members.filter((m) => m.userId !== userId);
  const [successor] = rest;
  await deleteMember(tx, userId);
  if (!successor) {
    await deleteAlliance(tx, alliance.id);
    return rest;
  }
  if (members.some((m) => m.userId === userId && m.role === 'founder')) {
    await setMemberRole(tx, successor.userId, 'founder');
    await recordAllianceEntries(tx, [
      entry(
        successor.userId,
        `${alliance.id}:succession`,
        `You are now founder of ${label(alliance)}`,
        entryData('role_changed', alliance, { role: 'founder' }),
        now
      ),
    ]);
  }
  await bumpCoverageVersion(tx, alliance.id);
  return rest;
}

/** Takes a player out whose account is being deleted, with their posts and requests. */
export async function removeDeletedPlayer(tx: Tx, userId: string, now: Date): Promise<void> {
  const membership = await findMembership(tx, userId);
  if (membership) {
    const alliance = await lockAlliance(tx, membership.allianceId);
    await takeOutMember(tx, alliance, userId, now);
  }
  await deletePostsOfUser(tx, userId);
  await deleteRequestsOfUser(tx, userId);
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
        entry(
          m.userId,
          `${allianceId}:disbanded`,
          `${label(alliance)} was disbanded`,
          entryData('disbanded', alliance),
          now
        )
      )
    );
  });
  return getMyAlliance(actorId, now);
}

/** Alliance per allied user, one query for a whole list (ranking). */
export async function getAllianceMemberships(
  db: QueryDb,
  userIds: string[]
): Promise<Map<string, { allianceId: string; tag: string; name: string }>> {
  const rows = await listTagsByUserIds(db, [...new Set(userIds)]);
  return new Map(rows.map(({ userId, ...alliance }) => [userId, alliance]));
}

/** Tag per allied user, one query for a whole list (ranking, map, reports). */
export async function getAllianceTags(
  db: QueryDb,
  userIds: string[]
): Promise<Map<string, string>> {
  const memberships = await getAllianceMemberships(db, userIds);
  return new Map([...memberships].map(([userId, m]) => [userId, m.tag]));
}

export async function areAllied(db: QueryDb, userA: string, userB: string): Promise<boolean> {
  const [a, b] = await Promise.all([findMembership(db, userA), findMembership(db, userB)]);
  return a !== undefined && a.allianceId === b?.allianceId;
}

/**
 * The members whose combat reports and incoming attacks the player shares, and the start of the
 * player's membership: nothing from before it. Null without an alliance.
 */
export async function getSharingScope(
  db: QueryDb,
  userId: string
): Promise<{ memberIds: string[]; since: Date } | null> {
  const membership = await findMembership(db, userId);
  if (!membership) return null;
  const members = await listMembers(db, membership.allianceId);
  return { memberIds: members.map((m) => m.userId), since: membership.joinedAt };
}

/** Shared alliance information answers like an unknown id to anyone outside the alliance. */
async function requireMember(db: QueryDb, userId: string, allianceId: string) {
  const membership = await findMembership(db, userId);
  if (membership?.allianceId !== allianceId) return fail(ErrorCode.NOT_FOUND, 'Alliance not found');
  return membership;
}

export async function getAllianceBoard(
  userId: string,
  allianceId: string
): Promise<AlliancePost[]> {
  const db = getDb();
  await requireMember(db, userId, allianceId);
  const posts = await listPosts(db, allianceId, ALLIANCE.POSTS_KEPT);
  return posts.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() }));
}

/** Any member posts; a circular (founder or officer) also reaches every member's logbook. */
export async function createAlliancePost(
  userId: string,
  allianceId: string,
  input: { body: string; circular?: boolean },
  now = gameNow()
): Promise<AlliancePost[]> {
  const body = input.body.trim();
  if (body.length === 0 || body.length > ALLIANCE.POST_MAX) {
    fail(ErrorCode.VALIDATION_ERROR, `Post must be 1–${ALLIANCE.POST_MAX} characters`);
  }
  const circular = input.circular === true;
  await getDb().transaction(async (tx) => {
    const alliance = await lockAlliance(tx, allianceId);
    const membership = await requireMember(tx, userId, allianceId);
    if (circular) {
      if (!canAllianceAction(membership.role, 'circular')) {
        fail(ErrorCode.FORBIDDEN, 'Your rank does not allow this');
      }
      const last = alliance.lastCircularAt?.getTime() ?? -Infinity;
      if (now.getTime() - last < ALLIANCE.CIRCULAR_COOLDOWN_MS) {
        fail(ErrorCode.VALIDATION_ERROR, 'Only one circular per hour');
      }
      await updateAlliance(tx, allianceId, { lastCircularAt: now });
      const preview = body.length > 120 ? `${body.slice(0, 119)}…` : body;
      const members = await listMembers(tx, allianceId);
      const author = members.find((m) => m.userId === userId);
      await recordAllianceEntries(
        tx,
        members.map((m) =>
          entry(
            m.userId,
            `${allianceId}:circular`,
            `Circular of ${label(alliance)} from ${author?.username ?? 'an officer'}: ${preview}`,
            entryData('circular', alliance),
            now
          )
        )
      );
    }
    await insertPost(tx, { allianceId, userId, body, circular, createdAt: now });
    await prunePosts(tx, allianceId, ALLIANCE.POSTS_KEPT);
  });
  return getAllianceBoard(userId, allianceId);
}

/** Authors delete their own posts, founder and officers anyone's. */
export async function deleteAlliancePost(
  userId: string,
  allianceId: string,
  postId: string
): Promise<AlliancePost[]> {
  await getDb().transaction(async (tx) => {
    const membership = await requireMember(tx, userId, allianceId);
    const post = await findPost(tx, postId);
    if (post?.allianceId !== allianceId) return fail(ErrorCode.NOT_FOUND, 'Post not found');
    if (post.userId !== userId && !canAllianceAction(membership.role, 'moderate_posts')) {
      fail(ErrorCode.FORBIDDEN, 'Your rank does not allow this');
    }
    await deletePost(tx, postId);
  });
  return getAllianceBoard(userId, allianceId);
}

/**
 * Marks the shared scanner coverage of the user's alliance as changed (alliance radar). Call it in
 * the transaction that founds or destroys a station, raises a scanner or researches Sensor Arrays.
 */
export async function touchAllianceCoverage(tx: Tx, userId: string): Promise<void> {
  const membership = await findMembership(tx, userId);
  if (membership) await bumpCoverageVersion(tx, membership.allianceId);
}

/** The user's alliance and its coverage version, the key of the radar cache. */
export const getAllianceCoverageKey = (db: QueryDb, userId: string) =>
  findCoverageVersion(db, userId);

/** The alliance's member ids, for reports between alliances (war score) and the radar. */
export async function listAllianceMemberIds(db: QueryDb, allianceId: string): Promise<string[]> {
  return (await listMembers(db, allianceId)).map((m) => m.userId);
}

const RELATION_LABEL: Record<AllianceRelationKind, string> = {
  ally: 'an alliance pact',
  nap: 'a non-aggression pact',
  war: 'war',
};

/** One logbook entry for every member of both alliances. */
async function notifyBoth(
  tx: Tx,
  allianceIds: string[],
  event: string,
  summary: string,
  data: EntryData,
  now: Date
) {
  const members = (await Promise.all(allianceIds.map((id) => listMembers(tx, id)))).flat();
  await recordAllianceEntries(
    tx,
    members.map((m) => entry(m.userId, event, summary, data, now))
  );
}

/** Both alliances locked in id order, so two diplomats never deadlock. */
async function lockPair(tx: Tx, allianceX: string, allianceY: string) {
  const [first, second] = orderedPair(allianceX, allianceY);
  const a = await lockAlliance(tx, first);
  const b = await lockAlliance(tx, second);
  return a.id === allianceX ? ([a, b] as const) : ([b, a] as const);
}

/**
 * A relation of this alliance with both sides locked. The alliances come first, as everywhere:
 * disbanding locks its alliance and then deletes the relation, so the reverse order deadlocks.
 */
async function lockRelation(tx: Tx, allianceId: string, relationId: string) {
  const pair = await findRelation(tx, relationId);
  if (!pair || (pair.allianceA !== allianceId && pair.allianceB !== allianceId)) {
    return fail(ErrorCode.NOT_FOUND, 'Relation not found');
  }
  const otherId = pair.allianceA === allianceId ? pair.allianceB : pair.allianceA;
  const [own, other] = await lockPair(tx, allianceId, otherId);
  // Read again: it may have changed or ended while waiting for the locks.
  const relation = await findRelation(tx, relationId);
  if (!relation) return fail(ErrorCode.NOT_FOUND, 'Relation not found');
  return { relation, own, other };
}

async function requireAllyRoom(tx: Tx, alliance: AllianceRow, extra: number) {
  if ((await countAllyRelations(tx, alliance.id)) + extra > ALLIANCE.MAX_ALLY_RELATIONS) {
    fail(
      ErrorCode.VALIDATION_ERROR,
      `${label(alliance)} already has ${ALLIANCE.MAX_ALLY_RELATIONS} alliance pacts`
    );
  }
}

/**
 * Proposes an alliance pact or NAP, which the other side accepts, or declares war, active at once.
 * One relation per pair: an existing one must be ended first. With an alliance of bots there is only
 * war, and only the players declare it.
 */
export async function proposeRelation(
  actorId: string,
  allianceId: string,
  input: { targetAllianceId: string; kind: AllianceRelationKind },
  now = gameNow()
): Promise<void> {
  if (input.targetAllianceId === allianceId) {
    fail(ErrorCode.VALIDATION_ERROR, 'An alliance has no relation with itself');
  }
  await getDb().transaction(async (tx) => {
    const [own, target] = await lockPair(tx, allianceId, input.targetAllianceId);
    await requireRight(tx, actorId, allianceId, 'diplomacy');
    if (await isBotAlliance(tx, own.id)) {
      fail(ErrorCode.VALIDATION_ERROR, 'Bots keep out of diplomacy');
    }
    if (input.kind !== 'war' && (await isBotAlliance(tx, target.id))) {
      fail(ErrorCode.VALIDATION_ERROR, 'Alliances of bots make no pacts');
    }
    if (await findRelationBetween(tx, own.id, target.id)) {
      fail(ErrorCode.VALIDATION_ERROR, 'End the current relation with this alliance first');
    }
    if (input.kind === 'ally') await requireAllyRoom(tx, own, 1);
    const war = input.kind === 'war';
    await insertRelation(tx, {
      allianceIds: [own.id, target.id],
      kind: input.kind,
      status: war ? 'active' : 'proposed',
      proposedBy: own.id,
      createdAt: now,
    });
    const summary = war
      ? `${label(own)} declared war on ${label(target)}`
      : `${label(own)} proposed ${RELATION_LABEL[input.kind]} to ${label(target)}`;
    await notifyBoth(
      tx,
      [own.id, target.id],
      `${own.id}:${target.id}:${input.kind}`,
      summary,
      relationData(war ? 'relation_started' : 'relation_proposed', own, input.kind, target),
      now
    );
  });
}

/** The proposed-to side accepts; the pact limit is checked for both under the pair lock. */
export async function acceptRelation(
  actorId: string,
  allianceId: string,
  relationId: string,
  now = gameNow()
): Promise<void> {
  await getDb().transaction(async (tx) => {
    const { relation: found, own, other } = await lockRelation(tx, allianceId, relationId);
    await requireRight(tx, actorId, allianceId, 'diplomacy');
    if (found.status !== 'proposed' || found.proposedBy === allianceId) {
      fail(ErrorCode.VALIDATION_ERROR, 'Only the other alliance can accept this proposal');
    }
    // The proposer already counts its proposal; the accepting side gains one pact.
    if (found.kind === 'ally') {
      await requireAllyRoom(tx, own, 1);
      await requireAllyRoom(tx, other, 0);
    }
    await activateRelation(tx, relationId);
    await notifyBoth(
      tx,
      [own.id, other.id],
      `${relationId}:active`,
      `${label(own)} and ${label(other)} entered ${RELATION_LABEL[found.kind]}`,
      relationData('relation_started', own, found.kind, other),
      now
    );
  });
}

/** Either side ends a relation or withdraws or declines a proposal; a war only after 48 hours. */
export async function endRelation(
  actorId: string,
  allianceId: string,
  relationId: string,
  now = gameNow()
): Promise<void> {
  await getDb().transaction(async (tx) => {
    const { relation: found, own, other } = await lockRelation(tx, allianceId, relationId);
    await requireRight(tx, actorId, allianceId, 'diplomacy');
    if (found.kind === 'war' && now.getTime() < found.createdAt.getTime() + ALLIANCE.WAR_MIN_MS) {
      fail(ErrorCode.VALIDATION_ERROR, 'A war can be ended 48 hours after the declaration');
    }
    await deleteRelation(tx, relationId);
    const summary =
      found.status === 'proposed'
        ? `${label(own)} withdrew or declined ${RELATION_LABEL[found.kind]} with ${label(other)}`
        : `${label(own)} ended ${RELATION_LABEL[found.kind]} with ${label(other)}`;
    await notifyBoth(
      tx,
      [own.id, other.id],
      // An offer that never became a relation stays between the two alliances (see the logbook).
      `${relationId}:${found.status === 'proposed' ? 'declined' : 'ended'}`,
      summary,
      relationData('relation_ended', own, found.kind, other),
      now
    );
  });
}

/**
 * The alliance's diplomacy. Everyone sees active relations; proposals only the two alliances'
 * members. `warScore` is filled in by the combat module.
 */
export async function listAllianceRelations(
  viewerId: string,
  allianceId: string
): Promise<AllianceRelation[]> {
  const db = getDb();
  if (!(await findAlliance(db, allianceId))) return fail(ErrorCode.NOT_FOUND, 'Alliance not found');
  const viewerAlliance = (await findMembership(db, viewerId))?.allianceId;
  const rows = await listRelations(db, allianceId);
  return rows
    .filter(
      ({ relation, other }) =>
        relation.status === 'active' || viewerAlliance === allianceId || viewerAlliance === other.id
    )
    .map(({ relation, other }) => ({
      id: relation.id,
      allianceId: other.id,
      tag: other.tag,
      name: other.name,
      kind: relation.kind,
      status: relation.status,
      proposedByUs: relation.proposedBy === allianceId,
      createdAt: relation.createdAt.toISOString(),
      endableAt: new Date(
        relation.createdAt.getTime() + (relation.kind === 'war' ? ALLIANCE.WAR_MIN_MS : 0)
      ).toISOString(),
      warScore: null,
    }));
}
