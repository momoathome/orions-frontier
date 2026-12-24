import { useAllianceStore } from '../../alliance/index.js';
import { Container, Text } from 'pixi.js';
import type { VisibleStation } from '@orions-frontier/shared';
import type { ChunkKey } from './ChunkStreamer.js';
import { createStationVisual, stationVisualRadius, type StationVisual } from './StationVisual.js';

/** Below this zoom only own and hovered stations keep their name. */
const LABEL_MIN_ZOOM = 0.15;
const LABEL_COLORS = {
  own: 0x67d8ef,
  ally: 0xc4b5fd,
  pact: 0x86efac,
  nap: 0xfde68a,
  war: 0xf87171,
  bot: 0x8193ab,
  player: 0xb9c4d2,
} as const;

export class StationLayer {
  readonly container = new Container();
  private chunks = new Map<ChunkKey, Container>();
  private stationsByChunk = new Map<ChunkKey, VisibleStation[]>();
  private visualsByChunk = new Map<ChunkKey, StationVisual[]>();
  private labelsByChunk = new Map<ChunkKey, Text[]>();
  /** Stations a reloaded chunk no longer lists, in case their last battle still plays. */
  private gone: { key: ChunkKey; station: VisibleStation }[] = [];
  private activeStationId: string | null = null;
  private hoveredStationId: string | null = null;

  setHoveredStationId(stationId: string | null): void {
    this.hoveredStationId = stationId;
  }

  setActiveStationId(stationId: string | null): void {
    this.activeStationId = stationId;
  }

  addChunk(key: ChunkKey, stations: VisibleStation[]): void {
    const vanished = (this.stationsByChunk.get(key) ?? []).filter(
      (old) => !stations.some((station) => station.id === old.id)
    );
    this.gone.push(...vanished.map((station) => ({ key, station })));
    this.removeChunk(key);
    const chunk = new Container();
    // No cullArea: labels grow when zoomed out, so Pixi measures the real bounds.
    chunk.cullable = true;
    this.stationsByChunk.set(key, []);
    this.visualsByChunk.set(key, []);
    this.labelsByChunk.set(key, []);
    this.chunks.set(key, chunk);
    for (const station of stations) {
      if (station.id !== this.activeStationId) this.addStation(key, station);
    }
    this.container.addChild(chunk);
  }

  private addStation(key: ChunkKey, station: VisibleStation): void {
    const chunk = this.chunks.get(key);
    if (!chunk) return;
    const visual = createStationVisual(station);
    // Unscanned stations use a placeholder profile; dim them so they read as distant contacts.
    if (!station.scanned) visual.container.alpha = 0.45;
    this.stationsByChunk.get(key)?.push(station);
    this.visualsByChunk.get(key)?.push(visual);
    chunk.addChild(visual.container);

    const alliance = useAllianceStore();
    const ownTag = alliance.state.mine?.alliance?.tag;
    const allied = !station.isOwn && !!ownTag && station.allianceTag === ownTag;
    const relation = station.isOwn || allied ? null : alliance.relationTo(station.allianceTag);
    const prefix = station.isOwn
      ? '[OWN] '
      : station.ownerType === 'bot'
        ? '[BOT] '
        : station.allianceTag
          ? `[${station.allianceTag}] `
          : '';
    const label = new Text({
      text: `${prefix}${station.name}`,
      style: {
        fontFamily: 'monospace',
        fontSize: 10,
        fill: station.isOwn
          ? LABEL_COLORS.own
          : allied
            ? LABEL_COLORS.ally
            : relation === 'ally'
              ? LABEL_COLORS.pact
              : relation
                ? LABEL_COLORS[relation]
                : station.ownerType === 'bot'
                  ? LABEL_COLORS.bot
                  : LABEL_COLORS.player,
      },
    });
    label.anchor.set(0.5, 1);
    label.position.set(station.x, station.y - visual.radius - 8);
    if (!station.scanned) label.alpha = 0.6;
    this.labelsByChunk.get(key)?.push(label);
    chunk.addChild(label);
  }

  removeChunk(key: ChunkKey): void {
    const chunk = this.chunks.get(key);
    if (!chunk) return;
    this.container.removeChild(chunk);
    chunk.destroy({ children: true });
    this.chunks.delete(key);
    this.stationsByChunk.delete(key);
    this.visualsByChunk.delete(key);
    this.labelsByChunk.delete(key);
  }

  private find(x: number, y: number) {
    for (const [key, stations] of this.stationsByChunk) {
      const index = stations.findIndex((station) => station.x === x && station.y === y);
      if (index >= 0) return { key, index };
    }
    return null;
  }

  has(x: number, y: number): boolean {
    return this.find(x, y) !== null;
  }

  /** Puts a destroyed station back that its reloaded chunk dropped, until `removeStation`. */
  restoreStation(x: number, y: number): void {
    if (this.has(x, y)) return;
    const entry = this.gone.find(({ station }) => station.x === x && station.y === y);
    if (entry) this.addStation(entry.key, entry.station);
  }

  /** Takes a destroyed station off the map before its chunk loads again. */
  removeStation(x: number, y: number): void {
    this.gone = this.gone.filter(({ station }) => station.x !== x || station.y !== y);
    const found = this.find(x, y);
    if (!found) return;
    const { key, index } = found;
    this.stationsByChunk.get(key)?.splice(index, 1);
    this.visualsByChunk.get(key)?.splice(index, 1)[0]?.container.destroy({ children: true });
    this.labelsByChunk.get(key)?.splice(index, 1)[0]?.destroy();
  }

  clear(): void {
    for (const key of [...this.chunks.keys()]) this.removeChunk(key);
  }

  hitTest(x: number, y: number, tolerance: number): VisibleStation | null {
    // known-limit: a sector contains few stations; add a spatial index when that stops being true.
    let nearest: VisibleStation | null = null;
    let nearestDistance = Infinity;
    for (const stations of this.stationsByChunk.values()) {
      for (const station of stations) {
        const distance = Math.hypot(x - station.x, y - station.y);
        const radius = Math.max(stationVisualRadius(station.visualProfile), tolerance);
        if (distance <= radius && distance < nearestDistance) {
          nearest = station;
          nearestDistance = distance;
        }
      }
    }
    return nearest;
  }

  animate(timeMs: number, zoom: number): void {
    for (const [key, visuals] of this.visualsByChunk) {
      // `culled` is from the last render; a chunk scrolling in animates from the next frame.
      if (this.chunks.get(key)?.culled) continue;
      for (const visual of visuals) visual.animate(timeMs, zoom);
    }
    // Keep names readable when zoomed out so neighbours stay identifiable on the overview.
    const labelScale = zoom < 1 ? 1 / zoom : 1;
    const allNames = zoom >= LABEL_MIN_ZOOM;
    for (const [key, labels] of this.labelsByChunk) {
      const stations = this.stationsByChunk.get(key) ?? [];
      labels.forEach((label, index) => {
        const station = stations[index];
        label.visible =
          allNames || station?.isOwn === true || station?.id === this.hoveredStationId;
        label.scale.set(labelScale);
      });
    }
  }
}
