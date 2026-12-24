import type { CombatReport, VisibleBattle } from '@orions-frontier/shared';
import {
  contactBattle,
  DEBRIS_OFFSET,
  DECISION_END,
  planBattle,
  reportBattle,
  STATION_FALL,
  type BattlePlan,
} from './battle-scene.js';

// Decides which battle plays when: live ones once, waves at one station in turn, and the replay a
// player asked for. Time comes in as real milliseconds, so the scenes run at the same pace always.
// known-limit: in the sped-up dev time-lapse battles are over before a poll sees them; feed it the
// game clock if battles should show there.

/** A battle first seen this late still plays from its start; later the viewer joins midway. */
const FRESH_SECONDS = 15;
/** Pace of a wave while the next one already waits at the same station. */
const HURRY = 4;
/** Reduced motion shows one still of the result, a destroyed station halfway through its fall. */
const stillSecond = ({ battle, seconds }: BattlePlan) =>
  seconds * (battle.stationDestroyed ? 1 - (1 - DECISION_END) / 4 : DECISION_END + 0.02);

export interface PlayingBattle {
  plan: BattlePlan;
  second: number;
}

export interface ReplayState {
  /** Whole seconds, so listeners hear of it once a second. */
  second: number;
  seconds: number;
  speed: 1 | 2;
  /** The winner stands; only the aftermath is left. */
  decided: boolean;
  ended: boolean;
  /** Reduced motion: a still of the result instead of a playback. */
  still: boolean;
}

/** With the survivors' flight home, which starts for real as soon as the battle is decided. */
interface ScheduledBattle extends PlayingBattle {
  returnTripId: string | null;
  arrivesAt: number;
}

const samePlace = (a: BattlePlan, b: BattlePlan) =>
  a.battle.x === b.battle.x && a.battle.y === b.battle.y;

export class BattlePlayer {
  /** Oldest first, as the server lists them; finished ones stay out through `seen`. */
  private live: ScheduledBattle[] = [];
  private seen = new Set<string>();
  private doomed: { stationId: string; fallen: boolean }[] = [];
  private replay: (ScheduledBattle & { speed: 1 | 2 }) | null = null;

  constructor(private reducedMotion: () => boolean = () => false) {}

  /** The battles of the last poll; `now` is the game clock their arrival is told in. */
  addLive(battles: VisibleBattle[], now: number): void {
    for (const entry of battles) {
      const { id, arrivesAt, returnTripId } = entry.kind === 'report' ? entry.report : entry;
      if (this.seen.has(id)) continue;
      this.seen.add(id);
      const battle = entry.kind === 'report' ? reportBattle(entry.report) : contactBattle(entry);
      if (!battle) continue;
      const plan = planBattle(battle);
      const arrived = new Date(arrivesAt).getTime();
      const late = Math.max(0, (now - arrived) / 1_000);
      if (late >= plan.seconds) continue;
      this.live.push({
        plan,
        second: late <= FRESH_SECONDS ? 0 : late,
        returnTripId,
        arrivesAt: arrived,
      });
    }
  }

  /** Plays a report again; returns its plan for the camera, null if there was no battle. */
  startReplay(report: CombatReport): BattlePlan | null {
    const battle = reportBattle(report);
    if (!battle) return null;
    const plan = planBattle(battle);
    this.replay = {
      plan,
      second: this.reducedMotion() ? plan.seconds : 0,
      speed: 1,
      returnTripId: report.returnTripId,
      arrivesAt: new Date(report.arrivesAt).getTime(),
    };
    return plan;
  }

  stopReplay(): void {
    this.replay = null;
  }

  restartReplay(): void {
    if (this.replay) this.replay.second = 0;
  }

  /** Jumps to the result, whose aftermath still plays; a second time to the end. */
  skipReplay(): void {
    if (!this.replay) return;
    const { plan, second } = this.replay;
    const decision = plan.seconds * DECISION_END;
    this.replay.second = second < decision ? decision : plan.seconds;
  }

  setReplaySpeed(speed: 1 | 2): void {
    if (this.replay) this.replay.speed = speed;
  }

  replayState(): ReplayState | null {
    if (!this.replay) return null;
    const { plan, second, speed } = this.replay;
    const ended = second >= plan.seconds;
    return {
      second: ended ? Math.ceil(plan.seconds) : Math.floor(second),
      seconds: Math.ceil(plan.seconds),
      speed,
      decided: second >= plan.seconds * DECISION_END,
      ended,
      still: this.reducedMotion(),
    };
  }

  /** The replay as long as it is on the map: until its end, a still until it is closed. */
  private shownReplay() {
    const { replay } = this;
    return replay && (this.reducedMotion() || replay.second < replay.plan.seconds) ? replay : null;
  }

  /** Moves everything on by `elapsedMs` and returns the scenes to draw. */
  advance(elapsedMs: number): PlayingBattle[] {
    const elapsed = elapsedMs / 1_000;
    const { replay } = this;
    if (replay)
      replay.second = Math.min(replay.plan.seconds, replay.second + elapsed * replay.speed);

    const playing: PlayingBattle[] = [];
    for (const [index, entry] of this.live.entries()) {
      const first = this.live.findIndex((other) => samePlace(other.plan, entry.plan)) === index;
      if (!first) continue;
      const waiting = this.live.some(
        (other, later) => later > index && samePlace(other.plan, entry.plan)
      );
      entry.second += elapsed * (waiting ? HURRY : 1);
      if (entry.second < entry.plan.seconds) playing.push(entry);
    }
    this.doomed = this.live
      .filter(({ plan }) => plan.battle.stationDestroyed)
      .map(({ plan: { battle, seconds }, second }) => ({
        stationId: battle.stationId,
        // The still of reduced motion shows it falling from the start.
        fallen: this.reducedMotion() || second >= seconds * STATION_FALL,
      }));
    this.live = this.live.filter((entry) => entry.second < entry.plan.seconds);

    const still = this.reducedMotion();
    const shown = this.shownReplay();
    // A replay has its station to itself while it plays.
    const scenes = shown
      ? [...playing.filter((entry) => !samePlace(entry.plan, shown.plan)), shown]
      : playing;
    return still ? scenes.map(({ plan }) => ({ plan, second: stillSecond(plan) })) : scenes;
  }

  /** Flights home the map holds back until their battle has played. */
  heldTrips(): Set<string> {
    const shown = this.shownReplay();
    return new Set(
      [...this.live, ...(shown ? [shown] : [])].flatMap(({ returnTripId }) => returnTripId ?? [])
    );
  }

  /** Stations the live scenes destroy; `fallen` as soon as they come apart. */
  doomedStations(): { stationId: string; fallen: boolean }[] {
    return this.doomed;
  }

  /** Where debris of a battle still playing lies already, and since when. */
  heldDebris(): { x: number; y: number; since: number }[] {
    return this.live.map(({ plan: { battle }, arrivesAt }) => ({
      x: battle.x + DEBRIS_OFFSET.x,
      y: battle.y + DEBRIS_OFFSET.y,
      since: arrivesAt,
    }));
  }
}
