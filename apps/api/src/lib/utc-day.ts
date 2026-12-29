const DAY_MS = 24 * 60 * 60 * 1_000;

/** The UTC day of a point in time as `YYYY-MM-DD`, like a `date` column. */
export const utcDay = (date: Date): string => date.toISOString().slice(0, 10);

/** The day `days` after `day`, or before it with a negative number. */
export const addDays = (day: string, days: number): string =>
  utcDay(new Date(Date.parse(day) + days * DAY_MS));
