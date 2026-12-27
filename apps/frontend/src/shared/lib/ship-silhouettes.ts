// Top-down outlines of every ship, drawn after its picture: one trait per ship that survives at
// 16 px. See docs/visible-combat.md.

import { isKeyOf } from '@orions-frontier/shared';

interface ShipSilhouette {
  /** World units from nose to tail; grows with the crew, but far slower. */
  length: number;
  /**
   * The starboard half from nose to tail as x,y pairs, nose towards +x, in percent of the length. It
   * starts and ends on the axis; the port half is its mirror image unless `port` is given.
   */
  half: string;
  /** The port half of a lopsided ship, written the same way with positive y. */
  port?: string;
}

const SILHOUETTES = {
  // Dart with a long nose, two fins swept back.
  merlin: { length: 9, half: '50,0 8,8 -14,12 -34,42 -48,44 -36,14 -50,10 -44,0' },
  // Broad delta, its back edge cut into flaps.
  comet: { length: 11, half: '50,0 24,8 -28,47 -40,46 -36,31 -46,29 -41,14 -50,12 -46,0' },
  // Forked bow, a rail gun between the prongs.
  javelin: { length: 13, half: '4,0 4,5 50,8 50,14 14,31 -12,35 -16,28 -40,28 -50,16 -50,0' },
  // Shield plates held out in front of a small body.
  sentinel: {
    length: 14,
    half: '34,0 26,9 8,12 8,24 50,26 48,36 28,47 -14,47 -24,36 -16,24 -20,14 -50,14 -50,0',
  },
  // One giant cannon: open muzzle, then a row of rings.
  ares: {
    length: 22,
    half: '36,0 36,11 50,17 50,25 22,27 22,15 16,15 16,26 9,26 9,15 3,15 3,26 -4,26 -4,15 -10,15 -10,26 -17,26 -22,15 -28,21 -50,21 -50,0',
  },
  // A war hammer: block head across a narrow handle.
  hammer: {
    length: 26,
    half: '50,0 50,42 45,47 27,47 22,42 22,16 -6,22 -14,10 -28,10 -32,21 -50,21 -50,0',
  },
  // Ram bow, armoured shoulders amidships, a gap before the stern block.
  nova: {
    length: 28,
    half: '50,0 50,9 40,17 14,19 11,13 6,13 4,39 -3,45 -20,45 -26,36 -26,13 -33,13 -33,27 -46,27 -50,21 -50,0',
  },
  // Three pointed hulls side by side, the middle one longest.
  horus: {
    length: 40,
    half: '50,0 6,12 -2,12 -2,22 28,36 -6,47 -42,47 -42,25 -26,23 -26,12 -44,12 -50,8 -50,0',
  },
  // A scythe: one huge blade sweeping forward, a short claw on the other side.
  reaper: {
    length: 54,
    half: '18,0 -6,9 -14,20 6,37 -4,43 -24,37 -34,16 -50,14 -50,0',
    port: '18,0 -4,9 -10,22 0,34 18,35 34,26 50,10 39,33 19,47 -8,50 -28,41 -38,16 -50,14 -50,0',
  },
  // A beetle on four splayed legs.
  mole: {
    length: 10,
    half: '50,0 50,9 40,18 27,22 34,43 22,47 13,26 -8,26 -18,47 -30,43 -23,22 -42,14 -50,8 -50,0',
  },
  // A bridge: long beam on wide legs at both ends.
  titan: {
    length: 20,
    half: '50,0 50,12 46,14 46,47 30,47 26,15 -24,15 -28,47 -44,47 -44,12 -50,12 -50,0',
  },
  // Open cargo cage, the cockpit on one side only.
  collector: {
    length: 10,
    half: '8,0 8,12 50,14 50,21 6,22 6,28 30,28 37,36 28,46 -4,46 -14,34 -14,22 -36,20 -50,12 -50,0',
    port: '8,0 8,12 50,14 50,21 -26,22 -40,18 -50,12 -50,0',
  },
  // A floating dock: thick walls around an open bay.
  reclaimer: {
    length: 20,
    half: '-18,0 -18,17 50,17 50,32 44,37 -4,37 -4,44 -28,44 -28,35 -50,32 -50,0',
  },
  // Glass dome in front, living ring around the waist.
  settler: {
    length: 26,
    half: '50,0 48,9 42,16 32,18 22,14 10,14 10,48 -1,48 -1,11 -16,11 -16,24 -42,24 -44,10 -50,10 -50,0',
  },
  // Slim nose, three crates on each side, broad stern.
  courier: {
    length: 10,
    half: '50,0 44,6 24,11 20,6 14,6 14,18 -12,18 -12,7 -18,10 -28,25 -40,25 -44,14 -50,14 -50,0',
  },
  // Containers in rows, a tall bridge block across the stern.
  hauler: {
    length: 22,
    half: '50,0 50,12 40,13 40,8 34,8 34,20 18,20 18,8 12,8 12,23 -4,23 -4,8 -10,8 -10,26 -24,26 -28,42 -42,46 -46,16 -50,16 -50,0',
  },
} as const satisfies Record<string, ShipSilhouette>;

export type SilhouetteKey = keyof typeof SILHOUETTES;

export const isSilhouetteKey = (key: string): key is SilhouetteKey => isKeyOf(SILHOUETTES, key);

export const silhouetteKeys = Object.keys(SILHOUETTES).filter(isSilhouetteKey);

export const silhouetteLength = (key: SilhouetteKey): number => SILHOUETTES[key].length;

/** Closed outline as [x, y] points around 0,0, nose towards +x, `length` long. */
export function silhouetteOutline(
  key: SilhouetteKey,
  length: number = silhouetteLength(key)
): [number, number][] {
  const { half, port = half }: ShipSilhouette = SILHOUETTES[key];
  const points = (list: string, side: 1 | -1) =>
    list.split(' ').map((point): [number, number] => {
      const [x = 0, y = 0] = point.split(',').map(Number);
      return [(x * length) / 100, (side * y * length) / 100];
    });
  return [...points(half, 1), ...points(port, -1).slice(1, -1).reverse()];
}
