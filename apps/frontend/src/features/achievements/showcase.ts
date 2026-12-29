/** Lines a visitor can earn on the page around the showcase. */
export const SHOWCASE_LINES = ['into_the_dark', 'new_horizons', 'warp_speed'] as const;
export type ShowcaseLine = (typeof SHOWCASE_LINES)[number];

/** The page around the showcase may be in another language than the medals. */
export interface ShowcaseCopy {
  title: string;
  lead: (lines: number, feats: number) => string;
  tiers: string;
  earnTitle: string;
  earned: (count: number) => string;
  allEarned: string;
  how: Record<ShowcaseLine, string>;
  replay: string;
  unlocked: (name: string) => string;
  celebrate: string;
  start: string;
  back: string;
}
