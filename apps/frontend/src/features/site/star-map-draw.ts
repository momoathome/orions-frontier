import {
  MAP_COLORS,
  SECTOR,
  trailSeconds,
  type MapShip,
  type MapStation,
  type Point,
  type Sector,
  type StarMap,
} from './star-map.js';

/** What the pointer or the keyboard is on: one target, or everything one button below would do. */
export interface Highlight {
  target: string | null;
  action: 'expand' | 'ally' | 'research' | null;
}

/** Fog is painted this coarse and scaled up, which makes its edges soft. */
const FOG_CELLS = 6;

export function createStarMapPainter(canvas: HTMLCanvasElement, map: StarMap, onImage: () => void) {
  const context = canvas.getContext('2d');
  const fog = document.createElement('canvas');
  fog.width = map.cols * FOG_CELLS;
  fog.height = map.rows * FOG_CELLS;
  const fogContext = fog.getContext('2d');
  if (!context || !fogContext) return () => undefined;
  const g = context;
  const { width, height } = map;
  const rocks = [1, 2, 3, 4, 5, 6].map((n) => {
    const image = new Image();
    image.onload = onImage;
    image.src = `/assets/map/asteroid${n}.webp`;
    return image;
  });

  function glow({ x, y }: Point, r: number, color: string, alpha: number) {
    const gradient = g.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, `rgba(${color},${alpha})`);
    gradient.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = gradient;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function ring({ x, y }: Point, r: number) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
  }
  function line(from: Point, to: Point) {
    g.beginPath();
    g.moveTo(from.x, from.y);
    g.lineTo(to.x, to.y);
    g.stroke();
  }

  function drawSky() {
    g.fillStyle = '#070b14';
    g.fillRect(0, 0, width, height);
    glow({ x: width * 0.3, y: height * 0.6 }, height * 0.8, '30,60,110', 0.35);
    glow({ x: width * 0.75, y: height * 0.25 }, height * 0.7, '90,50,40', 0.22);
    for (const { x, y, size, alpha, phase } of map.stars) {
      g.fillStyle = `rgba(220,232,255,${alpha * (0.7 + 0.3 * Math.sin(map.time * 1.3 + phase))})`;
      g.fillRect(x, y, size, size);
    }
    g.strokeStyle = 'rgba(95,130,170,.13)';
    g.lineWidth = 1;
    for (let i = 1; i < map.cols; i++) line({ x: i * SECTOR, y: 0 }, { x: i * SECTOR, y: height });
    for (let i = 1; i < map.rows; i++) line({ x: 0, y: i * SECTOR }, { x: width, y: i * SECTOR });

    g.globalCompositeOperation = 'lighter';
    for (const sun of map.suns) {
      glow(sun, 150, sun.color, 0.2);
      glow(sun, 46 + 2 * Math.sin(map.time), sun.color, 0.8);
      glow(sun, 22, '255,255,255', 0.95);
    }
    g.globalCompositeOperation = 'source-over';
  }

  function drawRocks() {
    for (const sector of map.sectors) {
      if (sector.fog >= 1) continue;
      for (const { x, y, image, size, angle, spin } of sector.rocks) {
        const picture = rocks[image];
        if (!picture?.naturalWidth) continue;
        g.save();
        g.translate(x, y);
        g.rotate(angle + map.time * spin);
        g.drawImage(picture, -size / 2, -size / 2, size, size);
        g.restore();
      }
    }
    g.fillStyle = '#4a4358';
    g.strokeStyle = '#c27cff';
    g.lineWidth = 1.2;
    for (const wreck of map.wrecks) {
      for (const [x, y, angle] of [
        [-15, 0, 0.1],
        [13, 5, -0.2],
      ] as const) {
        g.save();
        g.translate(wreck.x, wreck.y);
        g.rotate(0.5 + map.time * 0.02);
        g.translate(x, y);
        g.rotate(angle);
        g.beginPath();
        g.moveTo(-11, -6);
        g.lineTo(9, -7);
        g.lineTo(5, 0);
        g.lineTo(11, 6);
        g.lineTo(-10, 6);
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();
      }
    }
  }

  function drawRadarAndRoutes() {
    for (const station of map.stations) {
      if (station.side === 'neighbor') continue;
      const color = MAP_COLORS[station.side];
      const reach = (station.home ? 175 : 135) * (1 - (1 - station.scan) ** 3);
      glow(station, reach, color, 0.1);
      g.lineWidth = 1;
      g.strokeStyle = `rgba(${color},.34)`;
      g.setLineDash([3, 7]);
      g.lineDashOffset = -map.time * 5;
      ring(station, reach);
      g.stroke();
    }
    g.setLineDash([6, 7]);
    g.lineDashOffset = -map.time * 16;
    g.lineWidth = 1.5;
    for (const station of map.stations) {
      if (station.home || station.side === 'neighbor') continue;
      const mine = station.side === 'own';
      g.strokeStyle = `rgba(${mine ? MAP_COLORS.freighter : MAP_COLORS.ally},.4)`;
      line(mine ? map.home : map.nearestOwn(station), station);
    }
    g.setLineDash([]);
  }

  function drawTargets({ target, action }: Highlight) {
    for (const slot of map.slots) {
      if (slot.taken) continue;
      const lit = target === slot.key || action === 'expand';
      const pulse = 0.5 + 0.5 * Math.sin(map.time * 2.6);
      g.strokeStyle = `rgba(${MAP_COLORS.slot},${lit ? 1 : 0.5 + 0.35 * pulse})`;
      g.fillStyle = `rgba(${MAP_COLORS.slot},${lit ? 0.2 : 0.06})`;
      g.lineWidth = lit ? 3 : 2;
      ring(slot, (lit ? 31 : 27) + pulse * 2);
      g.fill();
      g.stroke();
      line({ x: slot.x - 7, y: slot.y }, { x: slot.x + 7, y: slot.y });
      line({ x: slot.x, y: slot.y - 7 }, { x: slot.x, y: slot.y + 7 });
    }
    for (const station of map.stations) {
      if (station.side !== 'neighbor') continue;
      if (action !== 'ally' && target !== `neighbor-${station.name}`) continue;
      g.strokeStyle = `rgba(${MAP_COLORS.ally},.95)`;
      g.lineWidth = 2.5;
      ring(station, 40 + 3 * Math.sin(map.time * 5));
      g.stroke();
    }
  }

  function drawStation(station: MapStation) {
    const color = MAP_COLORS[station.side];
    const grown = station.born < 1 ? 0.3 + 0.7 * (1 - (1 - station.born) ** 3) : 1;
    const size = (station.home ? 1.12 : 0.9) * grown;
    glow(station, 70 * size, color, 0.2);
    g.save();
    g.translate(station.x, station.y);
    g.scale(size, size);
    g.rotate(map.time * 0.05 + (station.x % 6));
    g.lineWidth = 1.4;
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * Math.PI) / 3);
      g.fillStyle = '#293746';
      g.fillRect(10, -2.5, 14, 5);
      g.fillStyle = i % 2 ? '#344454' : '#4a5c6e';
      g.strokeStyle = '#8a9aab';
      g.beginPath();
      g.rect(20, -6.5, 10, 13);
      g.fill();
      g.stroke();
      g.fillStyle = `rgba(${color},${0.55 + 0.45 * Math.sin(map.time * 2 + i)})`;
      g.fillRect(27, -2, 2, 4);
      g.restore();
    }
    g.strokeStyle = '#5d6d7e';
    g.lineWidth = 3;
    ring({ x: 0, y: 0 }, 20);
    g.stroke();
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      g.lineTo(Math.cos((i * Math.PI) / 3) * 13, Math.sin((i * Math.PI) / 3) * 13);
    }
    g.closePath();
    g.fillStyle = '#18222e';
    g.fill();
    g.strokeStyle = '#93a3b3';
    g.lineWidth = 1.6;
    g.stroke();
    g.restore();
    glow(station, 15 * size, color, 0.95);

    g.font = "600 13px 'Inter Variable', sans-serif";
    g.textAlign = 'center';
    g.fillStyle = `rgb(${color})`;
    g.shadowColor = '#000';
    g.shadowBlur = 5;
    g.fillText(station.name, station.x, station.y + 50 * size);
    g.shadowBlur = 0;
  }

  function drawFrontier(sector: Sector, center: Point, lit: boolean) {
    const pulse = 0.5 + 0.5 * Math.sin(map.time * 2 + sector.col + sector.row);
    if (lit) glow(center, 130, MAP_COLORS.frontier, 0.26);
    g.strokeStyle = `rgba(${MAP_COLORS.frontier},${lit ? 0.95 : 0.28 + 0.2 * pulse})`;
    g.lineWidth = lit ? 2 : 1.4;
    const edge = lit ? 74 : 80;
    g.beginPath();
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      g.moveTo(center.x + a * edge, center.y + b * (edge - 16));
      g.lineTo(center.x + a * edge, center.y + b * edge);
      g.lineTo(center.x + a * (edge - 16), center.y + b * edge);
    }
    g.stroke();
  }

  function drawFog({ target, action }: Highlight, mask: CanvasRenderingContext2D) {
    mask.clearRect(0, 0, fog.width, fog.height);
    for (const { col, row, fog: density } of map.sectors) {
      if (density <= 0) continue;
      mask.fillStyle = `rgba(3,6,12,${0.95 * density})`;
      mask.fillRect(col * FOG_CELLS, row * FOG_CELLS, FOG_CELLS, FOG_CELLS);
    }
    g.imageSmoothingQuality = 'high';
    g.drawImage(fog, 0, 0, width, height);

    const reachable = new Set(map.frontier());
    const exploreNext = action === 'expand' && map.freeSlots().length === 0;
    for (const sector of map.sectors) {
      const { col, row } = sector;
      const center = { x: (col + 0.5) * SECTOR, y: (row + 0.5) * SECTOR };
      if (sector.fog > 0) {
        for (const i of [0, 1]) {
          const drift = {
            x: center.x + Math.sin(map.time * 0.16 + col * 2 + i * 3) * 46,
            y: center.y + Math.cos(map.time * 0.13 + row * 3 + i * 2) * 36,
          };
          glow(drift, 105, '70,105,150', 0.085 * sector.fog);
        }
      }
      if (reachable.has(sector) || sector.busy) {
        drawFrontier(
          sector,
          center,
          sector.busy || exploreNext || target === `sector-${col}-${row}`
        );
      }
      if (sector.glow > 0) {
        g.strokeStyle = `rgba(${MAP_COLORS.frontier},${sector.glow})`;
        g.lineWidth = 2;
        g.strokeRect(col * SECTOR + 3, row * SECTOR + 3, SECTOR - 6, SECTOR - 6);
        glow(center, 150, MAP_COLORS.frontier, 0.25 * sector.glow);
      }
    }
  }

  function drawShip(ship: MapShip) {
    const size = { settler: 1.7, drone: 1.15, freighter: 0.8 }[ship.kind];
    const trailColor = ship.warp ? MAP_COLORS.warp : ship.color;
    g.lineCap = 'round';
    ship.trail.forEach((to, i) => {
      const from = ship.trail[i - 1];
      const fresh = 1 - (map.time - to.at) / trailSeconds(ship);
      if (!from || fresh <= 0) return;
      g.strokeStyle = `rgba(${trailColor},${fresh * (ship.warp ? 0.85 : 0.5)})`;
      g.lineWidth = (ship.warp ? 5 : 3) * size * fresh + 0.4;
      line(from, to);
    });
    glow(ship, 20 * size, ship.color, 0.55);
    g.save();
    g.translate(ship.x, ship.y);
    g.rotate(ship.angle);
    g.scale(size, size);
    g.fillStyle = `rgb(${ship.color})`;
    g.beginPath();
    g.moveTo(9, 0);
    g.lineTo(-6, -5.5);
    g.lineTo(-3, 0);
    g.lineTo(-6, 5.5);
    g.closePath();
    g.fill();
    g.restore();
  }

  return (highlight: Highlight) => {
    if (!canvas.width) return;
    const scale = canvas.width / width;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    drawSky();
    drawRocks();
    drawRadarAndRoutes();
    drawTargets(highlight);
    map.stations.forEach(drawStation);
    drawFog(highlight, fogContext);
    g.globalCompositeOperation = 'lighter';
    map.ships.forEach(drawShip);
    for (const wave of map.waves) {
      if (wave.t <= 0) continue;
      const left = 1 - wave.t;
      g.strokeStyle = `rgba(${wave.color},${left * 0.9})`;
      g.lineWidth = 5 * left + 0.5;
      ring(wave, wave.r * (1 - left ** 3));
      g.stroke();
      glow(wave, wave.r * 0.6, wave.color, left * 0.4);
    }
    g.globalCompositeOperation = 'source-over';
  };
}
