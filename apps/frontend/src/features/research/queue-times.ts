import {
  calculateResearchDuration,
  calculateResearchSlots,
  getResearchDefinition,
  requirementBlockers,
  researchRequirements,
} from '@orions-frontier/game-config';
import type { ResearchKey, ResearchLevels, ResearchState } from '@orions-frontier/shared';

/** Estimated run of a waiting job; `endsAt` is a timestamp in milliseconds. */
export interface JobTime {
  durationSeconds: number;
  endsAt: number;
}

/**
 * When each waiting research ends if nothing changes, by the server's rules: in queue order, as
 * slots free up, one level per technology at a time, and only once its prerequisites are done.
 * A job that cannot be placed has no entry, and neither has a paused one or what waits for it.
 */
export function estimateQueueTimes(state: ResearchState, now: number): Map<string, JobTime> {
  const levels: ResearchLevels = {};
  const running: { key: ResearchKey; endsAt: number }[] = [];
  for (const tech of state.technologies) {
    levels[tech.definition.key] = tech.level;
    if (tech.completesAt !== null) {
      running.push({
        key: tech.definition.key,
        endsAt: Math.max(now, Date.parse(tech.completesAt)),
      });
    }
  }
  const times = new Map<string, JobTime>();
  let waiting = state.queue.filter((job) => !state.pausedJobIds.includes(job.id));
  let at = now;
  while (waiting.length > 0) {
    for (const job of waiting) {
      if (running.length >= calculateResearchSlots(levels, state.laboratories)) break;
      const key = getResearchDefinition(job.key)?.key;
      if (!key || running.some((entry) => entry.key === key)) continue;
      if (job.targetLevel !== (levels[key] ?? 0) + 1) continue;
      // Building levels were checked when the job was queued.
      const blocked = requirementBlockers(researchRequirements(key, job.targetLevel), levels, {});
      if (blocked.some((blocker) => blocker.type === 'research')) continue;
      const durationSeconds = calculateResearchDuration(key, job.targetLevel, state.laboratories);
      const endsAt = at + durationSeconds * 1_000;
      times.set(job.id, { durationSeconds, endsAt });
      running.push({ key, endsAt });
    }
    waiting = waiting.filter((job) => !times.has(job.id));
    running.sort((a, b) => a.endsAt - b.endsAt);
    const next = running.shift();
    if (!next) break;
    at = next.endsAt;
    levels[next.key] = (levels[next.key] ?? 0) + 1;
  }
  return times;
}
