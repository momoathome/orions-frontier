import type { Contract, ContractTarget } from '@orions-frontier/shared';
import { resourceName } from '../../shared/lib/resources.js';

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** What the old machine says to its contract. */
export function relayMessage(target: ContractTarget): string {
  switch (target.kind) {
    case 'mining':
      return `${resourceName(target.resourceKey)} share of your mining: ${percent(target.share)}. Recommended: ${percent(target.targetShare)}. The recommendation is 212 years old. Deliver anyway.`;
    case 'building':
      return 'Inspection result: lagging behind. The last inspector left 212 years ago. The result stands.';
    case 'defense':
      return 'Threat assessment: outdated. Your defenses: also outdated. Correct the second one.';
    case 'research':
      return 'A gap was found in your archives. The Relay dislikes gaps.';
    case 'shipyard':
      return 'Fleet register incomplete. Entries are paid for when they fly.';
  }
}

export const BLOCKER_TEXT: Record<NonNullable<Contract['blocker']>, string> = {
  daily_limit: 'All places for today are taken',
  same_target: 'A running contract asks for the same',
  already_done: 'Already done',
};

export const STATE_TEXT: Record<Contract['state'], string> = {
  offered: 'Open',
  running: 'Running',
  fulfilled: 'Fulfilled',
  collected: 'Collected',
  returned: 'Returned',
  expired: 'Expired',
  lost: 'Station lost',
};

const ERROR_TEXT: Partial<Record<string, string>> = {
  ...BLOCKER_TEXT,
  not_open: 'This offer is no longer open',
  not_running: 'This contract no longer runs',
  storage_full: 'Not enough storage at this station. Make room or pick another one.',
  hangar_full: 'Not enough room in the hangar. Make room or pick another station.',
  already_collected: 'Already collected',
  too_late: 'The time to collect is over',
};
export const errorText = (reason: string): string =>
  ERROR_TEXT[reason] ?? 'That did not work. Please try again.';
