import { expect, test } from 'vitest';
import { fogImage } from '../../src/features/map/world/fog';

const sector = (sectorX: number) => ({ sectorX, sectorY: 0, features: {} });
const map = { sectorSize: { width: 6_000, height: 5_000 }, sectors: [sector(0), sector(1)] };

test('known sectors stay clear, the unknown is fogged and the same map looks the same', () => {
  const fog = fogImage(map);
  const alphaAt = (x: number, y: number) => {
    const px = Math.floor((x - fog.area.x) / fog.cell);
    const py = Math.floor((y - fog.area.y) / fog.cell);
    return fog.data[(py * fog.width + px) * 4 + 3];
  };
  // Middle of each sector, then beyond the border on either axis.
  expect(alphaAt(0, 0)).toBe(0);
  expect(alphaAt(6_000, 0)).toBe(0);
  expect(alphaAt(3_000, 7_500)).toBeGreaterThan(240);
  expect(alphaAt(-9_000, 0)).toBeGreaterThan(240);
  // Compared as buffers: a deep equal over this many pixels takes seconds.
  expect(Buffer.from(fogImage(map).data.buffer).equals(Buffer.from(fog.data.buffer))).toBe(true);
});
