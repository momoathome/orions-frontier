import { Container, Graphics } from 'pixi.js';
import { battleFrame, type BattleFrame, type BattlePlan } from './battle-scene.js';
import type { PlayingBattle } from './battle-player.js';
import { fade, FLEET_COLOR, SILHOUETTE_ZOOM } from './constants.js';
import { ShipSprites } from './ship-sprites.js';

// CombatLayer
// Draws the battles BattlePlayer is playing, in four stages that blend with the zoom: a symbol of
// constant size, two swarms of arrowheads, ship silhouettes, and details close up. Colour always
// tells the side, never the ship type.

/** Zoom range in which the symbol gives way to the swarms. */
const SWARM_ZOOM = [0.13, 0.2] as const;
/** Zoom range in which engines, shields and guns fade in. */
const DETAIL_ZOOM = [1.7, 2.3] as const;
/** Zoom range in which the sparks of a blast become large enough to see. */
const SPARK_ZOOM = [0.3, 0.6] as const;

const WRECK_COLOR = 0x8a93a3;
const BLAST_COLOR = 0xffd27a;
const BLAST_CORE = 0xfff4d8;
const FLAME_COLOR = 0xbfe3ff;
const BOMB_COLOR = 0xffb347;
const CARGO_COLOR = 0x7fe3b0;
const STATION_COLOR = 0x9fb4cc;
const STATION_HULL = 0x24364d;
/** Arrowheads of the swarm stage in world units, with a minimum on screen. */
const ARROW_CAPITAL = 9;
const ARROW_LIGHT = 5;
const ARROW_MIN_PX = 2.2;
const CAPITAL_LENGTH = 18;
/** Shots are batched into this many steps of brightness. */
const SHOT_STEPS = 3;
const RUBBLE = 9;

const sideColor = (plan: BattlePlan, side: 'attacker' | 'defender') =>
  side === 'defender'
    ? FLEET_COLOR.defender
    : plan.battle.ownAttack
      ? FLEET_COLOR.ownAttack
      : FLEET_COLOR.hostile;

export class CombatLayer {
  readonly container = new Container();
  private below = new Graphics();
  private sprites = new ShipSprites();
  private above = new Graphics();
  private zoom = 1;

  /** `standing` tells whether the map still draws a station at this position. */
  constructor(private standing: (x: number, y: number) => boolean = () => false) {
    this.container.addChild(this.below, this.sprites.container, this.above);
  }

  setZoom(zoom: number): void {
    this.zoom = zoom;
  }

  /** Call each frame; `now` in ms only drives flicker and pulse, null keeps everything still. */
  redraw(battles: PlayingBattle[], now: number | null): void {
    this.below.clear();
    this.above.clear();
    this.sprites.begin();
    const swarm = fade(this.zoom, SWARM_ZOOM);
    for (const { plan, second } of battles) {
      if (swarm > 0) this.drawScene(plan, battleFrame(plan, second), swarm, now);
      if (swarm < 1) this.drawSymbol(plan, 1 - swarm, now);
    }
    this.sprites.end();
  }

  private drawScene(plan: BattlePlan, frame: BattleFrame, alpha: number, now: number | null) {
    const { x: originX, y: originY } = plan.battle;
    const shapes = alpha * fade(this.zoom, SILHOUETTE_ZOOM);
    const details = alpha * fade(this.zoom, DETAIL_ZOOM);
    this.drawWrecks(plan, frame, shapes);
    if (details > 0) this.drawEngines(plan, frame, details, now);

    for (const { ship, x, y, angle, alpha: shipAlpha } of frame.ships) {
      if (ship.key === null || shapes <= 0) continue;
      this.sprites.ship(
        ship.key,
        {
          x: originX + x,
          y: originY + y,
          angle,
          length: ship.length,
          tint: sideColor(plan, ship.side),
          alpha: shapes * shipAlpha,
        },
        this.zoom
      );
    }
    this.drawArrows(plan, frame, alpha, shapes);
    this.drawShots(plan, frame, alpha, details);
    this.drawBlasts(plan, frame, alpha);
    this.drawAftermath(plan, frame, alpha);
  }

  /** The swarm stage; unidentified ships stay arrowheads at every zoom. */
  private drawArrows(plan: BattlePlan, frame: BattleFrame, alpha: number, shapes: number) {
    for (const side of ['attacker', 'defender'] as const) {
      for (const known of [true, false]) {
        const strength = known ? alpha - shapes : alpha;
        const ships = frame.ships.filter(
          ({ ship }) => ship.side === side && (ship.key !== null) === known
        );
        if (strength <= 0 || ships.length === 0) continue;
        for (const { ship, x, y, angle } of ships) {
          const size = Math.max(
            ship.length >= CAPITAL_LENGTH ? ARROW_CAPITAL : ARROW_LIGHT,
            ARROW_MIN_PX / this.zoom
          );
          this.arrow(plan.battle.x + x, plan.battle.y + y, angle, size);
        }
        this.above.fill({ color: sideColor(plan, side), alpha: strength * 0.95 });
      }
    }
  }

  private arrow(x: number, y: number, angle: number, size: number) {
    const cos = Math.cos(angle) * size;
    const sin = Math.sin(angle) * size;
    const point = (forward: number, lateral: number) => [
      x + forward * cos - lateral * sin,
      y + forward * sin + lateral * cos,
    ];
    this.above.poly([
      ...point(1, 0),
      ...point(-0.8, 0.6),
      ...point(-0.45, 0),
      ...point(-0.8, -0.6),
    ]);
  }

  private drawWrecks({ battle }: BattlePlan, frame: BattleFrame, shapes: number) {
    if (shapes <= 0) return;
    for (const { ship, x, y, angle, apart, turn, alpha } of frame.wrecks) {
      if (ship.key === null) continue;
      const pose = {
        x: battle.x + x,
        y: battle.y + y,
        angle,
        length: ship.length,
        tint: WRECK_COLOR,
        alpha: shapes * alpha * 0.45,
      };
      this.sprites.wreck(ship.key, pose, apart, turn);
    }
  }

  private drawEngines(
    { battle }: BattlePlan,
    frame: BattleFrame,
    alpha: number,
    now: number | null
  ) {
    for (const { ship, x, y, angle } of frame.ships) {
      if (ship.key === null) continue;
      const flicker = now === null ? 0 : 0.12 * Math.sin(now / 50 + ship.phase * 40);
      const point = (forward: number, lateral: number) => [
        battle.x + x + ship.length * (forward * Math.cos(angle) - lateral * Math.sin(angle)),
        battle.y + y + ship.length * (forward * Math.sin(angle) + lateral * Math.cos(angle)),
      ];
      this.below.poly([...point(-0.42, 0.07), ...point(-0.7 - flicker, 0), ...point(-0.42, -0.07)]);
    }
    this.below.fill({ color: FLAME_COLOR, alpha: alpha * 0.8 });
  }

  private drawShots(plan: BattlePlan, frame: BattleFrame, alpha: number, details: number) {
    const { battle } = plan;
    const line = 1 / this.zoom;
    for (const side of ['attacker', 'defender'] as const) {
      const color = sideColor(plan, side);
      for (const heavy of [true, false]) {
        for (let step = 1; step <= SHOT_STEPS; step += 1) {
          const shots = frame.shots.filter(
            (shot) =>
              shot.side === side &&
              shot.heavy === heavy &&
              Math.max(1, Math.ceil(shot.fade * SHOT_STEPS)) === step
          );
          if (shots.length === 0) continue;
          const strength = (alpha * step) / SHOT_STEPS;
          for (const shot of shots) {
            this.above.moveTo(battle.x + shot.fromX, battle.y + shot.fromY);
            this.above.lineTo(battle.x + shot.toX, battle.y + shot.toY);
          }
          const width = heavy ? Math.max(1.1, 1.2 * line) : Math.max(0.4, 0.7 * line);
          this.above.stroke({ color, alpha: strength * 0.7, width });
          // The flash gives away guns that stay in the dark.
          for (const shot of shots) {
            const radius = heavy ? 2.6 : 1.4;
            this.above.circle(battle.x + shot.fromX, battle.y + shot.fromY, radius);
          }
          this.above.fill({ color: BLAST_CORE, alpha: strength * 0.8 });
          if (details <= 0) continue;
          for (const shot of shots) {
            // No shield holds the deadly shot.
            if (shot.lethal) continue;
            const facing = Math.atan2(shot.fromY - shot.toY, shot.fromX - shot.toX);
            const radius = heavy ? 14 : 8;
            const [x, y] = [battle.x + shot.toX, battle.y + shot.toY];
            this.above.moveTo(
              x + Math.cos(facing - 0.7) * radius,
              y + Math.sin(facing - 0.7) * radius
            );
            this.above.arc(x, y, radius, facing - 0.7, facing + 0.7);
          }
          this.above.stroke({
            color: FLAME_COLOR,
            alpha: (details * step) / SHOT_STEPS,
            width: 0.8,
          });
        }
      }
    }
    const lethal = frame.shots.filter((shot) => shot.lethal);
    if (lethal.length === 0) return;
    for (const shot of lethal) {
      this.above.moveTo(battle.x + shot.fromX, battle.y + shot.fromY);
      this.above.lineTo(battle.x + shot.toX, battle.y + shot.toY);
    }
    this.above.stroke({ color: BLAST_CORE, alpha: alpha * 0.9, width: Math.max(0.8, 1.2 * line) });
  }

  private drawBlasts({ battle }: BattlePlan, frame: BattleFrame, alpha: number) {
    const line = 1 / this.zoom;
    const sparkle = alpha * fade(this.zoom, SPARK_ZOOM);
    for (const blast of frame.blasts) {
      const [x, y] = [battle.x + blast.x, battle.y + blast.y];
      this.above.circle(x, y, blast.radius);
      this.above.fill({ color: BLAST_COLOR, alpha: alpha * blast.fade * 0.6 });
      this.above.circle(x, y, blast.radius * 0.45);
      this.above.fill({ color: BLAST_CORE, alpha: alpha * blast.fade });
      if (blast.ring > 0) {
        this.above.circle(x, y, blast.ring);
        this.above.stroke({
          color: BLAST_COLOR,
          alpha: alpha * blast.fade ** 2 * 0.7,
          width: Math.max(0.8, line),
        });
      }
      if (sparkle > 0 && blast.sparks.length > 0) {
        for (const spark of blast.sparks) {
          this.above.moveTo(battle.x + spark.fromX, battle.y + spark.fromY);
          this.above.lineTo(battle.x + spark.toX, battle.y + spark.toY);
        }
        this.above.stroke({
          color: BLAST_COLOR,
          alpha: sparkle * blast.fade,
          width: Math.max(0.5, 0.9 * line),
        });
      }
      if (blast.flash > 0) {
        this.above.circle(x, y, blast.ring * 0.5 + 6);
        this.above.fill({ color: 0xffffff, alpha: alpha * blast.flash * 0.85 });
      }
    }
  }

  /** Bombs, loot, and a destroyed station falling apart. */
  private drawAftermath({ battle }: BattlePlan, frame: BattleFrame, alpha: number) {
    const least = 1 / this.zoom;
    for (const [dots, color, radius] of [
      [frame.bombs, BOMB_COLOR, 2.2],
      [frame.cargo, CARGO_COLOR, 1.8],
    ] as const) {
      if (dots.length === 0) continue;
      for (const dot of dots) {
        this.above.circle(battle.x + dot.x, battle.y + dot.y, Math.max(radius, least));
      }
      this.above.fill({ color, alpha });
    }
    if (!battle.stationDestroyed) return;
    // Whoever never saw the station, or watches a replay, gets a stand-in until it falls.
    const broken = frame.stationBreak;
    if (broken === 0) {
      if (this.standing(battle.x, battle.y)) return;
      this.below.circle(battle.x, battle.y, 34);
      this.below.fill({ color: STATION_HULL, alpha });
      this.below.stroke({ color: STATION_COLOR, alpha, width: 2 });
      this.below.circle(battle.x, battle.y, 54);
      this.below.stroke({ color: STATION_COLOR, alpha: alpha * 0.6, width: 2 });
      return;
    }
    for (let piece = 0; piece < RUBBLE; piece += 1) {
      const angle = (piece / RUBBLE) * Math.PI * 2;
      const away = 30 + 70 * Math.sqrt(broken) * (0.6 + 0.4 * ((piece * 7) % 3));
      const turn = angle + broken * (piece % 2 ? 1.5 : -1.5);
      const [x, y] = [battle.x + Math.cos(angle) * away, battle.y + Math.sin(angle) * away];
      this.below.moveTo(x - Math.sin(turn) * 12, y + Math.cos(turn) * 12);
      this.below.lineTo(x + Math.sin(turn) * 12, y - Math.cos(turn) * 12);
    }
    this.below.stroke({ color: STATION_COLOR, alpha: alpha * (1 - broken), width: 7 });
    this.above.circle(battle.x, battle.y, 20 + 110 * Math.sqrt(broken));
    this.above.fill({ color: BLAST_COLOR, alpha: alpha * (1 - broken) * 0.45 });
  }

  /** Zoomed far out: two arrowheads meeting, the same size at every zoom, larger for more ships. */
  private drawSymbol(plan: BattlePlan, alpha: number, now: number | null) {
    const { battle, center } = plan;
    const px = 1 / this.zoom;
    const [x, y] = [battle.x + center.x, battle.y + center.y];
    const size = (1 + Math.min(0.6, plan.ships.length / 120)) * px;
    const beat = now === null ? 0 : Math.sin(now / 250);
    for (const [side, direction] of [
      ['attacker', -1],
      ['defender', 1],
    ] as const) {
      const at = (forward: number) => x + direction * forward * size;
      const tip = 2 - beat;
      this.above.poly([
        at(tip),
        y,
        at(tip + 12),
        y - 8 * size,
        at(tip + 8),
        y,
        at(tip + 12),
        y + 8 * size,
      ]);
      this.above.fill({ color: sideColor(plan, side), alpha });
    }
    const wave = now === null ? 0.3 : (now % 1_500) / 1_500;
    this.above.circle(x, y, (16 + 18 * wave) * size);
    this.above.stroke({ color: 0xffffff, alpha: alpha * 0.5 * (1 - wave), width: 1.5 * px });
  }
}
