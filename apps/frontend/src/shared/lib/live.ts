import { reactive } from 'vue';

const timeLapseScale = Number(import.meta.env.VITE_TIME_LAPSE_SCALE || 1);
const timeLapseStartedAt = Number(import.meta.env.VITE_TIME_LAPSE_STARTED_AT || 0);

/** Game time in ms; the dev time-lapse runs it faster, like the API's gameNow(). */
export const gameNow = (): number =>
  timeLapseScale === 1
    ? Date.now()
    : timeLapseStartedAt + (Date.now() - timeLapseStartedAt) * timeLapseScale;

/** True in the dev time-lapse (`npm run time-lapse`). */
export const timeLapse = timeLapseScale !== 1;

/**
 * Game clock (ticks while the overview runs) and whether live updates have been missing for a few
 * seconds; the WebSocket client reconnects by itself and reloads everything afterwards.
 */
export const live = reactive({ now: gameNow(), reconnecting: false });

/**
 * Runs a background load and tells whether it succeeded. A failed one keeps the last state without
 * a message: the player did not ask for it and cannot fix it.
 */
export async function guarded(load: () => Promise<unknown>): Promise<boolean> {
  try {
    await load();
    return true;
  } catch {
    return false;
  }
}
