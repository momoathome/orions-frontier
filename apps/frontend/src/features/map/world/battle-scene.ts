import { BATTLE_SCENE, battleSeconds, requireSpacecraft } from '@orions-frontier/game-config';
import type { BattleContact, CombatReport, FleetSizeClass } from '@orions-frontier/shared';
import type { SilhouetteKey } from '../../../shared/lib/ship-silhouettes.js';
import { FLEET_CLASS_SHIPS } from './constants.js';
import {
  fleetGroups,
  formationSlots,
  sampleGroups,
  shipLength,
  type ShipGroup,
} from './fleet-layout.js';
import { hash } from './glow.js';

// Plays a finished battle back: `planBattle` lays the scene out once, `battleFrame` says where
// everything is at a given second. No drawing and no combat rules: winner and losses come from the
// report, and the same battle always looks the same. See docs/visible-combat.md.

export type BattleSide = 'attacker' | 'defender';

export interface Battle {
  id: string;
  /** The attacked station. */
  stationId: string;
  x: number;
  y: number;
  winner: BattleSide;
  attackers: ShipGroup[];
  /** Null when no ship flew home to tell the viewer what they met. */
  defenders: ShipGroup[] | null;
  stationFires: boolean;
  bombed: boolean;
  looted: boolean;
  stationDestroyed: boolean;
  /** Direction from the station the attackers come from; null when the viewer may not know it. */
  bearing: number | null;
  /** The viewer's own or allied attack. */
  ownAttack: boolean;
}

/** Shares of the scene at which the phases end; the aftermath fills the rest. */
const APPROACH_END = 0.1;
const EXCHANGE_END = 0.75;
export const DECISION_END = 0.88;
/** Share at which a destroyed station starts to come apart. */
export const STATION_FALL = (1 + DECISION_END) / 2;

const STATION_CLEARANCE = 110;
/** Distance between the two front lines. */
const FRONT_GAP = 48;
const ARRIVAL_DISTANCE = 260;
/** Where the server leaves the debris, relative to the station. */
export const DEBRIS_OFFSET = { x: 90, y: 70 };
const LIGHT_LENGTH = 18;
const BLAST_SECONDS = 1.1;
/** The white flash at the start of a blast. */
const FLASH_SECONDS = 0.18;
/** Ships this long burn after the deadly hit, with small blasts along the hull, before they go. */
const CAPITAL_LENGTH = 28;
const BURN_SECONDS = 0.9;
const BURN_BLASTS = 3;
/** The deadly shot shows this long before and after it hits. */
const LETHAL_LEAD = 0.15;
const LETHAL_TRAIL = 0.2;
/** Share of its cycle in which a gun's shot shows. */
const SHOT_SHARE = 0.28;
const STATION_GUNS = 4;
const STATION_GUN_RADIUS = 40;

export interface SceneShip {
  index: number;
  side: BattleSide;
  key: SilhouetteKey | null;
  length: number;
  bomber: boolean;
  /** Fires from the dark: the viewer only learns that something shot. */
  unseen: boolean;
  /** Battle position: distance from the station along the bearing, and across it. */
  u: number;
  v: number;
  /** 0..1, spreads movement and fire. */
  phase: number;
  /** Second at which the ship blows up; null for survivors. */
  diesAt: number | null;
  /** Second of the deadly hit, and who lands it: a ship's index, or past the ships a station gun. */
  hitAt: number | null;
  killer: number | null;
}

export interface BattlePlan {
  battle: Battle;
  seconds: number;
  bearing: number;
  ships: SceneShip[];
  /** How far the bombers advance together until the first is in range of the station. */
  bombRun: number;
  /** Middle of the fight and its reach, relative to the station: what the camera has to show. */
  center: { x: number; y: number };
  reach: number;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (value: number) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

const idSalt = (id: string) => {
  let salt = 0;
  for (let index = 0; index < id.length; index += 1) salt = (salt * 31 + id.charCodeAt(index)) | 0;
  return salt;
};

/** The battle as the report tells it; null before the battle and when the fleet turned back. */
export function reportBattle(report: CombatReport): Battle | null {
  if (report.winner === null || !report.attackerFleet) return null;
  const { attacker, defender, scouting } = report;
  return {
    id: report.id,
    stationId: report.defenderStationId,
    x: defender.x,
    y: defender.y,
    winner: report.winner,
    attackers: fleetGroups(report.attackerFleet, report.attackerShipLosses ?? {}),
    // Reports from before losses per type were stored: the loser lost everything.
    defenders:
      scouting &&
      fleetGroups(
        scouting.dockedShips,
        report.defenderShipLosses ?? (report.winner === 'attacker' ? scouting.dockedShips : {})
      ),
    stationFires: scouting === null || scouting.stationDefense > 0,
    bombed: report.integrityDamage > 0,
    looted: Object.values(report.loot).some((amount) => amount > 0),
    stationDestroyed: report.stationDestroyed,
    bearing: attacker && Math.atan2(attacker.y - defender.y, attacker.x - defender.x),
    ownAttack: report.side === 'attacker',
  };
}

const classGroup = (before: FleetSizeClass | null, after: FleetSizeClass | null): ShipGroup[] => {
  if (before === null) return [];
  const amount = FLEET_CLASS_SHIPS[before];
  return [{ key: null, amount, lost: amount - (after === null ? 0 : FLEET_CLASS_SHIPS[after]) }];
};

/** A foreign battle: nameless swarms by size class, from the rough direction the scanner saw. */
export const contactBattle = (contact: BattleContact): Battle => ({
  id: contact.id,
  stationId: contact.stationId,
  x: contact.x,
  y: contact.y,
  winner: contact.winner,
  attackers: classGroup(contact.attackers.before, contact.attackers.after),
  defenders: classGroup(contact.defenders.before, contact.defenders.after),
  stationFires: true,
  bombed: contact.stationDestroyed,
  looted: false,
  stationDestroyed: contact.stationDestroyed,
  bearing: contact.bearing,
  ownAttack: false,
});

const count = (groups: ShipGroup[]) => groups.reduce((sum, group) => sum + group.amount, 0);

export function planBattle(battle: Battle): BattlePlan {
  const salt = idSalt(battle.id);
  const defenderShips = battle.defenders && count(battle.defenders);
  const seconds =
    defenderShips === 0
      ? BATTLE_SCENE.UNOPPOSED_SECONDS
      : battleSeconds(count(battle.attackers) + (defenderShips ?? 0));

  const attackers = sampleGroups(battle.attackers);
  const unseen = battle.defenders === null;
  const defenders = battle.defenders
    ? sampleGroups(battle.defenders)
    : [{ key: null, amount: Math.min(24, Math.max(6, count(attackers))), lost: 0 }];

  // Light ships form the front rows and fall first, both with a little disorder.
  const lineUp = (groups: ShipGroup[], side: number) =>
    groups
      .flatMap(({ key, amount, lost }) =>
        Array.from({ length: amount }, (_, index) => ({ key, dies: index < lost }))
      )
      .map((ship, index) => ({
        ...ship,
        length: shipLength(ship.key),
        order: shipLength(ship.key) + 6 * hash(index, side, salt),
      }))
      .sort((a, b) => a.order - b.order);
  const lines = { attacker: lineUp(attackers, 1), defender: lineUp(defenders, 2) };
  const formations = {
    attacker: formationSlots(lines.attacker.map((ship) => ship.length)),
    defender: formationSlots(lines.defender.map((ship) => ship.length)),
  };
  const front = STATION_CLEARANCE + formations.defender.depth + FRONT_GAP / 2;

  const ships: SceneShip[] = [];
  for (const side of ['attacker', 'defender'] as const) {
    const line = lines[side];
    const falling = line.filter((ship) => ship.dies).length;
    const wipedOut = falling === line.length;
    let fallen = 0;
    line.forEach((ship, position) => {
      const slot = formations[side].slots[position] ?? { depth: 0, lateral: 0 };
      const index = ships.length;
      let diesAt: number | null = null;
      if (ship.dies) {
        // The last quarter of a beaten side holds out until the decision.
        const rank = (fallen + 0.5) / falling;
        fallen += 1;
        const share =
          wipedOut && rank > 0.75
            ? EXCHANGE_END + ((rank - 0.75) / 0.25) * (DECISION_END - EXCHANGE_END - 0.01)
            : 0.15 + (rank / (wipedOut ? 0.75 : 1)) * (EXCHANGE_END - 0.16);
        diesAt = share * seconds;
      }
      ships.push({
        index,
        side,
        key: ship.key,
        length: ship.length,
        bomber: ship.key !== null && requireSpacecraft(ship.key).role === 'bomber',
        unseen: unseen && side === 'defender',
        u:
          side === 'attacker'
            ? front + FRONT_GAP / 2 + slot.depth
            : front - FRONT_GAP / 2 - slot.depth,
        v: slot.lateral,
        phase: hash(index, 7, salt),
        diesAt,
        hitAt: diesAt === null ? null : diesAt - (ship.length >= CAPITAL_LENGTH ? BURN_SECONDS : 0),
        killer: null,
      });
    });
  }
  // The losses are fixed; an enemy still in the fight gets the credit for each.
  for (const ship of ships) {
    const { hitAt } = ship;
    if (hitAt === null) continue;
    const shooters = ships
      .filter((other) => other.side !== ship.side && alive(other, hitAt + LETHAL_TRAIL))
      .map((other) => other.index);
    if (ship.side === 'attacker' && battle.stationFires) {
      for (let gun = 0; gun < STATION_GUNS; gun += 1) shooters.push(ships.length + gun);
    }
    ship.killer = shooters[Math.floor(hash(ship.index, 11, salt) * shooters.length)] ?? null;
  }

  const bearing = battle.bearing ?? hash(1, 1, salt) * Math.PI * 2;
  const far = front + FRONT_GAP / 2 + formations.attacker.depth;
  const bombers = ships.filter((ship) => ship.bomber && ship.side === 'attacker' && !ship.diesAt);
  const bombRun = Math.min(...bombers.map((ship) => ship.u)) - STATION_CLEARANCE;
  const wide = Math.max(...ships.map((ship) => Math.abs(ship.v) + ship.length), 0);
  return {
    battle,
    seconds,
    bearing,
    ships,
    bombRun: bombers.length > 0 ? bombRun : 0,
    center: { x: (Math.cos(bearing) * far) / 2, y: (Math.sin(bearing) * far) / 2 },
    reach: Math.max(far / 2, wide) + 60,
  };
}

export interface FrameShip {
  ship: SceneShip;
  /** Relative to the station, like every position in a frame. */
  x: number;
  y: number;
  angle: number;
  alpha: number;
}

export interface Blast {
  x: number;
  y: number;
  radius: number;
  fade: number;
  /** 1..0 within the first moment. */
  flash: number;
  /** Radius of the shock wave, 0 without one. */
  ring: number;
  sparks: { fromX: number; fromY: number; toX: number; toY: number }[];
}

export interface BattleFrame {
  ships: FrameShip[];
  shots: {
    side: BattleSide;
    heavy: boolean;
    /** The hit that destroys its target. */
    lethal: boolean;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    fade: number;
  }[];
  blasts: Blast[];
  /** The two halves of a destroyed ship: `apart` from each other and `turn`ed. */
  wrecks: (FrameShip & { apart: number; turn: number })[];
  bombs: { x: number; y: number }[];
  cargo: { x: number; y: number }[];
  /** 0..1: how far the destroyed station has come apart. */
  stationBreak: number;
}

/** Where a ship is at this second, alive. */
function shipAt(plan: BattlePlan, ship: SceneShip, second: number): FrameShip {
  const { battle, seconds, bearing } = plan;
  const share = second / seconds;
  const attacking = ship.side === 'attacker';
  const arrived = ease(share / APPROACH_END - 0.25 * ship.phase);
  const aftermath = clamp((share - DECISION_END) / (1 - DECISION_END));

  // Fighters weave, capital ships hardly move.
  const swing = (ship.length < LIGHT_LENGTH ? 9 : 2) * arrived;
  const turn = second * (0.9 + 0.5 * ship.phase) + ship.phase * Math.PI * 2;
  let u = ship.u + Math.sin(turn) * swing;
  let v = ship.v + Math.cos(turn * 0.8) * swing * 0.6;
  let heading = (attacking ? Math.PI : 0) + 0.12 * Math.cos(turn) * arrived;
  let alpha = 1;
  if (attacking) {
    u += (1 - arrived) * ARRIVAL_DISTANCE;
    if (battle.bombed && ship.bomber) {
      u -= plan.bombRun * ease(aftermath * 2.5) * (1 - ease(aftermath * 2 - 1));
    }
    // The survivors turn for home.
    const leaving = ease(aftermath * 2.5 - 1.5);
    heading -= Math.PI * leaving;
    u += leaving * ARRIVAL_DISTANCE * 0.5;
  } else {
    // Defenders undock for the fight and dock again after it.
    const out = arrived * (1 - ease(aftermath * 1.4 - 0.2));
    u *= out;
    v *= out;
    alpha = clamp(out * 4);
  }
  const cos = Math.cos(bearing);
  const sin = Math.sin(bearing);
  return { ship, x: u * cos - v * sin, y: u * sin + v * cos, angle: bearing + heading, alpha };
}

const alive = (ship: SceneShip, second: number) => ship.diesAt === null || second < ship.diesAt;

const stationGun = (plan: BattlePlan, gun: number) => {
  const angle = plan.bearing + (gun - (STATION_GUNS - 1) / 2) * 0.6;
  return { x: Math.cos(angle) * STATION_GUN_RADIUS, y: Math.sin(angle) * STATION_GUN_RADIUS };
};

/** A destroyed ship's blast, `since` seconds old. */
function shipBlast({ ship, x, y }: FrameShip, since: number, salt: number): Blast {
  const burnt = since / BLAST_SECONDS;
  const spread = Math.sqrt(burnt);
  const sparks = Array.from(
    { length: Math.min(12, 4 + Math.floor(ship.length / 5)) },
    (_, spark) => {
      const angle = hash(ship.index, 20 + spark, salt) * Math.PI * 2;
      const reach = (6 + ship.length) * (0.6 + 0.8 * hash(ship.index, 40 + spark, salt)) * spread;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const tail = reach * (0.55 + 0.4 * burnt);
      return {
        fromX: x + cos * tail,
        fromY: y + sin * tail,
        toX: x + cos * reach,
        toY: y + sin * reach,
      };
    }
  );
  return {
    x,
    y,
    radius: (4 + ship.length * 0.6) * spread + 1,
    fade: 1 - burnt,
    flash: clamp(1 - since / FLASH_SECONDS),
    ring: (8 + ship.length * 1.4) * spread,
    sparks,
  };
}

/** Small blasts along the hull of a capital ship between the deadly hit and its end. */
function burnBlasts(at: FrameShip, sinceHit: number, salt: number): Blast[] {
  const { ship } = at;
  return Array.from({ length: BURN_BLASTS }, (_, index) => index).flatMap((index) => {
    const burnt = (sinceHit - (index * BURN_SECONDS) / BURN_BLASTS) / (BURN_SECONDS / 2);
    if (burnt < 0 || burnt >= 1) return [];
    const along = (hash(ship.index, 60 + index, salt) - 0.5) * ship.length * 0.7;
    return {
      x: at.x + Math.cos(at.angle) * along,
      y: at.y + Math.sin(at.angle) * along,
      radius: 1 + ship.length * 0.16 * Math.sqrt(burnt),
      fade: 1 - burnt,
      flash: 0,
      ring: 0,
      sparks: [],
    };
  });
}

/** The scene at `second` (0 to `plan.seconds`). */
export function battleFrame(plan: BattlePlan, second: number): BattleFrame {
  const { battle, seconds, ships } = plan;
  const salt = idSalt(battle.id);
  const share = second / seconds;
  const aftermath = clamp((share - DECISION_END) / (1 - DECISION_END));
  const positions = ships.map((ship) => (alive(ship, second) ? shipAt(plan, ship, second) : null));
  const frame: BattleFrame = {
    ships: positions.filter((entry) => entry !== null).filter((entry) => !entry.ship.unseen),
    shots: [],
    blasts: [],
    wrecks: [],
    bombs: [],
    cargo: [],
    stationBreak: battle.stationDestroyed ? clamp((share - STATION_FALL) / (1 - STATION_FALL)) : 0,
  };

  if (share > APPROACH_END * 0.7 && share < DECISION_END) {
    const enemies = {
      attacker: ships.filter((ship) => ship.side === 'defender'),
      defender: ships.filter((ship) => ship.side === 'attacker'),
    };
    /** The next living enemy after a random pick, else the station for attackers. */
    const fire = (
      side: BattleSide,
      gun: number,
      phase: number,
      heavy: boolean,
      from: { x: number; y: number }
    ) => {
      const cycle = second / (heavy ? 2.6 : 1.3) + phase;
      const spent = (cycle % 1) / SHOT_SHARE;
      if (spent >= 1) return;
      const round = Math.floor(cycle);
      const targets = enemies[side];
      const pick = Math.floor(hash(gun, round, salt) * targets.length);
      let to: { x: number; y: number } | null = null;
      for (let step = 0; step < targets.length && !to; step += 1) {
        const target = targets[(pick + step) % targets.length];
        to = target ? (positions[target.index] ?? null) : null;
      }
      if (!to) {
        if (side === 'defender') return;
        const angle = hash(gun, round, salt + 1) * Math.PI * 2;
        to = { x: Math.cos(angle) * 24, y: Math.sin(angle) * 24 };
      }
      frame.shots.push({
        side,
        heavy,
        lethal: false,
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        fade: 1 - spent,
      });
    };
    for (const position of positions) {
      if (!position) continue;
      const { side, index, phase, length } = position.ship;
      fire(side, index, phase, length >= LIGHT_LENGTH, position);
    }
    if (battle.stationFires) {
      for (let gun = 0; gun < STATION_GUNS; gun += 1) {
        const from = stationGun(plan, gun);
        fire('defender', ships.length + gun, gun / STATION_GUNS, gun === 0, from);
      }
    }
  }

  for (const ship of ships) {
    const { diesAt, hitAt, killer } = ship;
    if (diesAt === null || hitAt === null) continue;
    const sinceHit = second - hitAt;
    if (killer !== null && sinceHit >= -LETHAL_LEAD && sinceHit < LETHAL_TRAIL) {
      const from = positions[killer] ?? stationGun(plan, killer - ships.length);
      const to = shipAt(plan, ship, Math.min(second, diesAt));
      frame.shots.push({
        side: ship.side === 'attacker' ? 'defender' : 'attacker',
        heavy: (ships[killer]?.length ?? LIGHT_LENGTH) >= LIGHT_LENGTH,
        lethal: true,
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        fade: sinceHit < 0 ? 1 : 1 - sinceHit / LETHAL_TRAIL,
      });
    }
    if (second < diesAt) {
      if (sinceHit >= 0)
        frame.blasts.push(...burnBlasts(shipAt(plan, ship, second), sinceHit, salt));
      continue;
    }
    const since = second - diesAt;
    const at = shipAt(plan, ship, diesAt);
    if (since < BLAST_SECONDS) frame.blasts.push(shipBlast(at, since, salt));
    // Wrecks drift off slowly and gather where the debris field will lie.
    const gather = 0.85 * ease(aftermath);
    const spin = ship.phase - 0.5;
    const drift = Math.min(since, 20);
    const x = at.x + Math.cos(ship.phase * 40) * drift * 0.7;
    const y = at.y + Math.sin(ship.phase * 40) * drift * 0.7;
    frame.wrecks.push({
      ship,
      x: x + (DEBRIS_OFFSET.x - x) * gather,
      y: y + (DEBRIS_OFFSET.y - y) * gather,
      angle: at.angle + spin * drift * 0.1,
      apart: Math.min(since * 1.5, ship.length * 0.35),
      turn: spin * Math.min(since * 0.25, 1.6),
      alpha: 1 - ease(aftermath * 4 - 3),
    });
  }

  if (battle.winner === 'attacker') {
    const flights = (from: number, to: number, slots: number) =>
      Array.from({ length: slots }, (_, slot) => (aftermath - from) / (to - from) - slot * 0.12)
        .map((progress) => progress / (1 - (slots - 1) * 0.12))
        .map((progress) => (progress > 0 && progress < 1 ? progress : null));
    const survivors = positions.filter((entry) => entry?.ship.side === 'attacker');
    const bombers = battle.bombed ? survivors.filter((entry) => entry?.ship.bomber) : [];
    // Outsiders see no types, so any survivor may drop their bombs.
    const droppers = bombers.length > 0 || !battle.bombed ? bombers : survivors;
    droppers.slice(0, 6).forEach((entry, index) => {
      for (const progress of flights(0.2, 0.6, 3)) {
        if (!entry || progress === null) continue;
        const angle = hash(index, 3, salt) * Math.PI * 2;
        frame.bombs.push({
          x: entry.x + (Math.cos(angle) * 16 - entry.x) * progress,
          y: entry.y + (Math.sin(angle) * 16 - entry.y) * progress,
        });
      }
    });
    if (battle.looted) {
      survivors.slice(-8).forEach((entry) => {
        for (const progress of flights(0.1, 0.65, 3)) {
          if (!entry || progress === null) continue;
          frame.cargo.push({ x: entry.x * progress, y: entry.y * progress });
        }
      });
    }
  }
  return frame;
}
