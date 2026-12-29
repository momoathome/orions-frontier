import { addDays } from '../../lib/utc-day.js';

/** Days from `from` to `to`, both included. */
export const daysBetween = (from: string, to: string): string[] => {
  const days = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
};

export const sumOf = <T>(items: T[], value: (item: T) => number) =>
  items.reduce((sum, item) => sum + value(item), 0);

const SHOWN_WEEKS = 13;

/** The Mondays of the last 13 weeks, oldest first; the last one is that of `today`. */
export const lastWeeks = (today: string): string[] => {
  const monday = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
  return Array.from({ length: SHOWN_WEEKS }, (_, index) =>
    addDays(monday, 7 * (index + 1 - SHOWN_WEEKS))
  );
};
