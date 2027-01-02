import type {
  AdminBotGoal,
  AdminMissionState,
  FlightKind,
  UserStatus,
} from '@orions-frontier/shared';
import { MISSION_TEXT } from '../onboarding/index.js';

/** Below this many players a percentage alone misleads. */
const SHOW_COUNTS_BELOW = 50;

/** "38% (3 of 8)", from 50 players on "38%", without players "–". */
export function formatShare(part: number, players: number): string {
  if (players === 0) return '–';
  const percent = formatPercent(part / players);
  return players < SHOW_COUNTS_BELOW ? `${percent} (${part} of ${players})` : percent;
}

/** A median or quartile: whole numbers from 10 on, below with one decimal place. */
export const formatMedian = (value: number | null): string =>
  value === null
    ? '–'
    : value.toLocaleString('en-US', { maximumFractionDigits: value < 10 ? 1 : 0 });

export const formatPercent = (share: number): string => `${Math.round(share * 100)}%`;

export const formatCount = (value: number): string => value.toLocaleString('en-US');

/** A UTC day (`2026-12-21`) as "21 Dec". */
export const formatDay = (day: string): string =>
  new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** A UTC day with its year: "21 Dec 2026". */
export const formatDate = (day: string): string =>
  new Date(day).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** Local date and time: "21 Dec 2026, 14:05". */
export const formatDateTime = (iso: string): string =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** A moment as the value of a `datetime-local` field, in local time. */
export function toLocalInput(at: Date): string {
  const local = new Date(at.getTime() - at.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const flightLabel = (kind: FlightKind): string => capitalized(kind);

/** "5 h", "2 h 30 min", "40 min". */
export function formatMinutes(minutes: number): string {
  const [hours, rest] = [Math.floor(minutes / 60), Math.round(minutes % 60)];
  return [hours > 0 && `${hours} h`, (rest > 0 || hours === 0) && `${rest} min`]
    .filter(Boolean)
    .join(' ');
}

/** "building_completed" as "Building completed". */
export const typeLabel = (type: string): string => capitalized(type.replaceAll('_', ' '));

export const goalLabel = (goal: AdminBotGoal): string =>
  goal === 'none' ? 'No goal' : typeLabel(goal);

export const missionLabel = (state: AdminMissionState): string =>
  state === 'finished' || state === 'hidden' ? capitalized(state) : MISSION_TEXT[state].title;

export const lastVisitLabel = (at: string | null): string => (at ? formatDateTime(at) : 'Never');

export const statusLabel = (status: UserStatus): string =>
  ({ active: 'Open', banned: 'Locked', inactive: 'Closed' })[status];
