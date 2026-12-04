import { parseArgs } from 'node:util';
import { WORLD_CONFIG, worldSeed } from '../lib/world-config.js';
import { calcDistance } from '../lib/travel.js';
import { generateSector } from '../lib/world-gen/sector-gen.js';
import { measureSupply } from '../lib/world-gen/supply.js';

// Usage: tsx src/tools/world-report.ts [--radius 8] [--seeds a,b,c] [--supply]
// Without --seeds it prints the reserve table of the starting world for the configured seed.
// --supply prints what the starting world holds per sector and per slot (see supply.ts).
const { values } = parseArgs({
  options: {
    radius: { type: 'string' },
    seeds: { type: 'string' },
    supply: { type: 'boolean' },
  },
});

const reserveByResource = (sector: ReturnType<typeof generateSector>) => {
  const result: Record<string, number> = {};
  for (const asteroid of sector.asteroids) {
    for (const vein of asteroid.veins) {
      result[vein.resourceKey] = (result[vein.resourceKey] ?? 0) + vein.remainingAmount;
    }
  }
  return result;
};

const RARE = new Set(['kyber_crystal', 'astatine']);
const freighterClass = (veins: { resourceKey: string }[]) => {
  const rare = veins.filter((vein) => RARE.has(vein.resourceKey)).length;
  return rare === 0 ? 'normal' : rare === veins.length ? 'veryRare' : 'rare';
};

/** Wrecks per seed: freighters by class, landmarks and how far the nearest lies from the center. */
function wreckReport(seed: string, radius: number) {
  const row = {
    seed,
    sectors: 0,
    freighters: 0,
    normal: 0,
    rare: 0,
    veryRare: 0,
    ruins: 0,
    megastructures: 0,
    nearestRuin: Infinity,
    nearestMegastructure: Infinity,
  };
  for (let sectorY = -radius; sectorY <= radius; sectorY += 1) {
    for (let sectorX = -radius; sectorX <= radius; sectorX += 1) {
      const sector = generateSector(sectorX, sectorY, seed);
      const ring = Math.max(Math.abs(sectorX), Math.abs(sectorY));
      row.sectors += 1;
      for (const asteroid of sector.asteroids) {
        if (asteroid.kind === 'freighter') {
          row.freighters += 1;
          row[freighterClass(asteroid.veins)] += 1;
        } else if (asteroid.kind === 'ruin') {
          row.ruins += 1;
          row.nearestRuin = Math.min(row.nearestRuin, ring);
        } else if (asteroid.kind === 'megastructure') {
          row.megastructures += 1;
          row.nearestMegastructure = Math.min(row.nearestMegastructure, ring);
        }
      }
    }
  }
  return row;
}

if (values.supply) {
  const seeds = values.seeds?.split(',') ?? [worldSeed()];
  console.log('Starting world: reserve per sector and fair share per slot within reach');
  console.table(
    seeds.map((seed) => {
      const supply = measureSupply(seed);
      return { ...supply, rareShare: `${(supply.rareShare * 100).toFixed(1)} %` };
    })
  );
} else if (values.seeds) {
  const radius = Number(values.radius ?? 8);
  console.log(`Wrecks per seed in ${(radius * 2 + 1) ** 2} sectors; nearest = sector ring`);
  console.table(values.seeds.split(',').map((seed) => wreckReport(seed, radius)));
} else {
  const radius = Number(values.radius ?? WORLD_CONFIG.INITIAL_SECTOR_RADIUS);
  const rows = [];
  for (let sectorY = -radius; sectorY <= radius; sectorY += 1) {
    for (let sectorX = -radius; sectorX <= radius; sectorX += 1) {
      const sector = generateSector(sectorX, sectorY, worldSeed());
      const reserve = reserveByResource(sector);
      const origins = sector.spawnSlots;
      const nearest = (resourceKey: string) =>
        Math.round(
          Math.min(
            ...sector.asteroids
              .filter(
                (asteroid) =>
                  asteroid.kind === 'asteroid' &&
                  asteroid.veins.some((vein) => vein.resourceKey === resourceKey)
              )
              .flatMap((asteroid) => origins.map((origin) => calcDistance(origin, asteroid)))
          )
        );
      rows.push({
        sector: `${sectorX},${sectorY}`,
        fields: sector.fieldCount,
        slots: origins.length,
        asteroids: sector.asteroids.filter((asteroid) => asteroid.kind === 'asteroid').length,
        wrecks: sector.asteroids.filter((asteroid) => asteroid.kind !== 'asteroid').length,
        total: Object.values(reserve).reduce((sum, amount) => sum + amount, 0),
        carbon: reserve['carbon'] ?? 0,
        titanium: reserve['titanium'] ?? 0,
        hydrogenium: reserve['hydrogenium'] ?? 0,
        kyber: reserve['kyber_crystal'] ?? 0,
        astatine: reserve['astatine'] ?? 0,
        nearestC: nearest('carbon'),
        nearestT: nearest('titanium'),
        nearestH: nearest('hydrogenium'),
      });
    }
  }
  console.table(rows);
}
