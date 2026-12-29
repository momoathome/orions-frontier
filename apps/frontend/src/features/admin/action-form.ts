import {
  ADMIN_REASON_MAX,
  ADMIN_REASON_MIN,
  AdminReasonSchema,
  ErrorCode,
  USERNAME_MAX,
  USERNAME_MIN,
  UsernameSchema,
  type AdminAction,
} from '@orions-frontier/shared';
import { ApiError } from '../../shared/api/api-client.js';

export interface FieldErrors {
  name?: string | undefined;
  reason?: string | undefined;
}

function problemOf(
  { error }: ReturnType<typeof UsernameSchema.safeParse>,
  what: string,
  min: number,
  max: number
): string | undefined {
  const issue = error?.issues[0];
  if (issue?.code === 'too_small') return `${what} needs at least ${min} characters`;
  if (issue?.code === 'too_big') return `${what} can have at most ${max} characters`;
  return issue?.message;
}

/** What the server would refuse, found before the password is spent on it; empty if nothing. */
export function checkAction(
  action: AdminAction,
  { name, reason }: { name: string; reason: string },
  currentName: string
): FieldErrors {
  const reasonProblem = problemOf(
    AdminReasonSchema.safeParse(reason),
    'The reason',
    ADMIN_REASON_MIN,
    ADMIN_REASON_MAX
  );
  const nameProblem =
    action !== 'rename'
      ? undefined
      : name.trim() === currentName
        ? 'The account already has this name'
        : problemOf(UsernameSchema.safeParse(name), 'The name', USERNAME_MIN, USERNAME_MAX);
  return { name: nameProblem, reason: reasonProblem };
}

/**
 * Whether the page may show an old state after this failure: the account changed elsewhere, or the
 * answer was lost. A wrong password and refused input are checked before anything else.
 */
export const mayBeStale = (error: unknown): boolean =>
  !(
    error instanceof ApiError &&
    (error.code === ErrorCode.INVALID_CREDENTIALS || error.code === ErrorCode.VALIDATION_ERROR)
  );
