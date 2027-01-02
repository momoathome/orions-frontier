import type { AllianceRole } from '@orions-frontier/shared';

/**
 * null = no limit. Raising it is a config change; introducing one later forces kicks. Exported on
 * its own so importers see `number | null`, not the narrowed literal.
 */
export const MAX_ALLIANCE_MEMBERS: number | null = 20;

/** Bots keep to small alliances, so that no block arises a single player cannot touch. */
export const MAX_BOT_ALLIANCE_MEMBERS = 6;

export const ALLIANCE = {
  REQUEST_TTL_MS: 7 * 24 * 60 * 60 * 1_000,
  /** Blocks joining again after leaving or being removed, against tag hopping. */
  JOIN_COOLDOWN_MS: 24 * 60 * 60 * 1_000,
  FOUNDER_INACTIVE_MS: 14 * 24 * 60 * 60 * 1_000,
  TAG_PATTERN: /^[\p{L}\p{N}._\-]{2,5}$/u,
  NAME_MIN: 3,
  NAME_MAX: 32,
  DESCRIPTION_MAX: 2_000,
  MESSAGE_MAX: 500,
  POST_MAX: 2_000,
  /** Older posts are deleted when a new one is written. */
  POSTS_KEPT: 200,
  CIRCULAR_COOLDOWN_MS: 60 * 60 * 1_000,
  /** Active and proposed ally relations per alliance; NAP and war are unlimited. */
  MAX_ALLY_RELATIONS: 3,
  /** A declared war can be ended only after this. */
  WAR_MIN_MS: 48 * 60 * 60 * 1_000,
} as const;

export type AllianceAction =
  | 'manage_requests'
  | 'kick'
  | 'set_role'
  | 'edit_profile'
  | 'moderate_posts'
  | 'circular'
  | 'diplomacy'
  | 'transfer_founder'
  | 'disband';

const RANK: Record<AllianceRole, number> = { founder: 2, officer: 1, member: 0 };

/** The rights table of the alliance plan. `target` is the role of the member acted on. */
export const canAllianceAction = (
  role: AllianceRole,
  action: AllianceAction,
  target?: AllianceRole
): boolean => {
  switch (action) {
    case 'manage_requests':
    case 'edit_profile':
    case 'moderate_posts':
    case 'circular':
    case 'diplomacy':
      return RANK[role] >= RANK.officer;
    case 'kick':
      return target !== undefined && RANK[role] >= RANK.officer && RANK[role] > RANK[target];
    case 'set_role':
    case 'transfer_founder':
    case 'disband':
      return role === 'founder';
  }
};
