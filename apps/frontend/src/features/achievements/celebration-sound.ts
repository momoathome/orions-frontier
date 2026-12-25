import { SETTLED_AT } from './supernova.js';

const CHORD = [523, 659, 784, 1047, 1319, 1568];
let audio: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function noiseBuffer(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
  return buffer;
}

/**
 * The sound of the supernova: a falling pull, silence, the hit, then a chord with a note more per
 * tier. Generated like the notification sounds. Returns a stop that fades it out quickly; silent
 * until the player has clicked or typed once, as browsers demand.
 */
export function playCelebrationSound(intensity: number, volume: number): () => void {
  if (volume === 0 || !navigator.userActivation.hasBeenActive) return () => undefined;
  const context = (audio ??= new AudioContext());
  void context.resume().catch(() => undefined);
  const master = context.createGain();
  // Hearing is logarithmic; squaring makes the middle of the slider sound like half.
  master.gain.value = volume ** 2;
  // The hit adds up many voices; the compressor keeps it from clipping.
  master.connect(context.createDynamicsCompressor()).connect(context.destination);
  const start = context.currentTime + 0.03;

  const envelope = (at: number, seconds: number, gain: number, swell = false) => {
    const node = context.createGain();
    const peak = swell ? start + at + seconds * 0.85 : start + at + 0.008;
    node.gain.setValueAtTime(0.0001, start + at);
    node.gain.exponentialRampToValueAtTime(gain, peak);
    node.gain.exponentialRampToValueAtTime(0.0001, start + at + seconds);
    node.connect(master);
    return node;
  };
  const tone = (
    [from, to]: [number, number],
    at: number,
    seconds: number,
    gain: number,
    wave: OscillatorType,
    swell = false
  ) => {
    const oscillator = context.createOscillator();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(from, start + at);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + at + seconds);
    oscillator.connect(envelope(at, seconds, gain, swell));
    oscillator.start(start + at);
    oscillator.stop(start + at + seconds + 0.05);
  };
  const rush = ([from, to]: [number, number], at: number, seconds: number, gain: number) => {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    source.buffer = noise ??= noiseBuffer(context);
    source.loop = true;
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(from, start + at);
    filter.frequency.exponentialRampToValueAtTime(to, start + at + seconds);
    source.connect(filter).connect(envelope(at, seconds, gain));
    source.start(start + at);
    source.stop(start + at + seconds);
  };

  tone([900, 60], 0, 1.15, 0.22, 'sine', true);
  rush([5_000, 300], 0, 1.15, 0.2);
  tone([150, 32], 1.45, 1.1, 1.35, 'sine');
  rush([900, 90], 1.45, 0.5, 0.67);
  rush([3_000, 120], 1.45, 1.4, 0.5);
  CHORD.slice(0, 2 + intensity).forEach((note, index) => {
    const at = SETTLED_AT - 0.35 + index * 0.09;
    tone([note, note], at, 1.6, 0.2, 'triangle');
    tone([note * 2, note * 2], at, 1, 0.05, 'sine');
  });
  return () => {
    master.gain.setTargetAtTime(0, context.currentTime, 0.08);
  };
}
