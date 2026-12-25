import { ACHIEVEMENTS, type AchievementDefinition } from '@orions-frontier/game-config';
import { required, type AchievementState, type AchievementUnlock } from '@orions-frontier/shared';

export const definitionOf = (key: AchievementUnlock['key']): AchievementDefinition =>
  required(
    ACHIEVEMENTS.find((definition) => definition.key === key),
    `achievement ${key}`
  );

export interface LineProgress {
  definition: AchievementDefinition;
  /** Highest unlocked tier, 0 for none. */
  tier: number;
  value: number;
  /** What the next tier needs; the last target once all are unlocked. */
  target: number;
  /** 0 to 1 towards the next tier. */
  share: number;
  complete: boolean;
}

/** The unlocked tiers come from the server, so a changed target never takes one away. */
export function lineProgress(state: AchievementState): LineProgress[] {
  const tiers = new Map<string, number>();
  for (const { key, tier } of state.unlocked) tiers.set(key, Math.max(tier, tiers.get(key) ?? 0));
  return ACHIEVEMENTS.map((definition) => {
    const tier = tiers.get(definition.key) ?? 0;
    const value = Math.min(...definition.counters.map((key) => state.counters[key] ?? 0));
    const complete = tier >= definition.tiers.length;
    const target = definition.tiers[complete ? tier - 1 : tier] ?? 1;
    return {
      definition,
      tier,
      value,
      target,
      share: complete ? 1 : Math.min(1, value / target),
      complete,
    };
  });
}

/** The open lines closest to their next tier; feats stay out, most have no progress to show. */
export const almostThere = (lines: LineProgress[], count = 3): LineProgress[] =>
  lines
    .filter(
      ({ complete, share, definition }) => !complete && share > 0 && definition.category !== 'Feats'
    )
    .sort((a, b) => b.share - a.share)
    .slice(0, count);

/** Feats have no tier; between the lines they rank like tier III. */
const rank = ({ key, tier }: AchievementUnlock) =>
  definitionOf(key).category === 'Feats' ? 3 : tier;

/** Everything not shown yet as one celebration: the highest unlock, and how many others came with it. */
export function nextCelebration(
  unlocked: AchievementState['unlocked']
): { unlock: AchievementUnlock; others: number } | null {
  // A line that jumped several tiers counts once, with its highest.
  const highest = new Map<string, AchievementUnlock>();
  for (const { key, tier, seen } of unlocked) {
    if (!seen && tier > (highest.get(key)?.tier ?? 0)) highest.set(key, { key, tier });
  }
  const [unlock, ...others] = [...highest.values()].sort((a, b) => rank(b) - rank(a));
  return unlock ? { unlock, others: others.length } : null;
}
