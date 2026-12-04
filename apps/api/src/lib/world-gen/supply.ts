import { WORLD_CONFIG } from '../world-config.js';
import { generateSector } from './sector-gen.js';

/** Reach of a station for the supply measure: Scanner 10 with Sensor Arrays 5. */
export const SUPPLY_REACH = 6_000;
/** Distance for the early Kyber check: the scanner at level 5. */
const NEAR_REACH = 3_000;

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * What the starting world of a seed holds per sector and per slot. Each rock counts once: it is
 * split evenly over every slot within `SUPPLY_REACH`, so a fully settled sector is the measure.
 */
export function measureSupply(seed: string) {
  const inner = WORLD_CONFIG.INITIAL_SECTOR_RADIUS;
  const outer = inner + 1;
  const rocks: { x: number; y: number; total: number; kyber: number; astatine: number }[] = [];
  const slots: { x: number; y: number; inner: boolean }[] = [];
  let innerTotal = 0;
  let innerRare = 0;
  let innerSectors = 0;
  for (let sectorY = -outer; sectorY <= outer; sectorY += 1) {
    for (let sectorX = -outer; sectorX <= outer; sectorX += 1) {
      const sector = generateSector(sectorX, sectorY, seed);
      const isInner = Math.max(Math.abs(sectorX), Math.abs(sectorY)) <= inner;
      if (isInner) innerSectors += 1;
      for (const rock of sector.asteroids) {
        const amount = (key?: string) =>
          rock.veins
            .filter((vein) => !key || vein.resourceKey === key)
            .reduce((sum, vein) => sum + vein.remainingAmount, 0);
        const entry = {
          x: rock.x,
          y: rock.y,
          total: amount(),
          kyber: amount('kyber_crystal'),
          astatine: amount('astatine'),
        };
        rocks.push(entry);
        if (isInner) {
          innerTotal += entry.total;
          innerRare += entry.kyber + entry.astatine;
        }
      }
      for (const slot of sector.spawnSlots) slots.push({ x: slot.x, y: slot.y, inner: isInner });
    }
  }
  const within = (a: { x: number; y: number }, b: { x: number; y: number }, reach: number) =>
    Math.hypot(a.x - b.x, a.y - b.y) <= reach;
  const shares = rocks.map(
    (rock) => slots.filter((slot) => within(slot, rock, SUPPLY_REACH)).length
  );
  const perSlot = slots
    .filter((slot) => slot.inner)
    .map((slot) => {
      const share = { total: 0, kyber: 0, astatine: 0, kyberNear: 0 };
      rocks.forEach((rock, index) => {
        if (within(slot, rock, NEAR_REACH)) share.kyberNear += rock.kyber;
        if (!within(slot, rock, SUPPLY_REACH)) return;
        const holders = shares[index] ?? 1;
        share.total += rock.total / holders;
        share.kyber += rock.kyber / holders;
        share.astatine += rock.astatine / holders;
      });
      return share;
    });
  const pick = (key: keyof (typeof perSlot)[number]) => perSlot.map((share) => share[key]);
  return {
    seed,
    perSector: Math.round(innerTotal / innerSectors),
    rareShare: innerRare / innerTotal,
    slotMedian: Math.round(median(pick('total'))),
    slotMin: Math.round(Math.min(...pick('total'))),
    kyberMedian: Math.round(median(pick('kyber'))),
    kyberMin: Math.round(Math.min(...pick('kyber'))),
    astatineMedian: Math.round(median(pick('astatine'))),
    astatineMin: Math.round(Math.min(...pick('astatine'))),
    kyberNearMin: Math.round(Math.min(...pick('kyberNear'))),
  };
}
