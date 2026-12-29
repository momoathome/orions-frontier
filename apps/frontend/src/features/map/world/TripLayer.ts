import { Container, Graphics } from 'pixi.js';
import {
  getMiningTripPhase,
  isKeyOf,
  type FleetFormation,
  type FleetSizeClass,
  type MovementRole,
  type WorldTripPurpose,
} from '@orions-frontier/shared';
import {
  ASTEROID_DEFAULT_RADIUS,
  fade,
  FLEET_CLASS_SHIPS,
  FLEET_COLOR,
  SILHOUETTE_ZOOM,
} from './constants.js';
import { fleetGroups, formationSlots, sampleGroups, shipLength } from './fleet-layout.js';
import { drawDashedLine } from './RouteLayer.js';
import { ShipSprites } from './ship-sprites.js';
import { easeOut } from './WaveLayer.js';
import { gameNow } from '../../../shared/lib/live.js';
import type { SilhouetteKey } from '../../../shared/lib/ship-silhouettes.js';

// TripLayer
// Renders in-flight spacecraft moving along their trip path: dots, fleets as wedges of arrowheads.
// Position is interpolated client-side from departedAt/arrivesAt timestamps —
// no polling needed. The layer redraws each ticker frame.
//
// Add TripLayer.container to the worldContainer so it moves with the camera.
// Call redraw() each frame and setTrips() when trip data changes.

export interface ActiveTrip {
  kind: 'own_trip';
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  departedAt: number; // ms timestamp
  arrivesAt: number; // ms timestamp
  purpose: WorldTripPurpose;
  groupSize: number;
  /** Flies at warp speed: a bright trail, and a ring where it jumps off. */
  warp?: boolean;
  miningStartedAt?: number; // ms timestamp, mining_return only
  /** Fleet legs only: drawn as a wedge of light and capital ships. */
  formation?: FleetFormation;
  /** The same fleet by ship type: drawn as silhouettes when zoomed in. */
  fleet?: Record<string, number>;
}

export interface ActiveRadarContact {
  kind: 'radar_contact';
  id: string;
  x: number;
  y: number;
  observedAt: number;
  velocityX: number;
  velocityY: number;
  signature: MovementRole | null;
  /** A fleet inside the scanner: its rough size. */
  sizeClass?: FleetSizeClass;
  /** An attack on the viewer, broken down by Signature Analysis. */
  formation?: FleetFormation;
  fleet?: Record<string, number>;
}

export type ActiveMovement = ActiveTrip | ActiveRadarContact;

interface ScannerCircle {
  x: number;
  y: number;
  range: number;
}

const PHASE_COLOR = {
  outbound: 0x44aaff,
  mining: 0xffcc44,
  returning: 0xff8a22,
} as const;

const PURPOSE_COLOR: Record<Exclude<ActiveTrip['purpose'], 'mine' | 'mining_return'>, number> = {
  // Own attacks are orange: cyan belongs to miners, red to hostile fleets heading at you.
  combat: FLEET_COLOR.ownAttack,
  combat_return: 0xc9935a,
  expedition: 0xaa88ff,
  colonization: 0xffcc66,
  relocate: 0x88ccaa,
  support: 0x66aaff,
  support_return: 0x88bbff,
  transport: 0x5ad1e6,
  transport_return: 0x7fb8c4,
};

// known-limit: cap per-trip dots; switch to batched sprites if exact larger formations matter.
const MAX_VISIBLE_SHIPS = 25;
const SHIP_RADIUS = 3;
const SHIP_SPACING = 8;
const ORBIT_MARGIN = 8;
const ORBIT_PERIOD_MS = 120_000;
/** Time a mining group needs to fan out around the orbit after arrival, and to regroup before leaving. */
const ORBIT_FAN_MS = 4_000;
const WARP_COLOR = 0xc9f3ff;
/** Length of the trail in world units; zoomed out it keeps the length on screen. */
const WARP_TRAIL = 170;
const WARP_TRAIL_PX = 70;
const WARP_SEGMENTS = 6;
/** The ring at the departure, in milliseconds after it and world units. */
const WARP_LAUNCH_MS = 2_400;
const WARP_LAUNCH_RADIUS = 110;
const WARP_LAUNCH_PX = 34;
/** Unidentified traffic: neutral, but bright enough to read at the widest zoom. */
const CONTACT_COLOR = 0xc8d2e0;
/** A wake shows where a contact came from over the last seconds, capped for fast ships. */
const WAKE_SECONDS = 6;
const WAKE_MAX_LENGTH = 90;
const WAKE_SEGMENTS = 3;
/**
 * Ships are a few world units wide; zoomed far out they keep at least this radius on screen.
 * Stations do not grow, so ships stay a speck beside them instead of outgrowing them.
 */
const MIN_SHIP_PX = 1;
const MIN_WAKE_PX = 8;

/**
 * Corners for a dot of this on-screen radius. Pixi sizes circles by world radius, so markers
 * grown for a wide zoom would tessellate four times the vertices they need.
 */
const dotSides = (screenRadius: number) => Math.min(32, Math.max(8, Math.ceil(screenRadius * 2)));

/** Wedge spacing in world units: capital ships lead, light ships fill the rows behind them. */
const CAPITAL_SIZE = 7.5;
const CAPITAL_ROW = 9;
const CAPITAL_GAP = 10.5;
const LIGHT_SIZE = 3.2;
const LIGHT_ROW = 5.2;
const LIGHT_GAP = 4.6;

/** One-for-one up to 10 light and 3 capital ships; beyond that the wedge grows ever slower. */
const visibleLight = (ships: number) =>
  ships <= 10 ? ships : Math.round(10 + 7 * Math.log2(ships / 10));
const visibleCapital = (ships: number) =>
  ships <= 3 ? ships : Math.round(3 + 2.2 * Math.log2(ships / 3));

/** Ships of a known fleet in true proportions, relative to the lead ship. */
type FleetLayout = { key: SilhouetteKey; length: number; forward: number; lateral: number }[];

function fleetLayout(fleet: Record<string, number>): FleetLayout {
  const ships = sampleGroups(fleetGroups(fleet))
    .flatMap(({ key, amount }) =>
      key === null ? [] : Array.from({ length: amount }, () => ({ key, length: shipLength(key) }))
    )
    .sort((a, b) => a.length - b.length);
  const { slots } = formationSlots(ships.map((ship) => ship.length));
  return ships.map((ship, index) => ({
    ...ship,
    forward: -(slots[index]?.depth ?? 0),
    lateral: slots[index]?.lateral ?? 0,
  }));
}

interface WedgeLayout {
  /** Flat (forward, lateral) pairs, the lead ship at 0,0 and the rows behind it. */
  capital: number[];
  light: number[];
}

/** A narrow filled wedge: each row holds one ship more than the row ahead. */
function wedgeLayout({ light, capital }: FleetFormation): WedgeLayout {
  const layout: WedgeLayout = { capital: [], light: [] };
  const capitals = visibleCapital(capital);
  let row = 0;
  for (let placed = 0; placed < capitals; row += 1) {
    const inRow = Math.min(row + 1, capitals - placed);
    for (let index = 0; index < inRow; index += 1) {
      layout.capital.push(-row * CAPITAL_ROW, (index - (inRow - 1) / 2) * CAPITAL_GAP);
    }
    placed += inRow;
  }
  const back = capitals > 0 ? row * CAPITAL_ROW + 2 : 0;
  // Behind capital ships the light rows start as wide as the capital wedge.
  const firstRow = capitals > 0 ? Math.max(2, row * 2) : 0;
  const lights = visibleLight(light);
  for (let placed = 0, lightRow = firstRow; placed < lights; lightRow += 1) {
    const inRow = Math.min(lightRow + 1, lights - placed);
    for (let index = 0; index < inRow; index += 1) {
      layout.light.push(
        -back - (lightRow - firstRow) * LIGHT_ROW,
        (index - (inRow - 1) / 2) * LIGHT_GAP
      );
    }
    placed += inRow;
  }
  return layout;
}

/** Stable start angle per contact, so blips sharing an asteroid spread around it. */
const idAngle = (id: string) => {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) | 0;
  return ((hash >>> 0) % 360) * (Math.PI / 180);
};

/** Visual radius of the loaded asteroid at a position, or null if none is loaded there. */
export type AsteroidRadiusLookup = (x: number, y: number) => number | null;

export class TripLayer {
  /** Add this to the world container */
  readonly container = new Container();

  private graphics = new Graphics();
  private trips: ActiveMovement[] = [];
  /** Null in the admin scanner bypass: every identified contact is drawn. */
  private scannerCircles: ScannerCircle[] | null = [];
  private zoom = 1;
  /** Grows ship markers once the camera zooms out far enough to shrink them below MIN_SHIP_PX. */
  private scale = 1;
  /** Wedge layouts per formation; a few distinct fleets fly at once. */
  private wedges = new Map<string, WedgeLayout>();
  private fleets = new Map<string, FleetLayout>();
  private sprites = new ShipSprites();
  /** Flights home from a battle the map still plays. */
  private held: ReadonlySet<string> = new Set();

  constructor(private asteroidRadiusAt: AsteroidRadiusLookup) {
    this.container.addChild(this.graphics, this.sprites.container);
  }

  setTrips(trips: ActiveMovement[]) {
    this.trips = trips;
  }

  setHeldTrips(ids: ReadonlySet<string>) {
    this.held = ids;
  }

  setScannerCircles(circles: ScannerCircle[] | null) {
    this.scannerCircles = circles;
  }

  /** Call each frame with the camera zoom. */
  setZoom(zoom: number) {
    this.zoom = zoom;
    this.scale = Math.max(1, MIN_SHIP_PX / (SHIP_RADIUS * zoom));
  }

  /** Arrowhead pointing along (cos, sin), added to the current path. */
  private arrow(x: number, y: number, cos: number, sin: number, size: number) {
    const point = (forward: number, lateral: number) => [
      x + forward * cos - lateral * sin,
      y + forward * sin + lateral * cos,
    ];
    this.graphics.poly([
      ...point(size, 0),
      ...point(-0.8 * size, 0.6 * size),
      ...point(-0.45 * size, 0),
      ...point(-0.8 * size, -0.6 * size),
    ]);
  }

  /** A fleet: silhouettes close up where its ships are known, otherwise a wedge of arrowheads. */
  private drawFleet(
    x: number,
    y: number,
    angle: number,
    { formation, fleet }: { formation: FleetFormation; fleet?: Record<string, number> },
    color: number
  ) {
    const shapes = fleet ? fade(this.zoom, SILHOUETTE_ZOOM) : 0;
    if (shapes < 1) this.drawWedge(x, y, angle, formation, color, 1 - shapes);
    if (!fleet || shapes <= 0) return;
    const id = JSON.stringify(fleet);
    let layout = this.fleets.get(id);
    if (!layout) {
      layout = fleetLayout(fleet);
      this.fleets.set(id, layout);
    }
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const { key, length, forward, lateral } of layout) {
      const pose = {
        x: x + forward * cos - lateral * sin,
        y: y + forward * sin + lateral * cos,
        angle,
        length,
        tint: color,
        alpha: shapes,
      };
      this.sprites.ship(key, pose, this.zoom);
    }
  }

  /** A fleet as a wedge flying along `angle`; zoomed far out, one arrow that grows with its size. */
  private drawWedge(
    x: number,
    y: number,
    angle: number,
    formation: FleetFormation,
    color: number,
    strength: number
  ) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    if (this.scale > 1) {
      const ships = formation.light + formation.capital;
      this.arrow(x, y, cos, sin, (4 + 1.2 * Math.log2(ships + 1)) / this.zoom);
      this.graphics.fill({ color, alpha: 0.9 });
      return;
    }
    const key = `${formation.light}:${formation.capital}`;
    let layout = this.wedges.get(key);
    if (!layout) {
      layout = wedgeLayout(formation);
      this.wedges.set(key, layout);
    }
    for (const [offsets, size, alpha] of [
      [layout.capital, CAPITAL_SIZE, 0.95],
      [layout.light, LIGHT_SIZE, 0.85],
    ] as const) {
      if (offsets.length === 0) continue;
      for (let index = 0; index < offsets.length; index += 2) {
        const forward = offsets[index] ?? 0;
        const lateral = offsets[index + 1] ?? 0;
        this.arrow(
          x + forward * cos - lateral * sin,
          y + forward * sin + lateral * cos,
          cos,
          sin,
          size
        );
      }
      this.graphics.fill({ color, alpha: alpha * strength });
    }
  }

  private drawFormation(x: number, y: number, color: number, groupSize: number) {
    const shipCount = Math.min(Math.max(groupSize, 1), MAX_VISIBLE_SHIPS);
    const columns = Math.ceil(Math.sqrt(shipCount));
    const rows = Math.ceil(shipCount / columns);
    const radius = SHIP_RADIUS * this.scale;
    // Spacing stays in world units: zoomed out, a group merges into one speck.
    const spacing = SHIP_SPACING;

    for (let row = 0; row < rows; row += 1) {
      const rowCount = Math.min(columns, shipCount - row * columns);
      for (let column = 0; column < rowCount; column += 1) {
        const shipX = x + (column - (rowCount - 1) / 2) * spacing;
        const shipY = y + (row - (rows - 1) / 2) * spacing;

        this.graphics.circle(shipX, shipY, radius * 2);
        this.graphics.fill({ color, alpha: 0.2 });
        this.graphics.circle(shipX, shipY, radius);
        this.graphics.fill({ color, alpha: 0.9 });
      }
    }
  }

  /** Rotating crosshair on the station an own fleet attacks. */
  private drawTargetReticle(x: number, y: number, color: number, line: number, now: number) {
    const radius = (24 + 2 * Math.sin(now / 300)) * line;
    const turn = now / 1_500;
    this.graphics.circle(x, y, radius);
    this.graphics.stroke({ color, alpha: 0.45, width: line });
    for (let tick = 0; tick < 4; tick += 1) {
      const angle = turn + (tick * Math.PI) / 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      this.graphics.moveTo(x + cos * (radius - 6 * line), y + sin * (radius - 6 * line));
      this.graphics.lineTo(x + cos * (radius + 6 * line), y + sin * (radius + 6 * line));
    }
    this.graphics.stroke({ color, alpha: 0.9, width: 1.5 * line });
  }

  /** Point on the orbit facing the station: mining ships enter and leave the orbit here. */
  private approachPoint(asteroidX: number, asteroidY: number, stationX: number, stationY: number) {
    // Asteroid sprites are drawn at 2.4× their radius.
    const radius =
      (this.asteroidRadiusAt(asteroidX, asteroidY) ?? ASTEROID_DEFAULT_RADIUS) * 1.2 + ORBIT_MARGIN;
    const angle = Math.atan2(stationY - asteroidY, stationX - asteroidX);
    return {
      x: asteroidX + Math.cos(angle) * radius,
      y: asteroidY + Math.sin(angle) * radius,
      angle,
      radius,
    };
  }

  /** Light streaming back along the flown path, brightest at the ship. */
  private drawWarpTrail(x: number, y: number, fromX: number, fromY: number) {
    const dx = fromX - x;
    const dy = fromY - y;
    const flown = Math.hypot(dx, dy);
    if (flown < 1) return;
    const share = Math.min(1, Math.max(WARP_TRAIL, WARP_TRAIL_PX / this.zoom) / flown);
    const line = Math.max(1, 1 / this.zoom);
    for (let segment = 0; segment < WARP_SEGMENTS; segment += 1) {
      const near = (segment / WARP_SEGMENTS) * share;
      const far = ((segment + 1) / WARP_SEGMENTS) * share;
      const strength = 1 - segment / WARP_SEGMENTS;
      for (const [width, alpha] of [
        [9, 0.16],
        [2.5, 0.85],
      ] as const) {
        this.graphics.moveTo(x + dx * near, y + dy * near).lineTo(x + dx * far, y + dy * far);
        this.graphics.stroke({
          color: WARP_COLOR,
          alpha: alpha * strength ** 1.5,
          width: width * strength * line,
        });
      }
    }
  }

  /** The flash a warping ship leaves where it departed. */
  private drawWarpLaunch(x: number, y: number, elapsed: number) {
    if (elapsed >= WARP_LAUNCH_MS) return;
    const t = elapsed / WARP_LAUNCH_MS;
    const reach = Math.max(WARP_LAUNCH_RADIUS, WARP_LAUNCH_PX / this.zoom);
    this.graphics.circle(x, y, reach * 0.45);
    this.graphics.fill({ color: WARP_COLOR, alpha: 0.25 * (1 - t) ** 2 });
    this.graphics.circle(x, y, reach * easeOut(t));
    this.graphics.stroke({
      color: WARP_COLOR,
      alpha: 0.9 * (1 - t),
      width: (1 + 2 * (1 - t)) * Math.max(1, 1 / this.zoom),
    });
  }

  /** Mining ships drift around the asteroid in whole laps, so they leave where they arrived. */
  private drawOrbit(trip: ActiveTrip, now: number) {
    const approach = this.approachPoint(trip.fromX, trip.fromY, trip.toX, trip.toY);
    const startedAt = trip.miningStartedAt ?? trip.departedAt - ORBIT_PERIOD_MS;
    const duration = Math.max(trip.departedAt - startedAt, 1);
    const elapsed = Math.max(0, now - startedAt);
    const laps = Math.max(1, Math.round(duration / ORBIT_PERIOD_MS));
    const travelled = (elapsed / duration) * laps * Math.PI * 2;
    const fan = Math.max(0, Math.min(1, Math.min(elapsed, trip.departedAt - now) / ORBIT_FAN_MS));
    const shipCount = Math.min(Math.max(trip.groupSize, 1), MAX_VISIBLE_SHIPS);
    const radius = SHIP_RADIUS * this.scale;

    for (let index = 0; index < shipCount; index += 1) {
      const angle = approach.angle + travelled + fan * (index / shipCount) * Math.PI * 2;
      const shipX = trip.fromX + Math.cos(angle) * approach.radius;
      const shipY = trip.fromY + Math.sin(angle) * approach.radius;
      this.graphics.circle(shipX, shipY, radius * 2);
      this.graphics.fill({ color: PHASE_COLOR.mining, alpha: 0.2 });
      this.graphics.circle(shipX, shipY, radius);
      this.graphics.fill({ color: PHASE_COLOR.mining, alpha: 0.9 });
    }
  }

  /**
   * Foreign traffic: a blip with a fading wake along its heading; a halted blip at an asteroid
   * circles it, so mining shows. The scanner only adds the signature colour and pulse.
   * Contacts are batched per colour: one path per style keeps a busy sky to a few draw calls.
   */
  private drawContacts(contacts: ActiveRadarContact[], now: number) {
    const buckets = new Map<number, { blips: number[]; wakes: number[]; identified: boolean }>();
    const fleets: {
      x: number;
      y: number;
      angle: number;
      formation: FleetFormation;
      fleet?: Record<string, number>;
    }[] = [];
    for (const contact of contacts) {
      const elapsedSeconds = Math.max(0, Math.min(7.5, (now - contact.observedAt) / 1_000));
      let x = contact.x + contact.velocityX * elapsedSeconds;
      let y = contact.y + contact.velocityY * elapsedSeconds;
      const inScanner =
        this.scannerCircles?.some((circle) => {
          const dx = x - circle.x;
          const dy = y - circle.y;
          return dx * dx + dy * dy <= circle.range * circle.range;
        }) ?? true;
      // A contact extrapolated past the scanner edge falls back to an anonymous blip.
      const signature = inScanner ? contact.signature : null;
      const color =
        signature === null ? CONTACT_COLOR : signature === 'fighter' ? 0xff5555 : 0x66ddff;
      let bucket = buckets.get(color);
      if (!bucket) {
        bucket = { blips: [], wakes: [], identified: signature !== null };
        buckets.set(color, bucket);
      }

      const speed = Math.hypot(contact.velocityX, contact.velocityY);
      const formation =
        signature === null || !contact.sizeClass
          ? undefined
          : (contact.formation ?? { light: FLEET_CLASS_SHIPS[contact.sizeClass], capital: 0 });
      if (formation && speed > 0) {
        fleets.push({
          x,
          y,
          angle: Math.atan2(contact.velocityY, contact.velocityX),
          formation,
          fleet: contact.fleet,
        });
      }
      if (speed > 0) {
        const wake =
          Math.max(Math.min(speed * WAKE_SECONDS, WAKE_MAX_LENGTH), MIN_WAKE_PX / this.zoom) /
          speed;
        bucket.wakes.push(x, y, -contact.velocityX * wake, -contact.velocityY * wake);
      } else {
        const asteroidRadius = this.asteroidRadiusAt(contact.x, contact.y);
        if (asteroidRadius !== null) {
          const radius = asteroidRadius * 1.2 + ORBIT_MARGIN;
          const angle = (now / ORBIT_PERIOD_MS) * Math.PI * 2 + idAngle(contact.id);
          x = contact.x + Math.cos(angle) * radius;
          y = contact.y + Math.sin(angle) * radius;
        }
      }
      if (!(formation && speed > 0)) bucket.blips.push(x, y);
    }

    const g = this.graphics;
    const { scale } = this;
    const radius = SHIP_RADIUS * scale;
    const pulse = (9 + Math.sin(now / 180)) * scale;
    const coreSides = dotSides(radius * this.zoom);
    const haloSides = dotSides(radius * 2 * this.zoom);
    const pulseSides = dotSides(pulse * this.zoom);
    for (const [color, { blips, wakes, identified }] of buckets) {
      // The wake fades in segments, oldest part faintest.
      for (let segment = 0; segment < WAKE_SEGMENTS; segment += 1) {
        const from = (segment + 1) / WAKE_SEGMENTS;
        const to = segment / WAKE_SEGMENTS;
        for (let index = 0; index < wakes.length; index += 4) {
          const x = wakes[index] ?? 0;
          const y = wakes[index + 1] ?? 0;
          const dx = wakes[index + 2] ?? 0;
          const dy = wakes[index + 3] ?? 0;
          g.moveTo(x + dx * from, y + dy * from);
          g.lineTo(x + dx * to, y + dy * to);
        }
        if (wakes.length > 0) g.stroke({ color, alpha: 0.35 * (1 - to), width: 1.5 * scale });
      }
      if (identified) {
        for (let index = 0; index < blips.length; index += 2) {
          g.regularPoly(blips[index] ?? 0, blips[index + 1] ?? 0, pulse, pulseSides);
        }
        g.stroke({ color, alpha: 0.55, width: scale });
      }
      for (let index = 0; index < blips.length; index += 2) {
        g.regularPoly(blips[index] ?? 0, blips[index + 1] ?? 0, radius * 2, haloSides);
      }
      g.fill({ color, alpha: 0.15 });
      for (let index = 0; index < blips.length; index += 2) {
        g.regularPoly(blips[index] ?? 0, blips[index + 1] ?? 0, radius, coreSides);
      }
      g.fill({ color, alpha: identified ? 0.9 : 0.75 });
    }
    for (const fleet of fleets) {
      this.drawFleet(fleet.x, fleet.y, fleet.angle, fleet, FLEET_COLOR.hostile);
    }
  }

  /**
   * Redraws all in-flight ship markers at their interpolated positions.
   * Call this every frame from the PixiJS ticker; `phase` moves the route dashes toward the target.
   * `calm` leaves out the warp flash, for reduced motion.
   */
  redraw(phase = 0, calm = false) {
    this.graphics.clear();
    this.sprites.begin();
    const now = gameNow();
    const trips =
      this.held.size > 0 ? this.trips.filter((trip) => !this.held.has(trip.id)) : this.trips;
    this.drawContacts(
      trips.filter((trip) => trip.kind === 'radar_contact'),
      now
    );
    this.drawOwnTrips(trips, now, phase, calm);
    this.sprites.end();
  }

  private drawOwnTrips(trips: ActiveMovement[], now: number, phase: number, calm: boolean) {
    for (const trip of trips) {
      if (trip.kind === 'radar_contact') continue;
      const miningPhase = getMiningTripPhase(trip, now);

      if (miningPhase === 'mining') {
        this.drawOrbit(trip, now);
        continue;
      }

      const duration = trip.arrivesAt - trip.departedAt;
      if (duration <= 0) continue;

      if (trip.departedAt > now) continue;

      const elapsed = now - trip.departedAt;
      const progress = Math.max(0, Math.min(1, elapsed / duration));

      // Already arrived — skip (avoid frozen dot at destination)
      if (progress >= 1) continue;

      let { fromX, fromY, toX, toY } = trip;
      if (miningPhase === 'outbound')
        ({ x: toX, y: toY } = this.approachPoint(toX, toY, fromX, fromY));
      if (miningPhase === 'returning') {
        ({ x: fromX, y: fromY } = this.approachPoint(fromX, fromY, toX, toY));
      }
      const x = fromX + (toX - fromX) * progress;
      const y = fromY + (toY - fromY) * progress;

      const color = miningPhase
        ? PHASE_COLOR[miningPhase]
        : isKeyOf(PURPOSE_COLOR, trip.purpose)
          ? PURPOSE_COLOR[trip.purpose]
          : 0xffffff;

      if (trip.warp) {
        if (!calm) this.drawWarpLaunch(fromX, fromY, elapsed);
        this.drawWarpTrail(x, y, fromX, fromY);
      }

      if (miningPhase) {
        this.drawFormation(x, y, color, trip.groupSize);
        continue;
      }

      // Like a mining route the line starts at the departure point: flown part faint, the rest dashed.
      const line = Math.max(1, 1 / this.zoom);
      this.graphics.moveTo(fromX, fromY).lineTo(x, y);
      this.graphics.stroke({ color, alpha: 0.15, width: line });
      const returning = trip.purpose.endsWith('_return');
      drawDashedLine(
        this.graphics,
        x,
        y,
        toX,
        toY,
        (returning ? 3 : 8) * line,
        6 * line,
        phase * line
      );
      this.graphics.stroke({ color, alpha: 0.5, width: line });
      if (trip.purpose === 'combat') {
        this.drawTargetReticle(toX, toY, color, line, now);
      } else {
        this.graphics.circle(toX, toY, 6 * line);
        this.graphics.stroke({ color, alpha: 0.5, width: line });
      }

      if (trip.formation) {
        const { formation, fleet } = trip;
        this.drawFleet(x, y, Math.atan2(toY - fromY, toX - fromX), { formation, fleet }, color);
        continue;
      }
      const radius = Math.max(4 + Math.min(trip.groupSize - 1, 4), SHIP_RADIUS * this.scale);
      this.graphics.circle(x, y, radius + 3 * this.scale);
      this.graphics.fill({ color, alpha: 0.2 });
      this.graphics.circle(x, y, radius);
      this.graphics.fill({ color, alpha: 0.9 });
    }
  }
}
