import { Container, Graphics, Sprite } from 'pixi.js';
import type { StationVisualProfile, StationVisualTier } from '@orions-frontier/shared';
import { glowTexture } from './glow.js';

type OwnerType = 'player' | 'bot';

export interface StationVisualModel {
  id: string;
  x: number;
  y: number;
  ownerType: OwnerType;
  isOwn: boolean;
  visualProfile: StationVisualProfile;
}

export interface StationVisual {
  container: Container;
  radius: number;
  animate: (timeMs: number, zoom: number) => void;
}

interface FlightVisual {
  graphic: Graphics;
  orbitRadius: number;
  yScale: number;
  speed: number;
  offset: number;
  pathPhase: number;
  xFrequency: number;
  yFrequency: number;
}

interface GuardianVisual {
  turret: Container;
  baseAngle: number;
  phase: number;
}

const CORE_RADIUS = [22, 34, 48, 64] as const;

const STATION_COLORS = {
  darkest: 0x070b12,
  shadow: 0x0d141e,
  hull: 0x18222e,
  hullLight: 0x293746,
  panel: 0x344454,
  edge: 0x778899,
  detail: 0xa7b2bd,
} as const;

const OWNER_COLORS = {
  own: 0x44c7df,
  bot: 0x7f93ad,
  neutral: 0xb4c0cf,
} as const;

const ACCENT_COLORS = {
  active: 0x55c9db,
  warning: 0xd69a52,
  scanner: 0x68c3ad,
  military: 0xc67a62,
} as const;

const LINE_WIDTH = {
  silhouette: 2.5,
  structure: 1.4,
  detail: 0.75,
} as const;

const LINE_ALPHA = {
  silhouette: 0.7,
  structure: 0.42,
  detail: 0.2,
} as const;

/**
 * Legend of the shapes for all drawing functions below:
 *
 * - The center of the station is at (0, 0); +x points right, +y points down.
 * - `circle` creates discs, rings, lights or nodes; only `fill` or `stroke` makes the circle
 *   described before visible.
 * - `arc` draws only part of a circle and is used for armor segments, radio waves and glossy
 *   edges.
 * - `rect`/`roundRect` create technical bodies such as bays, pads, containers and pods.
 * - `moveTo` + `lineTo` creates struts, masts, pipes, spokes or fine details.
 * - Several shapes in the same `Graphics` object form one assembly. Assemblies added to the
 *   `Container` later lie visually in front of those added earlier.
 * - Dark, slightly offset shapes are drop shadows; bright lines at the top or left simulate
 *   incoming light. Owner and accent colors mark ownership and activity.
 */

const ownerColor = (model: StationVisualModel) =>
  model.isOwn
    ? OWNER_COLORS.own
    : model.ownerType === 'bot'
      ? OWNER_COLORS.bot
      : OWNER_COLORS.neutral;

const hashNumber = (value: string): number => {
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return hash;
};

export const stationVisualRadius = (profile: StationVisualProfile): number => {
  const core = CORE_RADIUS[profile.scaleTier];
  const moduleReach = Math.max(
    24,
    profile.modules.hangar * 18 + 20,
    profile.modules.scanner * 18 + 24,
    profile.modules.shipyard * 17 + 22,
    profile.modules.laboratory * 13 + 14,
    profile.modules.warehouse * 12 + 16,
    profile.defense.armor_plating * 9 + 18,
    profile.defense.guardian_cannon * 19 + 24,
    profile.defense.defense_drones > 0 ? profile.defense.defense_drones * 14 + 60 : 0,
    // Mines orbit at core + 78 + tier·18, wobble ±5 and a 4.8 halo: see addMinefield.
    profile.defense.minefield > 0 ? profile.defense.minefield * 18 + 88 : 0
  );
  return core + moduleReach;
};

/**
 * Assembles the complete station layer by layer: shadow and outer rings form the background,
 * attached modules lie behind the round core, its superstructures in front of it. Scanner waves,
 * mines and drones are drawn last because they surround the station. The `variation` value derived
 * from the station ID varies sides, angles and details deterministically without changing the
 * upgrade tiers shown.
 */
export function createStationVisual(model: StationVisualModel): StationVisual {
  const profile = model.visualProfile;
  const owner = ownerColor(model);
  const coreRadius = CORE_RADIUS[profile.scaleTier];
  const radius = stationVisualRadius(profile);
  const variation = hashNumber(model.id);
  const warehouseSide: -1 | 1 = variation % 2 === 0 ? -1 : 1;
  const serviceAntennaSide: -1 | 1 = warehouseSide === -1 ? 1 : -1;
  const container = new Container();
  container.position.set(model.x, model.y);

  if (model.isOwn) addOwnGlow(container, radius);
  addOuterShadow(container, coreRadius);
  addStructureRing(container, coreRadius, owner);
  addArmorPlating(container, profile.defense.armor_plating, coreRadius, owner, variation);
  addRingLights(container, coreRadius, owner, variation);
  addConnectors(container, profile, coreRadius, warehouseSide, variation);

  // known-limit: the Dock has no module yet; draw profile.modules.dock once it has a design.
  addHangars(container, profile.modules.hangar, coreRadius, variation % 4);
  addScannerBase(container, profile.modules.scanner, coreRadius);
  const shipyardSignals = addShipyard(container, profile.modules.shipyard, coreRadius);
  addWarehouse(container, profile.modules.warehouse, coreRadius, warehouseSide);
  if (variation % 3 !== 0) addServiceAntenna(container, coreRadius, serviceAntennaSide, variation);

  addCore(container, coreRadius, owner, model.isOwn, profile.modules.core);
  const guardian = addGuardianCannon(
    container,
    profile.defense.guardian_cannon,
    coreRadius,
    owner,
    variation
  );
  addHullPanelVariation(container, coreRadius, variation);
  if (variation % 4 === 1) addMaintenancePods(container, coreRadius, serviceAntennaSide, variation);
  if (variation % 5 === 2) addAuxSensorDish(container, coreRadius, warehouseSide, variation);
  const laboratorySignals = addLaboratory(container, profile.modules.laboratory, coreRadius);

  const scannerSignals = addScannerSignals(container, profile.modules.scanner, coreRadius);
  addMinefield(container, profile.defense.minefield, coreRadius, variation);
  const defenseDrones = addDefenseDrones(
    container,
    profile.defense.defense_drones,
    coreRadius,
    owner,
    variation
  );

  return {
    container,
    radius,
    animate(timeMs) {
      // Moves only signs of activity: the turret swivels, status lights pulse, scanner arcs grow and
      // fade, drones follow irregular elliptical paths.
      if (guardian) {
        guardian.turret.rotation =
          guardian.baseAngle + Math.sin(timeMs / 4200 + guardian.phase) * 0.16;
      }
      for (const [i, signal] of laboratorySignals.entries()) {
        const phase = (timeMs + variation * 37 + i * 1050) % 3600;
        const pulse = phase < 320 ? Math.sin((phase / 320) * Math.PI) : 0;
        signal.alpha = 0.3 + pulse * 0.7;
      }
      for (const [i, signal] of shipyardSignals.entries()) {
        const phase = (timeMs + variation * 23 + i * 700) % 1400;
        const pulse = phase < 220 ? Math.sin((phase / 220) * Math.PI) : 0;
        signal.alpha = 0.18 + pulse * 0.82;
      }
      for (const [i, signal] of scannerSignals.entries()) {
        const phase = (timeMs / 1900 + i / scannerSignals.length) % 1;
        signal.scale.set(0.45 + phase * 1.9);
        signal.alpha = (1 - phase) * 0.5;
      }
      for (const drone of defenseDrones) {
        const angle = drone.offset + timeMs * drone.speed;
        const xWave = angle * drone.xFrequency + drone.pathPhase;
        const yWave = angle * drone.yFrequency - drone.pathPhase;
        const x = Math.cos(angle) * drone.orbitRadius + Math.sin(xWave) * drone.orbitRadius * 0.22;
        const y =
          Math.sin(angle) * drone.orbitRadius * drone.yScale +
          Math.cos(yWave) * drone.orbitRadius * 0.14;
        const direction = Math.sign(drone.speed);
        const dx =
          (-Math.sin(angle) * drone.orbitRadius +
            Math.cos(xWave) * drone.xFrequency * drone.orbitRadius * 0.22) *
          direction;
        const dy =
          (Math.cos(angle) * drone.orbitRadius * drone.yScale -
            Math.sin(yWave) * drone.yFrequency * drone.orbitRadius * 0.14) *
          direction;
        drone.graphic.position.set(x, y);
        drone.graphic.rotation = Math.atan2(dy, dx) + Math.PI / 2;
      }
    },
  };
}

/** Own stations are the brightest calm spot on the map, so the eye finds home first. */
function addOwnGlow(container: Container, radius: number): void {
  const glow = new Sprite(glowTexture());
  glow.anchor.set(0.5);
  glow.width = glow.height = radius * 6;
  glow.tint = 0x35d8ff;
  glow.alpha = 0.22;
  container.addChild(glow);
}

/** Creates an offset black disc as a soft shadow of the whole station. */
function addOuterShadow(container: Container, coreRadius: number): void {
  const g = new Graphics();
  g.circle(3, 5, coreRadius + 13);
  g.fill({ color: 0x000000, alpha: 0.42 });
  container.addChild(g);
}

/**
 * Creates two concentric outer rings: a wide, bright structural ring directly around the core
 * and a fine, semi-transparent owner marking a little further out.
 */
function addStructureRing(container: Container, coreRadius: number, owner: number): void {
  const g = new Graphics();
  g.circle(0, 0, coreRadius + 5);
  g.stroke({ color: STATION_COLORS.hullLight, alpha: 0.9, width: 5 });
  g.circle(0, 0, coreRadius + 8);
  g.stroke({ color: owner, alpha: 0.22, width: 1 });
  container.addChild(g);
}

/**
 * Creates 1, 3 or 6 thick armor arcs outside the core, depending on the tier. Shorter, thin arcs
 * above them look like material edges; every third segment carries the owner color. The ID variation
 * rotates the whole segment pattern so that equally upgraded stations do not look identical.
 */
function addArmorPlating(
  container: Container,
  tier: StationVisualTier,
  coreRadius: number,
  owner: number,
  variation: number
): void {
  if (tier === 0) return;

  const g = new Graphics();
  const plateCount = tier === 1 ? 1 : tier === 2 ? 3 : 6;
  const radius = coreRadius + 12;
  const arcSize = Math.PI / (plateCount + 3);
  const offset = (variation % 9) * 0.19;

  for (let i = 0; i < plateCount; i++) {
    const angle = offset + (Math.PI * 2 * i) / plateCount;
    g.arc(0, 0, radius, angle - arcSize, angle + arcSize);
    g.stroke({
      color: i % 3 === 0 ? owner : STATION_COLORS.edge,
      alpha: i % 3 === 0 ? 0.5 : 0.62,
      width: 3.2 + tier * 0.45,
    });
    g.arc(0, 0, radius + 3.5, angle - arcSize * 0.72, angle + arcSize * 0.72);
    g.stroke({ color: STATION_COLORS.detail, alpha: 0.18, width: 0.8 });
  }

  container.addChild(g);
}

/**
 * Spreads two to four small points of light over the outer ring. The first is larger and can appear
 * as a yellow warning light, all others are subtle position lights in the owner color.
 */
function addRingLights(
  container: Container,
  coreRadius: number,
  owner: number,
  variation: number
): void {
  const g = new Graphics();
  const lightCount = 2 + (variation % 3);
  const radius = coreRadius + 8;
  const offset = (variation % 12) * 0.37;

  for (let i = 0; i < lightCount; i++) {
    const angle = offset + (Math.PI * 2 * i) / lightCount;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    g.circle(x, y, i === 0 ? 2 : 1.5);
    g.fill({
      color: i === 0 && variation % 2 === 0 ? ACCENT_COLORS.warning : owner,
      alpha: i === 0 ? 0.42 : 0.26,
    });
  }

  container.addChild(g);
}

/**
 * Places one to three small rounded rectangles on the core hull. These maintenance plates of
 * varying brightness only break up the large round surface visually and are not a module of their own.
 */
function addHullPanelVariation(container: Container, coreRadius: number, variation: number): void {
  const g = new Graphics();
  const panelCount = 1 + (variation % 3);
  const radius = coreRadius * 0.86;
  const baseAngle = (variation % 8) * 0.41;

  for (let i = 0; i < panelCount; i++) {
    const angle = baseAngle + i * 1.35;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    g.roundRect(x - 4, y - 1.5, 8, 3, 1);
    g.fill({
      color: (variation + i) % 2 === 0 ? STATION_COLORS.hullLight : STATION_COLORS.panel,
      alpha: 0.55,
    });
  }

  container.addChild(g);
}

/**
 * Draws the supporting connections from the core to all existing outer modules: horizontally to the
 * hangars, up to the scanner, down to the shipyard and diagonally to the warehouse. Every connection
 * consists of a wide dark beam with a thin bright center line.
 */
function addConnectors(
  container: Container,
  profile: StationVisualProfile,
  coreRadius: number,
  warehouseSide: -1 | 1,
  variation: number
): void {
  const g = new Graphics();
  if (profile.modules.hangar > 0) {
    const sides: readonly (-1 | 1)[] =
      profile.modules.hangar === 1 ? [variation % 2 === 0 ? -1 : 1] : [-1, 1];
    for (const side of sides) {
      addConnector(g, side * coreRadius * 0.7, 0, side * (coreRadius + 18), 0);
    }
  }
  if (profile.modules.scanner > 0) addConnector(g, 0, -coreRadius * 0.7, 0, -coreRadius - 22);
  if (profile.modules.shipyard > 0) {
    const extension = profile.modules.shipyard >= 2 ? 8 : 0;
    addConnector(g, 0, coreRadius * 0.7, 0, coreRadius + 24 + extension);
  }
  if (profile.modules.warehouse > 0) {
    addConnector(
      g,
      warehouseSide * coreRadius * 0.48,
      -coreRadius * 0.58,
      warehouseSide * (coreRadius * 0.78 + 8),
      -coreRadius * 0.78 - 4
    );
  }
  container.addChild(g);
}

function addConnector(g: Graphics, x1: number, y1: number, x2: number, y2: number): void {
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke({ color: STATION_COLORS.panel, alpha: 0.9, width: 5 });
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke({ color: STATION_COLORS.edge, alpha: 0.3, width: 1 });
}

/**
 * Creates the central round station body from the outside in:
 *
 * - large hull disc with an outline and, from core tier 2, armor arcs on the outside,
 * - dark inner ring with an owner outline,
 * - glowing reactor disc in the middle and six radial spokes,
 * - from tier 2 a reactor ring and three or six glowing energy nodes,
 * - at tier 3 six strong cage segments around the reactor.
 *
 * A dark lower arc and a bright upper arc give depth to the flat circle graphic.
 */
function addCore(
  container: Container,
  coreRadius: number,
  color: number,
  isOwn: boolean,
  tier: StationVisualTier
): void {
  const g = new Graphics();
  g.circle(0, 0, coreRadius);
  g.fill({ color: STATION_COLORS.hull, alpha: 1 });
  g.stroke({ color: STATION_COLORS.edge, alpha: LINE_ALPHA.silhouette, width: 1.5 });

  if (tier >= 2) {
    const plateCount = tier === 2 ? 3 : 6;
    const plateRadius = coreRadius + 2;
    const plateArc = Math.PI / (plateCount + 4);
    for (let i = 0; i < plateCount; i++) {
      const angle = (Math.PI * 2 * i) / plateCount;
      g.arc(0, 0, plateRadius, angle - plateArc, angle + plateArc);
      g.stroke({ color: tier === 3 ? color : STATION_COLORS.hullLight, alpha: 0.8, width: 4 });
      g.arc(0, 0, plateRadius + 3, angle - plateArc * 0.7, angle + plateArc * 0.7);
      g.stroke({ color: STATION_COLORS.detail, alpha: 0.3, width: 0.8 });
    }
  }

  g.circle(0, 0, coreRadius * 0.78);
  g.fill({ color: STATION_COLORS.shadow, alpha: 1 });
  g.stroke({ color, alpha: 0.32, width: 1 });

  const reactorRadius = Math.max(8, coreRadius * 0.3);
  g.circle(0, 0, reactorRadius + 3);
  g.fill({ color: 0x071018, alpha: 1 });
  g.circle(0, 0, reactorRadius);
  g.fill({ color, alpha: isOwn ? 0.42 : 0.3 });

  const spokeStart = coreRadius * 0.38;
  const spokeEnd = coreRadius * 0.68;
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI * 2 * i) / 6;
    g.moveTo(Math.cos(angle) * spokeStart, Math.sin(angle) * spokeStart);
    g.lineTo(Math.cos(angle) * spokeEnd, Math.sin(angle) * spokeEnd);
  }
  g.stroke({ color: STATION_COLORS.edge, alpha: 0.3, width: 1 });

  if (tier >= 2) {
    g.circle(0, 0, reactorRadius + 5.5);
    g.stroke({ color, alpha: 0.44, width: 1.2 });

    const nodeCount = tier === 2 ? 3 : 6;
    const nodeRadius = coreRadius * 0.67;
    for (let i = 0; i < nodeCount; i++) {
      const angle = (Math.PI * 2 * i) / nodeCount;
      const x = Math.cos(angle) * nodeRadius;
      const y = Math.sin(angle) * nodeRadius;
      g.circle(x, y, tier === 3 ? 2.6 : 2.1);
      g.fill({ color, alpha: tier === 3 ? 0.78 : 0.58 });
      g.circle(x, y, tier === 3 ? 4.8 : 3.8);
    }
  }

  if (tier >= 3) {
    const cageRadius = coreRadius * 0.73;
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI * 2 * i) / 6;
      g.arc(0, 0, cageRadius, angle - 0.22, angle + 0.22);
      g.stroke({ color: color, alpha: 0.72, width: 3.5 });
    }
    g.circle(0, 0, reactorRadius + 8.5);
  }

  g.arc(0, 0, coreRadius * 0.9, Math.PI * 0.15, Math.PI * 0.9);
  g.stroke({ color: 0x000000, alpha: 0.35, width: 4 });
  addArcHighlight(g, 0, 0, coreRadius * 0.88);
  container.addChild(g);
}

/**
 * Creates one or two elongated hangar blocks at the side of the core. Every block is a rounded
 * rectangle with an offset shadow and contains one dark rectangular flight bay per tier. A narrow
 * yellow strip at the outer edge shows the activity state of each bay.
 */
function addHangars(
  container: Container,
  tier: StationVisualTier,
  coreRadius: number,
  variation: number
): void {
  if (tier === 0) return;

  const g = new Graphics();
  const bayCount = tier;
  const armLength = 18 + tier * 8;
  const bayHeight = 9 + tier * 2;
  const spacing = bayHeight + 4;
  const totalHeight = (bayCount - 1) * spacing + bayHeight + 10;
  const top = -totalHeight / 2;
  const sides: readonly (-1 | 1)[] = tier === 1 ? [variation % 2 === 0 ? -1 : 1] : [-1, 1];

  for (const side of sides) {
    const x = side > 0 ? coreRadius + 3 : -coreRadius - armLength - 3;

    g.roundRect(x + 2, top + 3, armLength, totalHeight, 3);
    g.fill({ color: STATION_COLORS.darkest, alpha: 0.8 });

    g.roundRect(x, top, armLength, totalHeight, 3);
    g.fill({ color: STATION_COLORS.hull, alpha: 1 });
    g.stroke({ color: STATION_COLORS.edge, alpha: 0.45, width: LINE_WIDTH.detail });
    addTopHighlight(g, x + 4, top + 3, armLength - 8);

    for (let i = 0; i < bayCount; i++) {
      const y = top + 5 + i * spacing;
      const active = tier === 1 || i !== variation % bayCount || side > 0;
      g.roundRect(x + 4, y, armLength - 8, bayHeight, 1.5);
      g.fill({ color: active ? 0x07090d : STATION_COLORS.shadow, alpha: 1 });

      const lightX = side > 0 ? x + 5 : x + armLength - 7;
      g.rect(lightX, y + 2, 2, bayHeight - 4);
      g.fill({ color: ACCENT_COLORS.warning, alpha: active ? 0.72 : 0.18 });
    }
  }

  container.addChild(g);
}

/**
 * Creates the scanner above the core: a narrow, rounded mast, a round sensor head and a horizontal
 * antenna strut. Mast length, head size and strut width grow with the tier.
 */
function addScannerBase(container: Container, tier: StationVisualTier, coreRadius: number): void {
  if (tier === 0) return;

  const g = new Graphics();
  const mastTop = -coreRadius - 16 - tier * 10;
  g.roundRect(-4, mastTop, 8, coreRadius + mastTop * -1, 3);
  g.fill({ color: STATION_COLORS.hull, alpha: 1 });
  g.stroke({ color: STATION_COLORS.edge, alpha: 0.55, width: LINE_WIDTH.structure });

  g.circle(0, mastTop - 5, 5 + tier);
  g.fill({ color: STATION_COLORS.hullLight, alpha: 1 });
  g.stroke({ color: ACCENT_COLORS.scanner, alpha: 0.75, width: 1 });

  g.moveTo(-12 - tier * 3, mastTop - 5);
  g.lineTo(12 + tier * 3, mastTop - 5);
  g.stroke({ color: STATION_COLORS.detail, alpha: 0.4, width: 1 });
  container.addChild(g);
}

/**
 * Creates several open arcs at the scanner head as radio waves. The animation scales every arc away
 * from the head and fades it out; staggered in time, this results in a continuous signal.
 */
function addScannerSignals(
  container: Container,
  tier: StationVisualTier,
  coreRadius: number
): Graphics[] {
  if (tier === 0) return [];

  const signals: Graphics[] = [];
  const mastTipY = -coreRadius - 21 - tier * 10;
  for (let i = 0; i < tier + 1; i++) {
    const signal = new Graphics();
    signal.arc(0, 0, 7 + tier * 2, Math.PI * 1.16, Math.PI * 1.84);
    signal.stroke({ color: ACCENT_COLORS.scanner, alpha: 1, width: 0.9 });
    signal.position.set(0, mastTipY);
    container.addChild(signal);
    signals.push(signal);
  }
  return signals;
}

/**
 * Creates a round laboratory dome of shadow, casing and inner circles in the upper right area of the
 * core. Every tier adds a small turquoise measuring node inside, whose brightness pulses briefly in
 * the animation.
 */
function addLaboratory(
  container: Container,
  tier: StationVisualTier,
  coreRadius: number
): Graphics[] {
  if (tier === 0) return [];

  const g = new Graphics();
  const x = coreRadius * 0.56;
  const y = -coreRadius * 0.6;
  const r = 5 + tier * 3;
  g.circle(x + 2, y + 3, r + 3);
  g.fill({ color: 0x000000, alpha: 0.32 });
  g.circle(x, y, r + 3);
  g.fill({ color: STATION_COLORS.darkest, alpha: 1 });
  g.circle(x, y, r);
  g.fill({ color: 0x172b36, alpha: 1 });
  g.stroke({ color: STATION_COLORS.edge, alpha: 0.55, width: 1 });
  const nodes = [
    [-0.25, -0.2],
    [0.28, 0.12],
    [-0.12, 0.3],
  ] as const;
  container.addChild(g);

  const signals: Graphics[] = [];
  for (const [nodeX, nodeY] of nodes.slice(0, tier)) {
    const signal = new Graphics();
    signal.circle(x + r * nodeX, y + r * nodeY, Math.max(1.5, r * 0.13));
    signal.fill({ color: ACCENT_COLORS.active, alpha: 1 });
    container.addChild(signal);
    signals.push(signal);
  }
  return signals;
}

/**
 * Creates one or two rectangular shipyard pads below the core. Frame, inner outline, center line and
 * light strip read as a technical construction platform; at tier 3 two pulsing round yellow lights
 * mark the outer corners.
 */
function addShipyard(
  container: Container,
  tier: StationVisualTier,
  coreRadius: number
): Graphics[] {
  if (tier === 0) return [];

  const g = new Graphics();
  const padCount = tier >= 2 ? 2 : 1;
  const padWidth = 32 + tier * 8;
  const padHeight = 20 + tier * 5;
  const gap = 7;
  const totalWidth = padCount * padWidth + (padCount - 1) * gap;
  const y = coreRadius + 16 + (tier >= 2 ? 6 : 0);

  for (let i = 0; i < padCount; i++) {
    const x = -totalWidth / 2 + i * (padWidth + gap);
    g.roundRect(x + 2, y + 3, padWidth, padHeight, 4);
    g.fill({ color: STATION_COLORS.darkest, alpha: 0.78 });

    g.roundRect(x, y, padWidth, padHeight, 4);
    g.fill({ color: STATION_COLORS.hull, alpha: 1 });
    g.stroke({ color: STATION_COLORS.edge, alpha: 0.52, width: LINE_WIDTH.detail });
    addTopHighlight(g, x + 4, y + 3, padWidth - 8);

    g.roundRect(x + 5, y + 5, padWidth - 10, padHeight - 10, 2);
    g.stroke({ color: STATION_COLORS.detail, alpha: 0.28, width: 0.7 });
    g.moveTo(x + padWidth / 2, y + 7);
    g.lineTo(x + padWidth / 2, y + padHeight - 7);
    g.stroke({ color: STATION_COLORS.detail, alpha: 0.22, width: 0.7 });

    g.rect(x + 7, y + padHeight - 5, padWidth - 14, 2);
    g.fill({ color: ACCENT_COLORS.active, alpha: i === 0 ? 0.36 : 0.22 });
  }
  container.addChild(g);

  if (tier < 3) return [];
  const signals: Graphics[] = [];
  for (const x of [-totalWidth / 2 + 5, totalWidth / 2 - 5]) {
    const signal = new Graphics();
    signal.circle(x, y + 5, 2.2);
    signal.fill({ color: ACCENT_COLORS.warning, alpha: 1 });
    signal.circle(x, y + 5, 4.5);
    signal.stroke({ color: ACCENT_COLORS.warning, alpha: 0.28, width: 0.7 });
    container.addChild(signal);
    signals.push(signal);
  }
  return signals;
}

/**
 * Creates a swiveling defense turret diagonally above the core: a thick support strut, a round turret
 * head and one or two long barrels depending on the tier. Wide dark lines are the barrels, narrower
 * orange lines above them are their heated or active inner surfaces.
 */
function addGuardianCannon(
  container: Container,
  tier: StationVisualTier,
  coreRadius: number,
  owner: number,
  variation: number
): GuardianVisual | null {
  if (tier === 0) return null;

  const side: -1 | 1 = variation % 2 === 0 ? -1 : 1;
  const angle = side < 0 ? Math.PI * 0.76 : Math.PI * 0.24;
  const baseX = Math.cos(angle) * coreRadius * 0.92;
  const baseY = Math.sin(angle) * coreRadius * 0.92;
  const length = 14 + tier * 6;
  const barrelCount = tier >= 3 ? 2 : 1;

  const support = new Graphics();
  support.moveTo(Math.cos(angle) * coreRadius * 0.58, Math.sin(angle) * coreRadius * 0.58);
  support.lineTo(baseX, baseY);
  support.stroke({ color: STATION_COLORS.panel, alpha: 0.85, width: 5 });
  container.addChild(support);

  const turret = new Container();
  turret.position.set(baseX, baseY);
  turret.rotation = angle;
  const g = new Graphics();
  g.circle(2, 3, 8 + tier * 2);
  g.fill({ color: 0x000000, alpha: 0.3 });
  g.circle(0, 0, 8 + tier * 2);
  g.fill({ color: STATION_COLORS.hullLight, alpha: 1 });
  g.stroke({ color: owner, alpha: 0.42, width: 1 });

  for (let i = 0; i < barrelCount; i++) {
    const spread = barrelCount === 1 ? 0 : i === 0 ? -2.2 : 2.2;
    g.moveTo(0, spread);
    g.lineTo(length, spread);
    g.stroke({ color: STATION_COLORS.darkest, alpha: 0.95, width: tier >= 2 ? 5.5 : 5 });
    g.moveTo(0, spread);
    g.lineTo(length, spread);
    g.stroke({ color: ACCENT_COLORS.military, alpha: 0.82, width: tier >= 2 ? 3 : 2.6 });
    g.circle(length, spread, 1.7);
    g.fill({ color: ACCENT_COLORS.military, alpha: 0.58 });
  }

  g.circle(-3, 0, 3 + tier);
  g.fill({ color: ACCENT_COLORS.military, alpha: 0.36 });
  turret.addChild(g);
  container.addChild(turret);
  return { turret, baseAngle: angle, phase: (variation % 17) * 0.29 };
}

/**
 * Stacks two rows of square cargo containers on a dark base diagonally above the core. The warehouse
 * grows by one column with every tier; alternating shades of gray separate the individual boxes, a
 * narrow yellow bar serves as a status light.
 */
function addWarehouse(
  container: Container,
  tier: StationVisualTier,
  coreRadius: number,
  side: -1 | 1
): void {
  if (tier === 0) return;

  const g = new Graphics();
  const block = 8 + tier * 2;
  const columns = tier + 1;
  const width = columns * block + (columns - 1) * 2;
  const height = block * 2 + 2;
  const anchorX = side * (coreRadius * 0.78 + 8);
  const startX = anchorX - (side > 0 ? 0 : width);
  const startY = -coreRadius * 0.78 - height - 4;

  g.roundRect(startX - 1, startY, width + 6, height + 7, 2);
  g.fill({ color: STATION_COLORS.darkest, alpha: 0.55 });
  g.roundRect(startX - 3, startY - 3, width + 6, height + 6, 2);
  g.fill({ color: STATION_COLORS.shadow, alpha: 0.95 });

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < columns; col++) {
      const color = (row + col) % 3 === 0 ? STATION_COLORS.panel : STATION_COLORS.hullLight;
      g.roundRect(startX + col * (block + 2), startY + row * (block + 2), block, block, 1.5);
      g.fill({ color, alpha: 0.9 });
      g.stroke({ color: STATION_COLORS.edge, alpha: LINE_ALPHA.detail, width: 0.6 });
    }
  }

  g.rect(startX + width - 4, startY + 2, 2, block - 2);
  g.fill({ color: ACCENT_COLORS.warning, alpha: 0.42 });
  container.addChild(g);
}

/**
 * Creates a thin diagonal antenna rod with a small turquoise end point as a random surface detail. The
 * antenna lies on the side opposite the warehouse.
 */
function addServiceAntenna(
  container: Container,
  coreRadius: number,
  side: -1 | 1,
  variation: number
): void {
  const g = new Graphics();
  const startAngle = side < 0 ? Math.PI * 1.22 : Math.PI * 1.78;
  const length = coreRadius + 14 + (variation % 3) * 3;
  const x1 = Math.cos(startAngle) * coreRadius * 0.9;
  const y1 = Math.sin(startAngle) * coreRadius * 0.9;
  const x2 = Math.cos(startAngle) * length;
  const y2 = Math.sin(startAngle) * length;
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke({ color: STATION_COLORS.detail, alpha: 0.42, width: 1 });
  g.circle(x2, y2, 2);
  g.fill({ color: ACCENT_COLORS.active, alpha: 0.42 });
  container.addChild(g);
}

/**
 * Creates two small offset, rounded maintenance capsules as a random surface detail. Every capsule has
 * an outline and a faint yellow control light.
 */
function addMaintenancePods(
  container: Container,
  coreRadius: number,
  side: -1 | 1,
  variation: number
): void {
  const g = new Graphics();
  const x = side * coreRadius * 0.74;
  const y = coreRadius * (0.48 + (variation % 2) * 0.12);

  for (let i = 0; i < 2; i++) {
    const podX = x + side * i * 7;
    const podY = y + i * 4;
    g.roundRect(podX - 3, podY - 4, 6, 8, 2);
    g.fill({ color: STATION_COLORS.shadow, alpha: 0.95 });
    g.stroke({ color: STATION_COLORS.edge, alpha: 0.35, width: 0.7 });
    g.circle(podX, podY - 1, 1);
    g.fill({ color: ACCENT_COLORS.warning, alpha: 0.32 });
  }

  container.addChild(g);
}

/**
 * Creates a short bracket with an open, curved sensor dish and a point in its focus as a random surface
 * detail. The dish sits below the core.
 */
function addAuxSensorDish(
  container: Container,
  coreRadius: number,
  side: -1 | 1,
  variation: number
): void {
  const g = new Graphics();
  const angle = side < 0 ? Math.PI * 1.42 : Math.PI * 1.58;
  const radius = coreRadius + 9 + (variation % 2) * 4;
  const x = Math.cos(angle) * radius;
  const y = Math.sin(angle) * radius;

  g.moveTo(Math.cos(angle) * coreRadius * 0.82, Math.sin(angle) * coreRadius * 0.82);
  g.lineTo(x, y);
  g.stroke({ color: STATION_COLORS.detail, alpha: 0.28, width: 0.8 });
  g.arc(x, y, 4, angle - 0.9, angle + 0.9);
  g.stroke({ color: ACCENT_COLORS.scanner, alpha: 0.48, width: 1 });
  g.circle(x, y, 1.3);
  g.fill({ color: STATION_COLORS.detail, alpha: 0.55 });
  container.addChild(g);
}

/**
 * Spreads 6, 9 or 12 small round mines, depending on the tier, over a flattened ring far outside the
 * station. Slightly different radii avoid a perfect circle; some mines also get a very faint outer
 * warning ring.
 */
function addMinefield(
  container: Container,
  tier: StationVisualTier,
  coreRadius: number,
  variation: number
): void {
  if (tier === 0) return;

  const g = new Graphics();
  const mineCount = 3 + tier * 3;
  const orbit = coreRadius + 78 + tier * 18;

  for (let i = 0; i < mineCount; i++) {
    const angle = (Math.PI * 2 * (i + (variation % 7) / 7)) / mineCount;
    const wobble = ((variation + i * 13) % 11) - 5;
    const x = Math.cos(angle) * (orbit + wobble);
    const y = Math.sin(angle) * (orbit + wobble) * 0.82;
    g.circle(x, y, 2.1);
    g.fill({ color: STATION_COLORS.darkest, alpha: 0.92 });
    g.stroke({ color: ACCENT_COLORS.warning, alpha: 0.38, width: 0.8 });
    if ((variation + i) % 3 === 0) {
      g.circle(x, y, 4.8);
      g.stroke({ color: ACCENT_COLORS.warning, alpha: 0.08, width: 0.6 });
    }
  }

  container.addChild(g);
}

/**
 * Creates two defense drones per tier on flight paths of different sizes. The shared container keeps
 * them above the station; shape and individual path parameters are created in `addDefenseDrone`, the
 * movement itself is done by `animate`.
 */
function addDefenseDrones(
  container: Container,
  tier: StationVisualTier,
  coreRadius: number,
  owner: number,
  seed: number
): FlightVisual[] {
  if (tier === 0) return [];

  const droneContainer = new Container();
  const drones: FlightVisual[] = [];
  const count = tier * 2;
  for (let i = 0; i < count; i++) {
    const drone = addDefenseDrone(
      droneContainer,
      coreRadius + 48 + tier * 8 + (i % 3) * 14,
      i,
      count,
      owner,
      seed + 43
    );
    drones.push(drone);
  }
  container.addChild(droneContainer);
  return drones;
}

/**
 * Creates a small diamond-shaped drone silhouette from four line segments. Speed, flight direction,
 * flattening of the ellipse and wave frequencies vary deterministically, so in the animation the
 * drones fly loops that look organic but are reproducible.
 */
function addDefenseDrone(
  container: Container,
  orbitRadius: number,
  index: number,
  total: number,
  color: number,
  seed: number
): FlightVisual {
  const offset = (Math.PI * 2 * (index + (seed % 10) / 10)) / total;
  const direction = (seed + index) % 3 === 0 ? -1 : 1;
  const speed = direction * 0.0003 * (1 + ((seed + index) % 5) * 0.08);
  const graphic = new Graphics();
  graphic.moveTo(0, -3.2);
  graphic.lineTo(2.6, 2.4);
  graphic.lineTo(0, 1);
  graphic.lineTo(-2.6, 2.4);
  graphic.lineTo(0, -3.2);
  graphic.fill({ color, alpha: 0.82 });
  container.addChild(graphic);
  return {
    graphic,
    orbitRadius,
    yScale: 0.58 + ((seed + index) % 4) * 0.08,
    speed,
    offset,
    pathPhase: ((seed + index * 7) % 13) * 0.37,
    xFrequency: 2 + ((seed + index) % 2),
    yFrequency: 3 + ((seed + index) % 3),
  };
}

/** Draws a fine white line at the top edge of rectangular modules as a light reflection. */
function addTopHighlight(g: Graphics, x: number, y: number, width: number): void {
  g.moveTo(x, y);
  g.lineTo(x + width, y);
  g.stroke({ color: 0xffffff, alpha: 0.12, width: 1 });
}

/** Draws a short white arc at the top left of round modules as a light reflection. */
function addArcHighlight(g: Graphics, x: number, y: number, radius: number): void {
  g.arc(x, y, radius, Math.PI * 1.08, Math.PI * 1.52);
  g.stroke({ color: 0xffffff, alpha: 0.11, width: 1 });
}
