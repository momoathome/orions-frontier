/** Moles that fly between the hangar and the rocks of the landing page's scene. */

type Point = readonly [number, number];
export type FleetResource = 'carbon' | 'titanium';

interface Rock {
  resource: FleetResource;
  x: number;
  y: number;
  r: number;
}
interface Ship {
  rock: Rock;
  phase: 'out' | 'mine' | 'back';
  /** Progress of the phase, 0 to 1. */
  t: number;
  distance: number;
  stop: Point;
  curveOut: Point;
  curveBack: Point;
  trail: { x: number; y: number; at: number }[];
  x: number;
  y: number;
  angle: number;
  facesLeft: boolean;
  hit: Point;
}
type Effect = { t: number; seconds: number } & (
  | { kind: 'spark'; x: number; y: number; vx: number; vy: number }
  | { kind: 'delivery'; resource: FleetResource }
  | { kind: 'shot' }
  | { kind: 'blast' }
);

// Everything below is in pixels of the 2400 × 1350 scene.
const SCENE_WIDTH = 2_400;
const HANGAR: Point = [668, 838];
const ROCKS: readonly Rock[] = [
  { resource: 'carbon', x: 540, y: 1_212, r: 66 },
  { resource: 'titanium', x: 190, y: 1_035, r: 52 },
  { resource: 'titanium', x: 160, y: 893, r: 40 },
  { resource: 'carbon', x: 138, y: 650, r: 30 },
  { resource: 'carbon', x: 805, y: 1_203, r: 42 },
];
const SEND_ORDER = [1, 3, 0, 2, 4];
const MAX_SHIPS = 3;
const TRAIL_SECONDS = 1.5;

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
/** Ships further up in the picture are further away. */
const scaleAt = (y: number) => 0.42 + Math.max(0, Math.min(1, (y - 560) / 640)) * 0.72;
const curve = (a: Point, c: Point, b: Point, t: number): Point => {
  const u = 1 - t;
  return [
    u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
    u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
  ];
};

export interface MinerFleetOptions {
  paused: () => boolean;
  onDelivery: (resource: FleetResource) => void;
  onShips: (count: number) => void;
}

/** Starts the scene on the canvas; the returned function ends it. */
export function startMinerFleet(canvas: HTMLCanvasElement, options: MinerFleetOptions): () => void {
  const context = canvas.getContext('2d');
  if (!context) return () => undefined;
  const g = context;
  const sprite = new Image();
  sprite.src = '/assets/pages/home-miner.webp';

  let ships: Ship[] = [];
  let effects: Effect[] = [];
  let time = 0;
  let nextShip = 0.2;
  let nextSkirmish = 1;
  let sent = 2;
  let scale = 0;

  function send(rock: Rock | undefined, phase: Ship['phase'] = 'out', t = 0) {
    if (!rock) return;
    const angle = Math.atan2(HANGAR[1] - rock.y, HANGAR[0] - rock.x);
    const stop: Point = [
      rock.x + Math.cos(angle) * (rock.r + 62),
      rock.y + Math.sin(angle) * (rock.r + 62) - 14,
    ];
    const middle: Point = [(HANGAR[0] + stop[0]) / 2, (HANGAR[1] + stop[1]) / 2];
    const distance = Math.hypot(HANGAR[0] - stop[0], HANGAR[1] - stop[1]);
    ships.push({
      rock,
      phase,
      t,
      distance,
      stop,
      curveOut: [middle[0] - 40, middle[1] - distance * 0.22],
      curveBack: [middle[0] + 20, middle[1] + distance * 0.2],
      trail: [],
      x: HANGAR[0],
      y: HANGAR[1],
      angle: 0,
      facesLeft: true,
      hit: [rock.x, rock.y],
    });
    options.onShips(ships.length);
  }

  function position(ship: Ship): Point {
    if (ship.phase === 'out') return curve(HANGAR, ship.curveOut, ship.stop, ease(ship.t));
    if (ship.phase === 'back') return curve(ship.stop, ship.curveBack, HANGAR, ease(ship.t));
    return [ship.stop[0] + Math.sin(time * 1.7) * 3, ship.stop[1] + Math.cos(time * 2.1) * 3];
  }

  /** True when the ship is home again. */
  function fly(ship: Ship, dt: number): boolean {
    ship.t += dt / (ship.phase === 'mine' ? 2.6 : 1.6 + ship.distance / 190);
    if (ship.t >= 1) {
      if (ship.phase === 'back') return true;
      ship.t = 0;
      ship.phase = ship.phase === 'out' ? 'mine' : 'back';
    }
    const [x, y] = position(ship);
    if (ship.phase !== 'mine' && Math.hypot(x - ship.x, y - ship.y) > 0.05) {
      ship.angle = Math.atan2(y - ship.y, x - ship.x);
    }
    ship.x = x;
    ship.y = y;
    ship.facesLeft = ship.phase === 'out' || (ship.phase === 'mine' && ship.rock.x < ship.stop[0]);
    ship.trail.push({ x, y, at: time });
    while (ship.trail[0] && time - ship.trail[0].at > TRAIL_SECONDS) ship.trail.shift();

    if (ship.phase === 'mine') {
      const { rock } = ship;
      const sweep = Math.sin(time * 2.2) * rock.r * 0.35;
      const dx = rock.x - x;
      const dy = rock.y - y;
      const d = Math.hypot(dx, dy);
      ship.hit = [
        rock.x - (dx / d) * rock.r * 0.45 - (dy / d) * sweep,
        rock.y - (dy / d) * rock.r * 0.45 + (dx / d) * sweep,
      ];
      if (Math.random() < dt * 26) {
        const a = Math.random() * Math.PI * 2;
        effects.push({
          kind: 'spark',
          x: ship.hit[0],
          y: ship.hit[1],
          vx: Math.cos(a) * 70,
          vy: Math.sin(a) * 70,
          t: 0,
          seconds: 0.7,
        });
      }
    }
    return false;
  }

  function step(dt: number) {
    time += dt;
    nextShip -= dt;
    if (nextShip <= 0 && ships.length < MAX_SHIPS) {
      nextShip = 2.2;
      const rock = ROCKS[SEND_ORDER[sent++ % SEND_ORDER.length] ?? 0];
      if (!ships.some((ship) => ship.rock === rock)) send(rock);
    }

    const home = ships.filter((ship) => fly(ship, dt));
    if (home.length > 0) {
      ships = ships.filter((ship) => !home.includes(ship));
      for (const { rock } of home) {
        effects.push({ kind: 'delivery', resource: rock.resource, t: 0, seconds: 1.8 });
        options.onDelivery(rock.resource);
      }
      options.onShips(ships.length);
    }

    // The skirmish at the top left of the picture.
    nextSkirmish -= dt;
    if (nextSkirmish < 0) {
      nextSkirmish = 1.6 + Math.random() * 2.6;
      for (const delay of [0, 0.12, 0.24]) {
        effects.push({ kind: 'shot', t: -delay, seconds: 0.45 });
      }
      effects.push({ kind: 'blast', t: -0.55, seconds: 0.7 });
    }
    for (const effect of effects) {
      effect.t += dt / effect.seconds;
      if (effect.kind === 'spark') {
        effect.x += effect.vx * dt;
        effect.y += effect.vy * dt;
      }
    }
    effects = effects.filter(({ t }) => t < 1);
  }

  function glow(x: number, y: number, r: number, color: string, alpha: number) {
    const gradient = g.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, `rgba(${color},${alpha})`);
    gradient.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = gradient;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function drawTrail({ trail, y }: Ship) {
    const size = scaleAt(y);
    g.lineCap = 'round';
    for (const offset of [-7, 7]) {
      trail.forEach((to, i) => {
        const from = trail[i - 1];
        const fresh = 1 - (time - to.at) / TRAIL_SECONDS;
        if (!from || fresh <= 0) return;
        g.strokeStyle = `rgba(255,165,70,${fresh * fresh * 0.6})`;
        g.lineWidth = 5 * size * fresh + 1;
        g.beginPath();
        g.moveTo(from.x, from.y + (offset + 6) * size);
        g.lineTo(to.x, to.y + (offset + 6) * size);
        g.stroke();
      });
    }
  }

  function drawBeam({ rock, x, y, hit }: Ship) {
    const dx = rock.x - x;
    const dy = rock.y - y;
    const reach = (30 * scaleAt(y)) / Math.hypot(dx, dy);
    const flicker = 0.65 + 0.35 * Math.sin(time * 31);
    for (const [width, alpha] of [
      [10, 0.18],
      [3, 0.9],
    ] as const) {
      g.strokeStyle = `rgba(255,140,60,${alpha * flicker})`;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(x + dx * reach, y + dy * reach);
      g.lineTo(hit[0], hit[1]);
      g.stroke();
    }
    glow(hit[0], hit[1], 46, '255,150,70', 0.7 * flicker);
  }

  function drawShip(ship: Ship) {
    if (!sprite.complete || sprite.naturalWidth === 0) return;
    // It fades and shrinks into the hangar.
    const way = ship.phase === 'out' ? ship.t : ship.phase === 'back' ? 1 - ship.t : 1;
    const near = Math.min(1, way / 0.22);
    const size = scaleAt(ship.y) * (0.45 + 0.55 * near);
    g.save();
    g.globalAlpha = Math.min(1, near * 1.8);
    g.translate(ship.x, ship.y);
    const mining = ship.phase === 'mine';
    if (ship.facesLeft) {
      const turn = ship.angle - Math.PI;
      g.rotate(clamp(mining ? 0 : Math.atan2(Math.sin(turn), Math.cos(turn)), 0.5) - 0.28);
      g.scale(-size, size);
    } else {
      g.rotate(clamp(mining ? 0 : ship.angle, 0.5) + 0.28);
      g.scale(size, size);
    }
    g.drawImage(sprite, -86, -58);
    if (!mining) {
      g.globalCompositeOperation = 'lighter';
      glow(-74, 12, 30, '170,210,255', 0.75);
      glow(-50, 34, 30, '170,210,255', 0.75);
    }
    g.restore();
  }

  function drawDelivery(resource: FleetResource, t: number) {
    // At least 15 px on the screen, however small the scene is.
    const size = Math.max(30, (15 * Math.min(devicePixelRatio, 2)) / scale);
    g.font = `600 ${size}px 'Inter Variable', sans-serif`;
    g.textAlign = 'center';
    g.fillStyle = `rgba(242,189,85,${Math.min(1, (1 - t) * 2)})`;
    g.shadowColor = '#000';
    g.shadowBlur = 8;
    g.fillText(
      `+100 ${resource === 'carbon' ? 'Carbon' : 'Titanium'}`,
      HANGAR[0],
      HANGAR[1] - 40 - t * 60
    );
    g.shadowBlur = 0;
  }

  function draw() {
    if (!scale) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(scale, 0, 0, scale, 0, 0);

    g.globalCompositeOperation = 'lighter';
    // Sun, the two antenna lights and the hangar.
    glow(116, 467, 150, '255,190,90', 0.16 + 0.05 * Math.sin(time * 0.9));
    if (time % 2.4 < 0.35) glow(651, 230, 20, '255,70,50', 0.9);
    if ((time + 1.1) % 2.4 < 0.35) glow(895, 272, 20, '255,70,50', 0.9);
    glow(690, 800, 130, '255,180,90', 0.07 + 0.05 * Math.sin(time * 2));
    for (const ship of ships) {
      drawTrail(ship);
      if (ship.phase === 'mine') drawBeam(ship);
    }

    g.globalCompositeOperation = 'source-over';
    for (const ship of [...ships].sort((a, b) => a.y - b.y)) drawShip(ship);

    for (const effect of effects) {
      if (effect.t < 0) continue;
      const left = 1 - effect.t;
      g.globalCompositeOperation = effect.kind === 'delivery' ? 'source-over' : 'lighter';
      if (effect.kind === 'spark') {
        g.fillStyle = `rgba(255,190,110,${left})`;
        g.fillRect(effect.x, effect.y, 4, 4);
      } else if (effect.kind === 'shot') {
        g.strokeStyle = 'rgba(255,170,90,.95)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(388 + effect.t * 128, 334 + effect.t * 6);
        g.lineTo(408 + effect.t * 128, 335 + effect.t * 6);
        g.stroke();
      } else if (effect.kind === 'blast') {
        glow(525, 340, 60 * (0.5 + effect.t), '255,150,70', left);
      } else {
        drawDelivery(effect.resource, effect.t);
      }
    }
  }

  // Already under way when the page opens.
  send(ROCKS[1], 'out', 0.55);
  send(ROCKS[0], 'out', 0.2);
  send(ROCKS[3], 'back', 0.35);

  const resize = new ResizeObserver(() => {
    const density = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.clientWidth * density;
    canvas.height = canvas.clientHeight * density;
    scale = canvas.width / SCENE_WIDTH;
    draw();
  });
  resize.observe(canvas);
  let visible = true;
  const visibility = new IntersectionObserver((entries) => {
    visible = entries.at(-1)?.isIntersecting ?? false;
  });
  visibility.observe(canvas);

  let last = performance.now();
  let frame = requestAnimationFrame(function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1_000);
    last = now;
    if (visible && !options.paused()) {
      step(dt);
      draw();
    }
    frame = requestAnimationFrame(loop);
  });
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    visibility.disconnect();
  };
}
