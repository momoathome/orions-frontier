import type { AdminPlayerProgress } from '@orions-frontier/shared';

const DAY_MS = 86_400_000;
const CALENDAR_DAYS = 90;

export type CalendarDayState = 'active' | 'inactive' | 'uncounted';

/** `uncounted`: before the signup or before active days were counted at all. */
export function calendarDays({
  today,
  signupDay,
  firstCountedDay,
  activeDays,
}: Pick<AdminPlayerProgress, 'today' | 'signupDay' | 'firstCountedDay' | 'activeDays'>): {
  day: string;
  state: CalendarDayState;
}[] {
  const active = new Set(activeDays);
  return Array.from({ length: CALENDAR_DAYS }, (_, index) => {
    const day = new Date(Date.parse(today) - (CALENDAR_DAYS - 1 - index) * DAY_MS)
      .toISOString()
      .slice(0, 10);
    const isCounted = firstCountedDay !== null && day >= firstCountedDay && day >= signupDay;
    return { day, state: active.has(day) ? 'active' : isCounted ? 'inactive' : 'uncounted' };
  });
}
