// Top-down outlines of every ship, drawn for this game: one trait per ship that survives at 16 px,
// pointed hulls for fighters, blunt ones for work and cargo. See docs/visible-combat.md.

import { isKeyOf } from '@orions-frontier/shared';

interface ShipSilhouette {
  /** World units from nose to tail; grows with the crew, but far slower. */
  length: number;
  /**
   * The upper half from nose to tail as x,y pairs, nose towards +x, in percent of the length. It
   * starts and ends on the axis; the lower half is its mirror image.
   */
  half: string;
}

const SILHOUETTES = {
  // Long needle, small wings at the back.
  merlin: { length: 9, half: '50,0 30,5 0,7 -10,10 -30,38 -38,38 -30,12 -50,8 -44,0' },
  // Broad delta.
  comet: { length: 11, half: '50,0 10,9 -35,45 -45,42 -32,16 -50,18 -42,0' },
  // Wings swept forward.
  javelin: { length: 13, half: '50,0 40,7 10,12 20,48 6,46 -20,16 -50,20 -42,0' },
  // Four arms, an X.
  sentinel: { length: 14, half: '50,0 20,8 5,10 2,48 -8,48 -12,14 -42,36 -50,32 -30,8 -36,0' },
  // Wide shoulders with a gun barrel on each, narrow tail.
  ares: { length: 22, half: '32,0 28,9 12,11 12,30 50,31 50,36 12,41 -6,42 -22,18 -50,13 -50,0' },
  // Broad bomber hull, a bomb bay bulging on each side.
  hammer: {
    length: 26,
    half: '50,0 50,15 42,23 16,23 16,36 -18,36 -18,22 -36,22 -40,28 -50,28 -50,0',
  },
  // Heavy spearhead on a short, thick shaft.
  nova: { length: 28, half: '50,0 38,9 2,29 -20,31 -13,17 -30,17 -36,28 -50,28 -42,0' },
  // Twin prongs.
  horus: { length: 40, half: '18,0 20,8 50,14 16,22 -12,20 -22,36 -36,36 -34,16 -50,14 -46,0' },
  // Bastion with engine pods at its sides.
  reaper: {
    length: 54,
    half: '50,0 42,12 0,18 -6,28 10,32 10,43 -28,43 -28,32 -34,20 -50,18 -50,0',
  },
  // Plain drill tip on a stubby body.
  mole: { length: 10, half: '50,0 8,13 8,30 -22,30 -28,18 -50,14 -50,0' },
  // Stepped drill on a slim waist, broad braces at the back.
  titan: {
    length: 20,
    half: '50,0 42,9 30,9 30,20 16,20 16,32 2,32 2,13 -16,13 -16,48 -36,48 -36,18 -50,18 -50,0',
  },
  // Crab: small body, two thin pincers closing in front.
  collector: {
    length: 10,
    half: '-8,0 -8,12 12,26 36,20 46,5 50,14 42,30 12,38 -14,28 -26,14 -50,10 -50,0',
  },
  // Open grab arms in front, fins behind.
  reclaimer: { length: 20, half: '26,0 24,12 50,24 40,38 6,30 -20,18 -34,30 -50,26 -48,0' },
  // Round head, thick body, solar wings.
  settler: {
    length: 26,
    half: '50,0 42,16 26,24 10,16 -14,14 -18,34 -34,34 -36,12 -50,10 -50,0',
  },
  // Slim box.
  courier: { length: 10, half: '50,0 40,8 2,8 -2,20 -34,20 -38,8 -50,8 -50,0' },
  // A row of containers.
  hauler: {
    length: 22,
    half: '50,0 46,9 32,9 32,24 12,24 12,9 6,9 6,24 -14,24 -14,9 -20,9 -20,24 -38,24 -50,16 -50,0',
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
  const upper = SILHOUETTES[key].half.split(' ').map((point): [number, number] => {
    const [x = 0, y = 0] = point.split(',').map(Number);
    return [(x * length) / 100, (y * length) / 100];
  });
  const lower = upper
    .slice(1, -1)
    .reverse()
    .map(([x, y]): [number, number] => [x, -y]);
  return [...upper, ...lower];
}
