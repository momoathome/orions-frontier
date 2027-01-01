import { ALLIANCE } from '@orions-frontier/game-config';
import {
  ErrorCode,
  STATION_NAME_MAX,
  StationNameSchema,
  USERNAME_MAX,
  USERNAME_MIN,
  UsernameSchema,
  type AdminAction,
  type AdminAllianceAction,
  type AdminStationAction,
} from '@orions-frontier/shared';
import { ApiError } from '../../shared/api/api-client.js';

export interface FieldErrors {
  name?: string | undefined;
  tag?: string | undefined;
}

function problemOf(
  { error }: ReturnType<typeof UsernameSchema.safeParse>,
  what: string,
  min: number,
  max: number
): string | undefined {
  const issue = error?.issues[0];
  if (issue?.code === 'too_small') {
    return `${what} needs at least ${min} ${min === 1 ? 'character' : 'characters'}`;
  }
  if (issue?.code === 'too_big') return `${what} can have at most ${max} characters`;
  return issue?.message;
}

/** What the server would refuse, found before sending; empty if nothing. */
export function checkAction(
  action: AdminAction,
  { name }: { name: string },
  currentName: string
): FieldErrors {
  const nameProblem =
    action !== 'rename'
      ? undefined
      : name.trim() === currentName
        ? 'The account already has this name'
        : problemOf(UsernameSchema.safeParse(name), 'The name', USERNAME_MIN, USERNAME_MAX);
  return { name: nameProblem };
}

/** The same for an action on a station. */
export function checkStationAction(
  action: AdminStationAction,
  { name }: { name: string },
  currentName: string
): FieldErrors {
  const nameProblem =
    action !== 'rename_station'
      ? undefined
      : name.trim() === currentName
        ? 'The station already has this name'
        : problemOf(StationNameSchema.safeParse(name), 'The name', 1, STATION_NAME_MAX);
  return { name: nameProblem };
}

/** The same for an action on an alliance; the server knows which names are taken. */
export function checkAllianceAction(
  action: AdminAllianceAction,
  { name, tag }: { name: string; tag: string },
  current: { name: string; tag: string }
): FieldErrors {
  if (action !== 'rename_alliance') return {};
  const newName = name.trim().replace(/\s+/g, ' ');
  const newTag = tag.trim();
  if (newName === current.name && newTag === current.tag) {
    return { name: 'The alliance already has this name and tag' };
  }
  const { NAME_MIN, NAME_MAX, TAG_PATTERN } = ALLIANCE;
  return {
    name:
      newName.length < NAME_MIN || newName.length > NAME_MAX
        ? `The name needs ${NAME_MIN}–${NAME_MAX} characters`
        : undefined,
    tag: TAG_PATTERN.test(newTag) ? undefined : 'The tag needs 2–5 letters, digits or . _ -',
  };
}

/**
 * Whether the page may show an old state after this failure: the account changed elsewhere, or the
 * answer was lost. Refused input is checked before anything else.
 */
export const mayBeStale = (error: unknown): boolean =>
  !(error instanceof ApiError && error.code === ErrorCode.VALIDATION_ERROR);
