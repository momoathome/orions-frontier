/**
 * The small star map visitors try out on the landing page: its state and what a click does. It only
 * tells how the game feels and shares no rules or data with the real map.
 */

export const SECTOR = 200;

export interface Point {
  x: number;
  y: number;
}
export interface Sector {
  col: number;
  row: number;
  known: boolean;
  /** A drone is on its way or an ally is about to share it. */
  busy: boolean;
  /** 1 is hidden, 0 clear. */
  fog: number;
  glow: number;
  rocks: (Point & { image: number; size: number; angle: number; spin: number })[];
}
export interface MapStation extends Point {
  name: string;
  side: 'own' | 'neighbor' | 'ally';
  home: boolean;
  /** Radar reach and size while it grows, 0 to 1. */
  scan: number;
  born: number;
}
export interface Slot extends Point {
  key: string;
  taken: boolean;
}
export interface MapShip extends Point {
  from: Point;
  bend: Point;
  to: Point;
  kind: 'drone' | 'settler' | 'freighter';
  color: string;
  warp: boolean;
  angle: number;
  t: number;
  seconds: number;
  trail: (Point & { at: number })[];
  arrive: (() => void) | undefined;
}
export interface Wave extends Point {
  r: number;
  color: string;
  t: number;
}
export interface MapTarget extends Point {
  key: string;
  kind: 'sector' | 'slot' | 'neighbor';
  /** Sector number or name of the neighbor. */
  name: string;
}
export type MapMessage =
  | 'start'
  | 'drone'
  | 'sector'
  | 'slot'
  | 'neighbor'
  | 'charted'
  | 'settler'
  | 'colony'
  | 'radar'
  | 'pact'
  | 'searching'
  | 'warpOn'
  | 'warpOff';
export type MapMedal = 'into_the_dark' | 'new_horizons' | 'warp_speed';

export const MAP_COLORS = {
  own: '95,214,230',
  ally: '196,181,253',
  neighbor: '147,166,188',
  freighter: '242,189,85',
  slot: '126,224,161',
  frontier: '53,216,255',
  drone: '130,235,250',
  warp: '150,230,255',
} as const;

type Cell = readonly [number, number];
interface Layout {
  cols: number;
  rows: number;
  home: Cell;
  known: readonly Cell[];
  slots: readonly Cell[];
  neighbors: readonly (readonly [number, number, string])[];
  suns: readonly (readonly [number, number, string])[];
  wrecks: readonly Cell[];
}
const WIDE: Layout = {
  cols: 6,
  rows: 3,
  home: [2, 1],
  known: [
    [2, 1],
    [1, 1],
    [2, 2],
  ],
  slots: [
    [1, 1],
    [3, 1],
    [0, 2],
    [4, 2],
    [4, 0],
    [1, 0],
  ],
  neighbors: [
    [2, 2, 'Corvus'],
    [4, 1, 'Tarn'],
    [0, 0, 'Wren'],
  ],
  suns: [
    [3, 0, '255,170,90'],
    [0, 1, '156,196,255'],
    [5, 2, '255,224,138'],
  ],
  wrecks: [
    [3, 2],
    [5, 0],
  ],
};
const NARROW: Layout = {
  cols: 3,
  rows: 4,
  home: [1, 2],
  known: [
    [1, 2],
    [0, 2],
    [1, 3],
  ],
  slots: [
    [0, 2],
    [1, 1],
    [2, 3],
    [0, 0],
  ],
  neighbors: [
    [1, 3, 'Corvus'],
    [2, 1, 'Tarn'],
  ],
  suns: [
    [2, 0, '255,170,90'],
    [0, 1, '156,196,255'],
  ],
  wrecks: [
    [2, 2],
    [0, 3],
  ],
};
const COLONY_NAMES = ['Merlin', 'Osprey', 'Harrier', 'Falcon', 'Heron', 'Egret'];
const SPEED = { drone: 130, settler: 95, freighter: 70 } as const;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const center = (col: number, row: number, dx = 0, dy = 0): Point => ({
  x: (col + 0.5) * SECTOR + dx,
  y: (row + 0.5) * SECTOR + dy,
});
const touches = (a: Sector, b: Sector) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row) === 1;

export interface StarMapEvents {
  onChange: () => void;
  onMessage: (message: MapMessage, name: string) => void;
  onMedal: (medal: MapMedal) => void;
}

export function createStarMap(narrow: boolean, events: StarMapEvents) {
  const layout = narrow ? NARROW : WIDE;
  const { cols, rows } = layout;

  // Always the same sky.
  let seed = 41;
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;

  const home: MapStation = {
    ...center(...layout.home),
    name: 'Kestrel',
    side: 'own',
    home: true,
    scan: 1,
    born: 1,
  };
  const stations: MapStation[] = [
    home,
    ...layout.neighbors.map(([col, row, name], i): MapStation => ({
      ...center(col, row, i % 2 ? -26 : 22, i % 2 ? 18 : -10),
      name,
      side: 'neighbor',
      home: false,
      scan: 0,
      born: 1,
    })),
  ];
  const slots: Slot[] = layout.slots.map(([col, row], i) => ({
    ...center(col, row, i % 2 ? 34 : -30, i % 2 ? -30 : 22),
    key: `slot-${col}-${row}`,
    taken: false,
  }));
  const sectors = Array.from({ length: cols * rows }, (_, i): Sector => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const known = layout.known.some(([c, r]) => c === col && r === row);
    const rocks = Array.from({ length: 4 + Math.floor(random() * 5) }, () => ({
      x: (col + 0.1 + random() * 0.8) * SECTOR,
      y: (row + 0.1 + random() * 0.8) * SECTOR,
      image: Math.floor(random() * 6),
      size: 12 + random() * 20,
      angle: random() * Math.PI * 2,
      spin: (random() - 0.5) * 0.16,
    })).filter((rock) => ![...stations, ...slots].some((place) => distance(place, rock) < 62));
    return { col, row, known, busy: false, fog: known ? 0 : 1, glow: 0, rocks };
  });
  const suns = layout.suns.map(([col, row, color]) => ({ ...center(col, row, -20, -24), color }));
  const wrecks = layout.wrecks.map(([col, row]) => center(col, row, 30, 26));
  const stars = Array.from({ length: narrow ? 150 : 260 }, () => ({
    x: random() * cols * SECTOR,
    y: random() * rows * SECTOR,
    size: 0.5 + random() * 1.1,
    alpha: 0.2 + random() * 0.6,
    phase: random() * Math.PI * 2,
  }));

  let time = 0;
  let warp = false;
  /** The visitor did something; before that nothing may earn a medal. */
  let touched = false;
  let ships: MapShip[] = [];
  let waves: Wave[] = [];
  let reveals: { sector: Sector; wait: number }[] = [];
  let nextFreighter = 1.2;
  let nextPatrol = 2;

  const own = () => stations.filter(({ side }) => side === 'own');
  const allies = () => stations.filter(({ side }) => side === 'ally');
  const nearestOwn = (to: Point) =>
    own().reduce((best, station) => (distance(station, to) < distance(best, to) ? station : best));
  const sectorAt = ({ x, y }: Point) =>
    sectors.find(
      ({ col, row }) => col === Math.floor(x / SECTOR) && row === Math.floor(y / SECTOR)
    );
  const isVisible = (place: Point) => sectorAt(place)?.known ?? false;
  /** Unknown sectors a drone can reach. */
  const frontier = () =>
    sectors.filter(
      (sector) =>
        !sector.known &&
        !sector.busy &&
        sectors.some((other) => other.known && touches(other, sector))
    );
  const freeSlots = () => slots.filter((slot) => !slot.taken && isVisible(slot));
  const neighbors = () => stations.filter(({ side }) => side === 'neighbor');

  const wave = ({ x, y }: Point, r: number, color: string, delay = 0) =>
    waves.push({ x, y, r, color, t: -delay });

  function launch(
    from: Point,
    to: Point,
    kind: MapShip['kind'],
    color: string,
    arrive?: (warped: boolean) => void
  ) {
    const way = distance(from, to);
    const warped = warp;
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const bend = Math.min(60, way * 0.16) * (ships.length % 2 ? 1 : -1);
    if (warped) wave(from, 46, MAP_COLORS.warp);
    ships.push({
      x: from.x,
      y: from.y,
      from: { x: from.x, y: from.y },
      to: { x: to.x, y: to.y },
      bend: {
        x: (from.x + to.x) / 2 + Math.cos(angle + Math.PI / 2) * bend,
        y: (from.y + to.y) / 2 + Math.sin(angle + Math.PI / 2) * bend,
      },
      kind,
      color,
      warp: warped,
      angle,
      t: 0,
      seconds: Math.max(kind === 'freighter' ? 2.4 : 1.5, way / SPEED[kind]) * (warped ? 0.5 : 1),
      trail: [],
      arrive:
        arrive &&
        (() => {
          arrive(warped);
        }),
    });
  }
  function reveal(sector: Sector) {
    if (sector.known) return;
    sector.known = true;
    sector.glow = 1;
  }
  const flewWarp = (warped: boolean) => {
    if (warped && touched) events.onMedal('warp_speed');
  };

  function explore(sector: Sector, message: MapMessage = 'drone') {
    if (sector.known || sector.busy) return;
    touched = true;
    sector.busy = true;
    events.onMessage(message, '');
    const target = center(sector.col, sector.row);
    launch(nearestOwn(target), target, 'drone', MAP_COLORS.drone, (warped) => {
      sector.busy = false;
      reveal(sector);
      wave(target, 150, MAP_COLORS.frontier);
      const neighbor = neighbors().find((station) => sectorAt(station) === sector);
      if (neighbor) events.onMessage('neighbor', neighbor.name);
      else if (slots.some((slot) => !slot.taken && sectorAt(slot) === sector))
        events.onMessage('slot', '');
      else events.onMessage(frontier().length > 0 ? 'sector' : 'charted', '');
      events.onMedal('into_the_dark');
      flewWarp(warped);
      events.onChange();
    });
    events.onChange();
  }

  function colonize(slot: Slot) {
    if (slot.taken) return;
    touched = true;
    slot.taken = true;
    events.onMessage('settler', '');
    launch(nearestOwn(slot), slot, 'settler', MAP_COLORS.slot, (warped) => {
      const name = COLONY_NAMES[own().length - 1] ?? 'Colony';
      stations.push({ x: slot.x, y: slot.y, name, side: 'own', home: false, scan: 0, born: 0 });
      wave(slot, 120, MAP_COLORS.slot);
      wave(slot, 190, MAP_COLORS.own, 0.15);
      events.onMessage('colony', name);
      events.onMedal('new_horizons');
      flewWarp(warped);
      events.onChange();
    });
    events.onChange();
  }

  function befriend(station: MapStation) {
    if (station.side !== 'neighbor') return;
    touched = true;
    station.side = 'ally';
    wave(station, 130, MAP_COLORS.ally);
    const at = sectorAt(station);
    const shared = sectors.filter((sector) => !sector.known && at && touches(sector, at));
    shared.forEach((sector, i) => {
      sector.busy = true;
      reveals.push({ sector, wait: 0.5 + i * 0.26 });
    });
    events.onMessage(shared.length > 0 ? 'radar' : 'pact', station.name);
    events.onChange();
  }

  const targets = (): MapTarget[] => [
    ...frontier().map(({ col, row }) => ({
      ...center(col, row),
      key: `sector-${col}-${row}`,
      kind: 'sector' as const,
      name: `${col + 1}-${row + 1}`,
    })),
    ...freeSlots().map(({ x, y, key }) => ({ x, y, key, kind: 'slot' as const, name: '' })),
    ...neighbors()
      .filter(isVisible)
      .map(({ x, y, name }) => ({
        x,
        y,
        key: `neighbor-${name}`,
        kind: 'neighbor' as const,
        name,
      })),
  ];

  function choose(target: MapTarget) {
    const sector = target.kind === 'sector' ? sectorAt(target) : undefined;
    const slot = slots.find(({ key }) => key === target.key);
    const station = neighbors().find(({ name }) => name === target.name);
    if (sector) explore(sector);
    else if (slot) colonize(slot);
    else if (station) befriend(station);
  }

  /** The buttons below the map pick the next sensible target themselves. */
  function expand() {
    const [slot] = freeSlots();
    const [sector] = frontier();
    if (slot) colonize(slot);
    else if (sector) explore(sector);
  }
  function ally() {
    const met = neighbors().find(isVisible);
    if (met) {
      befriend(met);
      return;
    }
    const [hidden] = neighbors();
    if (!hidden) return;
    const [closest] = frontier().sort(
      (a, b) => distance(center(a.col, a.row), hidden) - distance(center(b.col, b.row), hidden)
    );
    if (closest) explore(closest, 'searching');
  }
  function toggleWarp() {
    touched = true;
    warp = !warp;
    events.onMessage(warp ? 'warpOn' : 'warpOff', '');
    if (warp) {
      for (const station of own()) wave(station, 90, MAP_COLORS.freighter);
      nextFreighter = 0;
    }
    events.onChange();
  }

  /** Once, before the visitor touches anything: shows that there is something in the fog. */
  function introduce() {
    const sector = frontier().at(-1);
    if (touched || !sector) return;
    sector.busy = true;
    const target = center(sector.col, sector.row);
    launch(nearestOwn(target), target, 'drone', MAP_COLORS.drone, () => {
      sector.busy = false;
      reveal(sector);
      wave(target, 150, MAP_COLORS.frontier);
      events.onChange();
    });
    events.onChange();
  }

  function traffic(dt: number) {
    nextFreighter -= dt;
    if (nextFreighter < 0) {
      nextFreighter = warp ? 1.3 : 2.4;
      const colonies = own().filter((station) => !station.home);
      const colony = colonies[Math.floor(Math.random() * colonies.length)];
      if (colony) {
        const [from, to] = Math.random() < 0.5 ? [home, colony] : [colony, home];
        launch(from, to, 'freighter', MAP_COLORS.freighter, flewWarp);
      } else {
        const rock = sectorAt(home)?.rocks[0];
        if (rock)
          launch(home, rock, 'freighter', MAP_COLORS.freighter, (warped) => {
            flewWarp(warped);
            launch(rock, home, 'freighter', MAP_COLORS.freighter);
          });
      }
    }
    nextPatrol -= dt;
    if (nextPatrol < 0) {
      nextPatrol = 3.2;
      const friends = allies();
      const friend = friends[Math.floor(Math.random() * friends.length)];
      if (!friend) return;
      const to = nearestOwn(friend);
      for (const d of [-9, 9]) {
        launch(
          { x: friend.x + d, y: friend.y + d },
          { x: to.x + d, y: to.y + d },
          'freighter',
          MAP_COLORS.ally
        );
      }
    }
  }

  function step(dt: number) {
    time += dt;
    for (const sector of sectors) {
      if (sector.known) sector.fog = Math.max(0, sector.fog - dt * 1.1);
      sector.glow = Math.max(0, sector.glow - dt * 0.6);
    }
    for (const station of stations) {
      station.born = Math.min(1, station.born + dt * 1.4);
      if (station.side !== 'neighbor') station.scan = Math.min(1, station.scan + dt * 0.8);
    }
    const due = reveals.filter((item) => (item.wait -= dt) <= 0);
    if (due.length > 0) {
      reveals = reveals.filter((item) => !due.includes(item));
      for (const { sector } of due) {
        sector.busy = false;
        reveal(sector);
      }
      events.onChange();
    }
    traffic(dt);

    for (const ship of ships) {
      ship.t = Math.min(1, ship.t + dt / ship.seconds);
      const { t, from, bend, to } = ship;
      const q = ship.warp ? t * t * (3 - 2 * t) : t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
      const u = 1 - q;
      const x = u * u * from.x + 2 * u * q * bend.x + q * q * to.x;
      const y = u * u * from.y + 2 * u * q * bend.y + q * q * to.y;
      if (Math.hypot(x - ship.x, y - ship.y) > 0.02) {
        ship.angle = Math.atan2(y - ship.y, x - ship.x);
      }
      ship.x = x;
      ship.y = y;
      ship.trail.push({ x, y, at: time });
      while (ship.trail[1] && time - (ship.trail[0]?.at ?? time) > trailSeconds(ship)) {
        ship.trail.shift();
      }
    }
    const arrived = ships.filter(({ t }) => t >= 1);
    ships = ships.filter(({ t }) => t < 1);
    for (const ship of arrived) ship.arrive?.();

    for (const item of waves) item.t += dt / 1.1;
    waves = waves.filter(({ t }) => t < 1);
  }

  /** Without motion: jumps to the result of what the visitor just ordered. */
  function finish() {
    const pending = () =>
      reveals.length > 0 ||
      ships.some(({ kind }) => kind !== 'freighter') ||
      sectors.some(({ known, fog, glow }) => known && (fog > 0 || glow > 0));
    // At least 3 s, so a freighter lands too: warp has to be flown once to count.
    for (let i = 0; i < 100 && (pending() || i < 30); i++) step(0.1);
    ships = [];
    waves = [];
  }

  return {
    width: cols * SECTOR,
    height: rows * SECTOR,
    cols,
    rows,
    sectors,
    stations,
    slots,
    suns,
    wrecks,
    stars,
    home,
    get time() {
      return time;
    },
    get warp() {
      return warp;
    },
    get ships() {
      return ships;
    },
    get waves() {
      return waves;
    },
    frontier,
    freeSlots,
    nearestOwn,
    targets,
    choose,
    expand,
    ally,
    toggleWarp,
    introduce,
    step,
    finish,
    tally: () => ({
      sectors: sectors.filter(({ known }) => known).length,
      colonies: own().length - 1,
      allies: allies().length,
    }),
    /** Whether the expand and ally buttons still have something to do. */
    canExpand: () =>
      freeSlots().length > 0 || frontier().length > 0 || sectors.some(({ busy }) => busy),
    canAlly: () => neighbors().length > 0,
  };
}
export type StarMap = ReturnType<typeof createStarMap>;

export const trailSeconds = ({ warp }: MapShip) => (warp ? 0.75 : 1);
