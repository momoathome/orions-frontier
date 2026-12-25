import type { PushPayload } from '@orions-frontier/shared';

type Sound = PushPayload['kind'];
interface Tone {
  /** Hertz; with `to` it glides there. */
  from: number;
  to?: number;
  at: number;
  seconds: number;
  wave: OscillatorType;
  gain: number;
}

const tone = (
  from: number,
  at: number,
  seconds: number,
  gain = 0.5,
  wave: OscillatorType = 'sine',
  to?: number
): Tone => ({ from, to, at, seconds, wave, gain });

// Generated instead of loaded: no files, no licences.
const RISING = [tone(523, 0, 0.18), tone(659, 0.11, 0.18), tone(784, 0.22, 0.45)];
const SOUNDS: Record<Sound, Tone[]> = {
  // Three urgent sweeps over a low growl.
  attack: [0, 0.32, 0.64].flatMap((at) => [
    tone(660, at, 0.26, 0.3, 'sawtooth', 990),
    tone(165, at, 0.26, 0.5, 'triangle'),
  ]),
  // A deep hit that fades.
  battle: [tone(170, 0, 0.7, 0.9, 'triangle', 48), tone(92, 0.05, 0.9, 0.5)],
  research: RISING,
  construction: RISING,
  // Two soft notes, the second lower.
  storage: [tone(587, 0, 0.28, 0.45), tone(440, 0.2, 0.45, 0.45)],
  message: [tone(1175, 0, 0.09, 0.35), tone(1568, 0.07, 0.3, 0.3)],
  test: RISING,
};

const REPEAT_AFTER_MS = 10_000;
const RESUME_TIMEOUT_MS = 250;
const lastPlayed = new Map<Sound, number>();
let audio: AudioContext | null = null;

/** Browsers allow sound only after the first click or key, so the context starts then. */
export function unlockSoundOnInput(): () => void {
  const unlock = () => {
    audio ??= new AudioContext();
    void audio.resume();
  };
  const events = ['pointerdown', 'keydown'] as const;
  for (const name of events) window.addEventListener(name, unlock, { capture: true });
  return () => {
    for (const name of events) window.removeEventListener(name, unlock, { capture: true });
  };
}

/** Plays a sound; false when the browser does not allow it, so the system sound can step in. */
export async function playSound(kind: Sound, volume: number): Promise<boolean> {
  // Turned down on purpose counts as played: the system sound must not replace it.
  if (volume === 0) return true;
  const context = (audio ??= new AudioContext());
  if (context.state !== 'running') {
    await Promise.race([
      context.resume().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, RESUME_TIMEOUT_MS)),
    ]);
    // TypeScript still assumes the state from before the wait.
    if (!isRunning(context)) return false;
  }
  const master = context.createGain();
  // Hearing is logarithmic; squaring makes the middle of the slider sound like half.
  master.gain.value = volume ** 2;
  master.connect(context.destination);
  const start = context.currentTime + 0.02;
  for (const { from, to, at, seconds, wave, gain } of SOUNDS[kind]) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const begin = start + at;
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(from, begin);
    if (to) oscillator.frequency.exponentialRampToValueAtTime(to, begin + seconds);
    envelope.gain.setValueAtTime(0, begin);
    envelope.gain.linearRampToValueAtTime(gain, begin + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.001, begin + seconds);
    oscillator.connect(envelope).connect(master);
    oscillator.start(begin);
    oscillator.stop(begin + seconds + 0.02);
  }
  return true;
}
const isRunning = (context: AudioContext) => context.state === 'running';

/** For notifications: several of one kind in a row sound once, only attacks always do. */
export async function announce(kind: Sound, volume: number, now = Date.now()): Promise<boolean> {
  if (kind !== 'attack' && kind !== 'test') {
    if (now - (lastPlayed.get(kind) ?? -REPEAT_AFTER_MS) < REPEAT_AFTER_MS) return true;
  }
  const played = await playSound(kind, volume);
  if (played) lastPlayed.set(kind, now);
  return played;
}
