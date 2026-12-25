import { formatCountdown } from './format.js';

export const pageTitle = (title?: string): string =>
  title ? `${title} · Orion's Frontier` : "Orion's Frontier";

/** The tab warns only of attacks, so it never blinks for trifles. */
export const gameTitle = (nextAttackAt: number | null, now: number): string =>
  pageTitle(
    nextAttackAt === null ? undefined : `⚠ ${formatCountdown(nextAttackAt, now)} Incoming attack`
  );
