// Pixi compiles uniform uploads with new Function; this swaps in eval-free versions for the CSP.
import 'pixi.js/unsafe-eval';
import type { Texture } from 'pixi.js';
import { Application, Assets, Container, CullerPlugin, extensions, Graphics, Text } from 'pixi.js';
import { Camera } from './Camera.js';
import { ChunkStreamer } from './ChunkStreamer.js';
import { AsteroidLayer, asteroidRadius, type AsteroidHit } from './AsteroidLayer.js';
import { RouteLayer } from './RouteLayer.js';
import { TripLayer, type ActiveMovement } from './TripLayer.js';
import { CombatLayer } from './CombatLayer.js';
import { BattlePlayer, type ReplayState } from './battle-player.js';
import { gameNow } from '../../../shared/lib/live.js';
import { formatCountdown } from '../../../shared/lib/format.js';
import { StationLayer } from './StationLayer.js';
import { SectorLayer } from './SectorLayer.js';
import { easeOut, WaveLayer } from './WaveLayer.js';
import type {
  CombatReport,
  FrontierTarget,
  ResourceSearchHit,
  SectorMapResponse,
  SectorSlot,
  StationVisualProfile,
  VisibleCombat,
  VisibleStation,
} from '@orions-frontier/shared';
import { loadMapImage } from './map-images.js';
import { createStationVisual, type StationVisual } from './StationVisual.js';
import {
  START_REACH,
  ZOOM_STEP,
  CLICK_MOVE_THRESHOLD,
  GRID_WORLD_SIZE,
  GRID_MIN_PX,
  GRID_MIN_ZOOM,
} from './constants.js';

/** Height the replay controls take at the bottom of the map. */
const REPLAY_BAR_PX = 110;
const ATTACK_COLOR = 0xff5a5a;
const ATTACK_RING_RADIUS = 48;

export interface IncomingAttack {
  id: string;
  /** The attacked own station. */
  x: number;
  y: number;
  arrivesAt: number;
  /** Origin station, known only with Signature Analysis. */
  from: { x: number; y: number } | null;
}

/** One assigned mining position — passed to setAssignedAsteroids() */
export interface AssignedAsteroid {
  asteroidId: string;
  x: number;
  y: number;
  /** Size category used to derive the visual ring radius */
  size: string;
}

// WorldRenderer
// Main orchestrator — owns the PixiJS Application and ties together:
//   Camera (pan/zoom/coordinate math)
//   ChunkStreamer (chunk lifecycle + API fetching)
//   AsteroidLayer (PixiJS rendering per chunk)
//   Background (star field + world-aligned grid)

// Skips chunk containers outside the viewport; they opt in through `cullable`.
extensions.add(CullerPlugin);

const SCANNER_GLOW_STEPS = 5;
/** Alliance radar, in the violet of alliance members' station labels. */
const BACKGROUND_COLOR = 0x070b14;
/** Violet 0xc4b5fd at the given opacity over the background, as one opaque colour. */
const overBackground = (alpha: number) =>
  [16, 8, 0].reduce((rgb, shift) => {
    const [bg, fg] = [(BACKGROUND_COLOR >> shift) & 0xff, (0xc4b5fd >> shift) & 0xff];
    return rgb | (Math.round(bg + (fg - bg) * alpha) << shift);
  }, 0);
const ALLIED_RADAR_FILL = overBackground(0.035);
const ALLIED_RADAR_LINE = overBackground(0.35);
/** ProMotion displays tick at 120 Hz; the map gains nothing visible from more than 60. */
const MAX_FPS = 60;
/** How long the corners take to close in on a newly selected asteroid. */
const SELECTION_CLOSE_MS = 450;
const DISCOVERY_COLOR = 0x35d8ff;
const DISCOVERY_WAVE_MS = 2_400;
const FOUNDING_COLOR = 0x9ff0d0;
const FOUNDING_WAVE_MS = 2_600;
const FOUNDING_WAVE_REACH = 420;
/** A new colony's radar opens up after the first flash. */
const RADAR_DELAY_MS = 500;
const RADAR_GROW_MS = 2_200;

/** What lies under a pointer position, shared by hover and click. */
interface Pick {
  world: { x: number; y: number };
  asteroid: AsteroidHit | null;
  ownStation: boolean;
  foreignStation: VisibleStation | null;
  slot: SectorSlot | null;
  frontier: FrontierTarget | null;
}

export interface StationInfo {
  id: string;
  x: number;
  y: number;
  name: string;
  scannerRange: number;
  visualProfile: StationVisualProfile;
}

export class WorldRenderer {
  readonly camera: Camera;
  private streamer: ChunkStreamer;
  private asteroidLayer: AsteroidLayer;
  private stationLayer: StationLayer;
  private sectorLayer = new SectorLayer();

  private app!: Application;
  /** Transformed by the camera — everything in world space lives here */
  private worldContainer!: Container;
  /** Fixed to screen — stars, grid overlay */
  private screenContainer!: Container;
  private gridGraphics!: Graphics;

  /** Where the map starts on screen, right of the side column. */
  private elementLeft = 0;
  private isDragging = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activePointerId: number | null = null;

  private routeLayer!: RouteLayer;
  private attackRouteLayer = new RouteLayer();
  private attackG = new Graphics();
  private attackLabels = new Container();
  private attackLabelTexts: Text[] = [];
  private incomingAttacks: IncomingAttack[] = [];
  private assignmentRingsG!: Graphics;
  // station rings + label
  private stationRingsG!: Graphics;
  /**
   * The alliance radar as one opaque shape below everything, colours pre-mixed with the background:
   * dozens of overlapping circles give one even tint and one outer outline, with no filter pass.
   */
  private alliedRadarG = new Graphics();
  private stationRingLabel!: Text;
  /** Scanner circles only change with their stations, not with the camera. */
  private stationRingsDirty = true;
  private waves = new WaveLayer();
  /** Colonies whose radar still opens up, with the time of their first frame. */
  private openingRadars = new Map<string, number | null>();
  private _assignedAsteroids: AssignedAsteroid[] = [];
  /** Accumulates each tick — drives dash animation */
  private _routePhase = 0;

  private tripLayer!: TripLayer;
  private combatLayer = new CombatLayer((x, y) => this.stationLayer.has(x, y));
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private battles = new BattlePlayer(() => this.reducedMotion.matches);
  private replayState: ReplayState | null = null;

  private hoverRingG!: Graphics;
  private selectionG!: Graphics;
  /** Resource search hits, ringed in the resource's color. */
  private searchHitsG = new Graphics();
  private _searchHits: { id: string; x: number; y: number; r: number }[] = [];
  private _searchColor = 0xffffff;
  private _selectedAsteroidId: string | null = null;
  /** When the current selection was first drawn; its corners close in from then on. */
  private _selectionShownAt: number | null = null;
  private _hoveredAsteroidId: string | null = null;

  private stationInfo: StationInfo | null = null;
  /** destroy() can run while mount() still awaits Pixi or textures. */
  private destroyed = false;
  private scannerStations: StationInfo[] = [];
  /** Alliance members' scanner circles (alliance radar); drawn fainter than the own. */
  private alliedScanners: { x: number; y: number; range: number }[] = [];
  /** A station to select once its chunk arrives (focusStation from a list). */
  private pendingStation: { x: number; y: number } | null = null;
  private scannerBypass = false;
  /** Half the active station visual size in world units — used for hover hit-test */
  private activeStationRadius = 50;
  private activeStationVisual: StationVisual | null = null;
  private _hoveredStation = false;
  private _selectedStation = false;
  private _isHoveringEntity = false;
  private stationOverlay: Container | null = null;

  /** Called when the user clicks an asteroid (provides asteroid id) */
  onAsteroidClick: ((id: string) => void) | null = null;
  /** Called when empty world space is clicked (no asteroid hit) */
  onEmptyClick: ((worldX: number, worldY: number) => void) | null = null;
  /** Called when the user clicks the station */
  onStationClick: (() => void) | null = null;
  /** Called when the user clicks another player's or bot's station. */
  onForeignStationClick: ((station: VisibleStation) => void) | null = null;
  /** Called when the user clicks a free station slot. */
  onSlotClick: ((slot: SectorSlot) => void) | null = null;
  /** Called when the user clicks an unknown sector next to a known one. */
  onFrontierClick: ((target: FrontierTarget) => void) | null = null;
  /** Called when the replay moves on by a second, changes speed, ends or is closed. */
  onReplayChange: ((state: ReplayState | null) => void) | null = null;
  /** Called whenever drag state changes (for cursor updates in Vue) */
  onDragStateChange: ((dragging: boolean) => void) | null = null;
  /** Called when hover enters/leaves an asteroid (for cursor updates) */
  onHoverEntityChange: ((isHovering: boolean) => void) | null = null;

  private abortController = new AbortController();

  constructor() {
    this.camera = new Camera();
    this.streamer = new ChunkStreamer();
    this.asteroidLayer = new AsteroidLayer();
    this.stationLayer = new StationLayer();

    this.streamer.onChunkLoaded = (key, chunk) => {
      this.asteroidLayer.addChunk(key, chunk.asteroids);
      this.stationLayer.addChunk(key, chunk.stations);
      this._selectPendingStation();
    };
    this.streamer.onChunkUnloaded = (key) => {
      this.asteroidLayer.removeChunk(key);
      this.stationLayer.removeChunk(key);
    };
  }

  async mount(
    el: HTMLElement,
    station: StationInfo | null = null,
    scannerStations: StationInfo[] = []
  ): Promise<void> {
    const w = el.clientWidth || window.innerWidth;
    const h = el.clientHeight || window.innerHeight;

    this.camera.resize(w, h);
    this.elementLeft = el.getBoundingClientRect().left;
    this.camera.show(station?.x ?? 0, station?.y ?? 0, START_REACH, 0);
    if (station) {
      this.stationLayer.setActiveStationId(station.id);
    }
    this.scannerStations = scannerStations;

    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const app = new Application();
    await app.init({
      width: w,
      height: h,
      backgroundColor: BACKGROUND_COLOR,
      // WebGPU where the browser has it, WebGL otherwise.
      preference: 'webgpu',
      // Retina pixels already smooth edges; MSAA on top would quadruple the fill cost.
      antialias: pixelRatio < 2,
      resolution: pixelRatio,
      autoDensity: true,
      // Chunks rebuilt by a refresh have no transform yet; without this they are culled for one frame.
      culler: { updateTransform: true },
    });
    if (this.destroyed) {
      app.destroy({ removeView: true }, { children: true });
      return;
    }
    this.app = app;
    this.app.ticker.maxFPS = MAX_FPS;

    el.appendChild(this.app.canvas);

    const [debris, ...asteroidTextures] = await Promise.all([
      loadMapImage('debris'),
      ...[1, 2, 3, 4, 5, 6].map((i) => Assets.load<Texture>(`/assets/map/asteroid${i}.webp`)),
    ]);
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- destroy() can run while the textures load.
    if (this.destroyed) return;
    this.asteroidLayer.setTextures(asteroidTextures, debris);

    // Below the grid, which would vanish under the opaque radar.
    this.app.stage.addChild(this.alliedRadarG);

    // Screen-space layer (no camera transform)
    this.screenContainer = new Container();
    this.app.stage.addChild(this.screenContainer);

    // Grid — redrawn each frame in ticker
    this.gridGraphics = new Graphics();
    this.screenContainer.addChild(this.gridGraphics);

    // World-space layer (camera transform applied each frame)
    this.worldContainer = new Container();
    this.app.stage.addChild(this.worldContainer);

    // Fog outside the known sectors and the station slots — the lowest world layer.
    this.worldContainer.addChild(this.sectorLayer.container);

    // Route lines — drawn BELOW asteroids
    this.routeLayer = new RouteLayer();
    this.worldContainer.addChild(this.routeLayer.graphics);
    this.worldContainer.addChild(this.attackRouteLayer.graphics);

    // Scanner coverage — a soft glow below everything it covers
    this.stationRingsG = new Graphics();
    this.worldContainer.addChild(this.stationRingsG);
    this.worldContainer.addChild(this.waves.container);

    // Asteroid layer lives in world space
    this.worldContainer.addChild(this.asteroidLayer.container);

    // Other stations are loaded with their chunks.
    this.worldContainer.addChild(this.stationLayer.container);

    // Station marker
    if (station) {
      this._buildStationMarker(station);
    }

    // Assignment rings — above asteroids, below hover/selection rings
    this.assignmentRingsG = new Graphics();
    this.worldContainer.addChild(this.assignmentRingsG);
    this.worldContainer.addChild(this.attackG, this.attackLabels);

    // Label for the first ring ("500 u") — screen-space so it's always readable
    this.stationRingLabel = new Text({
      text: '500 u',
      style: { fontFamily: 'monospace', fontSize: 12, fill: 0xffd766, align: 'left' },
    });
    this.stationRingLabel.visible = false;
    this.screenContainer.addChild(this.stationRingLabel);

    // Trip layer — animated ship markers, above assignment rings
    this.tripLayer = new TripLayer((x, y) => this.asteroidLayer.hitTest(x, y, 1)?.r ?? null);
    this._syncTripScanner();
    this.worldContainer.addChild(this.tripLayer.container);
    this.worldContainer.addChild(this.combatLayer.container);

    // Hover and selection rings — drawn on top of asteroids in world space
    this.hoverRingG = new Graphics();
    this.worldContainer.addChild(this.hoverRingG);
    this.worldContainer.addChild(this.searchHitsG);
    this.selectionG = new Graphics();
    this.worldContainer.addChild(this.selectionG);

    this._bindInput(el);

    this.app.ticker.add(() => {
      this._tick();
    });

    this.streamer.immediateUpdate(this.camera);
  }

  /**
   * Updates the set of player-owned asteroid assignments.
   * Redraws the mining rings and route lines from station.
   */
  setAssignedAsteroids(asteroids: AssignedAsteroid[]): void {
    this._assignedAsteroids = asteroids;

    const station = this.stationInfo;
    if (station) {
      // Deduplicate by asteroid id (multiple assignment rows → same asteroid)
      const seen = new Set<string>();
      const routes = asteroids
        .filter((a) => {
          if (seen.has(a.asteroidId)) return false;
          seen.add(a.asteroidId);
          return true;
        })
        .map((a) => ({
          id: a.asteroidId,
          fromX: station.x,
          fromY: station.y,
          toX: a.x,
          toY: a.y,
          color: 0x00a8cc,
          alpha: 0.22,
          width: 1,
        }));
      this.routeLayer.setRoutes(routes);
    }
  }

  /** Rings the hits of a resource search; an empty list clears them. */
  setSearchHits(hits: ResourceSearchHit[], color: number): void {
    this._searchHits = hits.map((hit) => ({
      id: hit.id,
      x: hit.x,
      y: hit.y,
      r: asteroidRadius(hit.size, hit.kind, hit),
    }));
    this._searchColor = color;
  }

  /** Set the currently selected asteroid (marked by corners). Pass null to clear. */
  setSelectedAsteroid(id: string | null) {
    this._selectedAsteroidId = id;
    this._selectionShownAt = null;
  }

  /**
   * Updates the active trip data used for animated ship markers on the map.
   * Call this after fetching /me/trips and after each transport_tick_completed event.
   */
  setActiveTrips(trips: ActiveMovement[]): void {
    this.tripLayer.setTrips(trips);
  }

  /** Battles fought in view within the last seconds; each plays once. */
  setBattles(battles: VisibleCombat[]): void {
    this.battles.addLive(battles, gameNow());
  }

  /** Shows a battle again and moves the camera there. */
  playReplay(report: CombatReport): void {
    const plan = this.battles.startReplay(report);
    if (!plan) return;
    const { battle, center, reach } = plan;
    // The windows and columns that just closed may have made room for the map.
    this._fitElement();
    this.camera.show(battle.x + center.x, battle.y + center.y, reach, REPLAY_BAR_PX);
    this.streamer.scheduleUpdate(this.camera);
  }

  /** True while a discovery or founding plays, so nothing covers it. */
  get playingEvent(): boolean {
    return this.waves.playing;
  }

  stopReplay(): void {
    this.battles.stopReplay();
  }

  restartReplay(): void {
    this.battles.restartReplay();
  }

  skipReplay(): void {
    this.battles.skipReplay();
  }

  setReplaySpeed(speed: 1 | 2): void {
    this.battles.setReplaySpeed(speed);
  }

  private _playBattles(now: number) {
    const playing = this.battles.advance(this.app.ticker.elapsedMS);
    this.tripLayer.setHeldTrips(this.battles.heldTrips());
    // The server drops a destroyed station at once; the map keeps it until it falls in the scene.
    for (const { stationId, fallen } of this.battles.doomedStations()) {
      if (fallen) this.stationLayer.removeStation(stationId);
      else this.stationLayer.restoreStation(stationId);
    }
    this.asteroidLayer.setHeldDebris(this.battles.heldDebris());
    this.combatLayer.setZoom(this.camera.zoom);
    this.combatLayer.redraw(playing, this.reducedMotion.matches ? null : now);

    const state = this.battles.replayState();
    const before = this.replayState;
    this.replayState = state;
    if (
      state?.second !== before?.second ||
      state?.speed !== before?.speed ||
      state?.decided !== before?.decided ||
      state?.seconds !== before?.seconds
    ) {
      this.onReplayChange?.(state);
    }
  }

  /** Own stations under attack; the path only when Signature Analysis revealed the origin. */
  setIncomingAttacks(attacks: IncomingAttack[]): void {
    this.incomingAttacks = attacks;
    this.attackRouteLayer.setRoutes(
      attacks.flatMap((attack) =>
        attack.from
          ? [
              {
                id: attack.id,
                fromX: attack.from.x,
                fromY: attack.from.y,
                toX: attack.x,
                toY: attack.y,
                color: ATTACK_COLOR,
                alpha: 0.55,
                width: 1.5,
              },
            ]
          : []
      )
    );
    for (const label of this.attackLabelTexts) label.destroy();
    this.attackLabelTexts = attacks.map((attack) => {
      const label = new Text({
        text: '',
        style: { fontFamily: 'monospace', fontSize: 11, fill: ATTACK_COLOR },
      });
      label.anchor.set(0.5, 0);
      label.position.set(attack.x, attack.y + ATTACK_RING_RADIUS + 10);
      this.attackLabels.addChild(label);
      return label;
    });
  }

  setScannerStations(stations: StationInfo[]): void {
    // The first station opens the map; every later one is a colony just founded.
    const known = new Set(this.scannerStations.map((station) => station.id));
    if (known.size > 0 && !this.reducedMotion.matches) {
      for (const { id, x, y } of stations.filter((station) => !known.has(station.id))) {
        this.openingRadars.set(id, null);
        this.waves.add({
          x,
          y,
          reach: FOUNDING_WAVE_REACH,
          color: FOUNDING_COLOR,
          ms: FOUNDING_WAVE_MS,
        });
      }
    }
    this.scannerStations = stations;
    // Keeps the range label current after a scanner upgrade.
    const current = this.stationInfo && stations.find((s) => s.id === this.stationInfo?.id);
    if (current) this.stationInfo = current;
    this.stationRingsDirty = true;
    this._syncTripScanner();
  }

  /** Makes another own station the active one; the camera stays where it is. */
  setActiveStation(station: StationInfo): void {
    this.activeStationVisual?.container.destroy({ children: true });
    this.stationOverlay?.destroy({ children: true });
    this.stationLayer.setActiveStationId(station.id);
    this._hoveredStation = false;
    this._buildStationMarker(station);
    this._syncStationOverlay();
    this.stationRingsDirty = true;
  }

  setScannerBypass(enabled: boolean): void {
    this.scannerBypass = enabled;
    this.stationRingsDirty = true;
    this._syncTripScanner();
    this.streamer.setScannerBypass(enabled, this.camera);
  }

  /** Mirrors the station panel: the active station keeps its brackets while the panel is open. */
  setStationSelected(selected: boolean): void {
    this._selectedStation = selected;
    this._syncStationOverlay();
  }

  setAlliedScanners(circles: { x: number; y: number; range: number }[]): void {
    this.alliedScanners = circles;
    this.stationRingsDirty = true;
    this._syncTripScanner();
  }

  /** In bypass every identified contact is visible, so the trip layer gets no scanner limit. */
  private _syncTripScanner() {
    this.tripLayer.setScannerCircles(
      this.scannerBypass
        ? null
        : [
            ...this.scannerStations.map((entry) => ({ ...entry, range: entry.scannerRange })),
            ...this.alliedScanners,
          ]
    );
  }

  private _syncStationOverlay() {
    if (this.stationOverlay) {
      this.stationOverlay.visible = this._hoveredStation || this._selectedStation;
    }
  }

  getVisibleChunkRange(margin = 1) {
    return this.camera.getVisibleChunkRange(margin);
  }

  /** Called by WorldRenderer internals when hover changes. */
  private _redrawHoverRing() {
    this.hoverRingG.clear();
    if (!this._hoveredAsteroidId) return;
    const pos = this.asteroidLayer.getAsteroidPosition(this._hoveredAsteroidId);
    if (!pos) return;
    const { x, y, r } = pos;
    this.hoverRingG.circle(x, y, r + 4);
    this.hoverRingG.stroke({ color: 0x00c8ff, alpha: 0.45, width: 1 });
  }

  /**
   * White corners that close in on the selected asteroid. Resources and the scanner own every colour
   * on the map, so the selection differs in shape and brightness instead. Sized in screen pixels.
   */
  private _redrawSelection() {
    const g = this.selectionG;
    g.clear();
    const pos =
      this._selectedAsteroidId && this.asteroidLayer.getAsteroidPosition(this._selectedAsteroidId);
    // After a jump the asteroid's chunk may still be loading; the corners close in once it is there.
    if (!pos) return;
    const now = performance.now();
    this._selectionShownAt ??= now;
    const open = this.reducedMotion.matches
      ? 0
      : Math.max(0, 1 - (now - this._selectionShownAt) / SELECTION_CLOSE_MS) ** 3;
    const px = 1 / this.camera.zoom;
    const { x, y, r } = pos;
    // Clear of the search ring.
    const half = Math.max(r + 6, 9 * px) + (6 + 40 * open) * px;
    const arm = Math.max(half * 0.4, 7 * px);
    const style = { color: 0xffffff, alpha: 1 - 0.6 * open, width: 2.5 * px };
    for (const dirX of [1, -1] as const) {
      for (const dirY of [1, -1] as const) {
        this._drawBracket(g, x - dirX * half, y - dirY * half, arm, dirX, dirY, style);
      }
    }
  }

  private _redrawAssignmentRings() {
    const g = this.assignmentRingsG;
    g.clear();
    if (this._assignedAsteroids.length === 0) return;

    // Pulsing alpha — slow sine wave
    const pulse = 0.45 + 0.2 * Math.sin(Date.now() / 950);
    const seen = new Set<string>();

    for (const a of this._assignedAsteroids) {
      if (seen.has(a.asteroidId)) continue;
      seen.add(a.asteroidId);

      const r = this.asteroidLayer.getAsteroidPosition(a.asteroidId)?.r ?? asteroidRadius(a.size);

      // Inner ring — solid
      g.circle(a.x, a.y, r + 6);
      g.stroke({ color: 0x00e6c8, alpha: pulse * 0.75, width: 1.2 });

      // Outer ring — fainter halo
      g.circle(a.x, a.y, r + 12);
      g.stroke({ color: 0x00e6c8, alpha: pulse * 0.2, width: 0.8 });
    }
  }

  // Sized in screen pixels, so hits stay findable when zoomed out over a whole scan radius.
  private _redrawSearchHits() {
    const g = this.searchHitsG;
    g.clear();
    const zoom = this.camera.zoom;
    // With one of them selected, the others step back.
    const selected = this._searchHits.some((hit) => hit.id === this._selectedAsteroidId);
    for (const hit of this._searchHits) {
      g.circle(hit.x, hit.y, Math.max(hit.r + 6, 9 / zoom));
      g.stroke({
        color: this._searchColor,
        alpha: selected && hit.id !== this._selectedAsteroidId ? 0.4 : 0.95,
        width: 2 / zoom,
      });
    }
  }

  private _drawIncomingAttacks() {
    const g = this.attackG;
    g.clear();
    if (this.incomingAttacks.length === 0) return;
    const pulse = 0.55 + 0.35 * Math.sin(Date.now() / 300);
    const now = gameNow();
    const labelScale = this.camera.zoom < 1 ? 1 / this.camera.zoom : 1;
    this.incomingAttacks.forEach((attack, index) => {
      g.circle(attack.x, attack.y, ATTACK_RING_RADIUS);
      g.stroke({ color: ATTACK_COLOR, alpha: pulse, width: 2 });
      g.circle(attack.x, attack.y, ATTACK_RING_RADIUS + 8 + 6 * pulse);
      g.stroke({ color: ATTACK_COLOR, alpha: pulse * 0.3, width: 1 });
      const label = this.attackLabelTexts[index];
      if (label) {
        label.text = `INCOMING ${formatCountdown(attack.arrivesAt, now)}`;
        label.scale.set(labelScale);
      }
    });
  }

  /** Share of its range a station's radar covers by now; 1 except just after its founding. */
  private _radarShare(stationId: string, now: number): number {
    const since = this.openingRadars.get(stationId);
    if (since === undefined) return 1;
    this.stationRingsDirty = true;
    if (since === null) {
      this.openingRadars.set(stationId, now);
      return 0;
    }
    const t = (now - since - RADAR_DELAY_MS) / RADAR_GROW_MS;
    if (t < 1) return easeOut(Math.max(0, t));
    this.openingRadars.delete(stationId);
    return 1;
  }

  private _drawStationRings(now: number) {
    const g = this.stationRingsG;
    // The radar stands on its own: a player without stations still sees through the alliance.
    this.alliedRadarG.visible = !this.scannerBypass;
    if (this.stationRingsDirty) {
      const radar = this.alliedRadarG.clear();
      for (const { x, y, range } of this.alliedScanners) {
        radar.circle(x, y, range).stroke({ color: ALLIED_RADAR_LINE, pixelLine: true });
      }
      // Discs drawn over all outlines cover every arc inside the union, leaving its contour.
      for (const { x, y, range } of this.alliedScanners) {
        radar.circle(x, y, range * 0.995).fill(ALLIED_RADAR_FILL);
      }
    }
    if (this.scannerBypass || !this.stationInfo || this.scannerStations.length === 0) {
      if (this.stationRingsDirty) g.clear();
      this.stationRingsDirty = false;
      this.stationRingLabel.visible = false;
      return;
    }
    if (this.stationRingsDirty) {
      this.stationRingsDirty = false;
      g.clear();
      for (const station of this.scannerStations) {
        const active = station.id === this.stationInfo.id;
        const range = station.scannerRange * this._radarShare(station.id, now);
        if (range <= 0) continue;
        // Stacked discs fade the coverage out over its last few percent instead of a hard line.
        for (let step = 0; step < SCANNER_GLOW_STEPS; step += 1) {
          g.circle(station.x, station.y, range * (1 - step * 0.02));
          g.fill({ color: 0x35d8ff, alpha: active ? 0.014 : 0.008 });
        }
        g.circle(station.x, station.y, range);
        g.stroke({ color: 0x35d8ff, alpha: active ? 0.35 : 0.18, width: 1.5 });
      }
    }

    const screenPos = this.camera.worldToScreen(
      this.stationInfo.x + this.stationInfo.scannerRange,
      this.stationInfo.y
    );
    this.stationRingLabel.text = `${this.stationInfo.scannerRange.toLocaleString()} u`;
    this.stationRingLabel.position.set(screenPos.x + 6, screenPos.y - 8);
    this.stationRingLabel.visible = this._hoveredStation || this._selectedStation;
  }

  setSectorMap(map: SectorMapResponse) {
    const animate = !this.reducedMotion.matches;
    const charted = this.sectorLayer.setMap(map, animate);
    if (!animate) return;
    for (const box of charted) {
      this.waves.add({
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        reach: Math.hypot(box.width, box.height) / 2,
        color: DISCOVERY_COLOR,
        ms: DISCOVERY_WAVE_MS,
      });
    }
  }

  destroy() {
    this.destroyed = true;
    this.abortController.abort();
    this.streamer.destroy();
    this.asteroidLayer.clear();
    this.stationLayer.clear();
    this.sectorLayer.clear();
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- destroy() can run before init(), then `app` is not set yet; mount() cleans it up itself in that case.
    if (this.app) {
      this.app.destroy({ removeView: true }, { children: true });
    }
  }

  /** Reload visible world entities after server-side changes such as depletion. */
  focusOn(x: number, y: number) {
    this.camera.x = x;
    this.camera.y = y;
    this.streamer.scheduleUpdate(this.camera);
  }

  /** Shows a whole frontier sector and keeps it lit until the player clicks the map. */
  showFrontier(target: FrontierTarget) {
    const box = this.sectorLayer.pointAt(target);
    if (!box) return;
    // A column that just closed may have made room for the map.
    this._fitElement();
    this.camera.show(target.x, target.y, Math.max(box.width, box.height) * 0.7, 0);
    this.streamer.scheduleUpdate(this.camera);
  }

  /** Centers on the station at this point and selects it, now or once its chunk has loaded. */
  focusStation(x: number, y: number) {
    this.focusOn(x, y);
    this.pendingStation = { x, y };
    this._selectPendingStation();
  }

  private _selectPendingStation() {
    if (!this.pendingStation) return;
    const station = this.stationLayer.hitTest(this.pendingStation.x, this.pendingStation.y, 0);
    if (!station) return;
    this.pendingStation = null;
    this.onForeignStationClick?.(station);
  }

  refreshVisibleChunks() {
    this.streamer.refresh(this.camera);
  }

  /** Moves the world to the camera and redraws the screen-space grid. */
  private _applyCamera() {
    this.camera.applyToContainer(this.worldContainer);
    this.camera.applyToContainer(this.alliedRadarG);
    this._drawGrid();
  }

  private _tick() {
    this._applyCamera();

    // Animate route lines (dashes move toward destination)
    this._routePhase += this.app.ticker.deltaTime * 0.45;
    this.routeLayer.redraw(this._routePhase, this.camera.zoom);
    this.attackRouteLayer.redraw(this._routePhase, this.camera.zoom);
    this._drawIncomingAttacks();

    const now = Date.now();
    this._playBattles(now);

    // Animate in-flight spacecraft dots
    this.tripLayer.setZoom(this.camera.zoom);
    this.tripLayer.redraw(this._routePhase, this.reducedMotion.matches);

    this.sectorLayer.update(this.camera.x, this.camera.y, this.camera.zoom, now);
    this.asteroidLayer.setZoom(this.camera.zoom);
    this.asteroidLayer.animate(now);
    this.stationLayer.animate(now, this.camera.zoom);
    this.activeStationVisual?.animate(now, this.camera.zoom);

    // Redraw assignment rings with pulse
    this._redrawAssignmentRings();
    this._redrawSearchHits();
    this._redrawSelection();

    // Draw station rings (world-space) + update label (screen-space)
    this._drawStationRings(now);
    this.waves.redraw(now, this.camera.zoom);
  }

  private _drawGrid() {
    const { camera } = this;
    const g = this.gridGraphics;
    const vpW = camera.viewportWidth;
    const vpH = camera.viewportHeight;
    const gridPx = GRID_WORLD_SIZE * camera.zoom;

    g.clear();

    if (gridPx < GRID_MIN_PX || camera.zoom < GRID_MIN_ZOOM) return; // too dense at this zoom

    // Compute screen offset so grid lines snap to world-origin multiples
    const originSX = (0 - camera.x) * camera.zoom + vpW / 2;
    const originSY = (0 - camera.y) * camera.zoom + vpH / 2;
    const offsetX = ((originSX % gridPx) + gridPx) % gridPx;
    const offsetY = ((originSY % gridPx) + gridPx) % gridPx;

    g.setStrokeStyle({ color: 0x00a0dc, alpha: 0.04, width: 1 });

    for (let x = offsetX; x <= vpW; x += gridPx) {
      g.moveTo(x, 0);
      g.lineTo(x, vpH);
    }
    for (let y = offsetY; y <= vpH; y += gridPx) {
      g.moveTo(0, y);
      g.lineTo(vpW, y);
    }
    g.stroke();
  }

  private _buildStationMarker(station: StationInfo) {
    const { x, y, name } = station;
    this.stationInfo = station;

    const visual = createStationVisual({
      ...station,
      ownerType: 'player',
      isOwn: true,
    });
    this.activeStationVisual = visual;
    this.activeStationRadius = visual.radius;
    // Right above the other stations, also when it replaces an earlier marker.
    const above = this.worldContainer.getChildIndex(this.stationLayer.container) + 1;
    this.worldContainer.addChildAt(visual.container, above);

    const overlay = new Container();
    overlay.visible = false;
    this.stationOverlay = overlay;

    // Corner brackets
    const bracketG = new Graphics();
    const half = this.activeStationRadius;
    const bs = 12;
    this._drawBracket(bracketG, x - half, y - half, bs, 1, 1);
    this._drawBracket(bracketG, x + half, y - half, bs, -1, 1);
    this._drawBracket(bracketG, x - half, y + half, bs, 1, -1);
    this._drawBracket(bracketG, x + half, y + half, bs, -1, -1);
    overlay.addChild(bracketG);

    // Name label
    const label = new Text({
      text: `[ ${name.toUpperCase()} ]`,
      style: { fontFamily: 'monospace', fontSize: 11, fill: 0x00c8ff, align: 'center' },
    });
    label.anchor.set(0.5, 1);
    label.position.set(x, y - half - 8);
    overlay.addChild(label);

    this.worldContainer.addChildAt(overlay, above + 1);
  }

  private _drawBracket(
    g: Graphics,
    cornerX: number,
    cornerY: number,
    size: number,
    dirX: 1 | -1,
    dirY: 1 | -1,
    style = { color: 0x00e6c8, alpha: 0.85, width: 1.5 }
  ) {
    g.moveTo(cornerX + dirX * size, cornerY);
    g.lineTo(cornerX, cornerY);
    g.lineTo(cornerX, cornerY + dirY * size);
    g.stroke(style);
  }

  private _bindInput(el: HTMLElement) {
    const { signal } = this.abortController;

    el.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const factor = e.deltaY < 0 ? 1 + ZOOM_STEP : 1 / (1 + ZOOM_STEP);
        this.camera.zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top);
        this.streamer.scheduleUpdate(this.camera);
      },
      { passive: false, signal }
    );

    el.addEventListener(
      'pointerdown',
      (e: PointerEvent) => {
        if (e.button !== 0) return;
        this.isDragging = true;
        this.activePointerId = e.pointerId;
        this.pointerDownX = e.clientX;
        this.pointerDownY = e.clientY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        el.setPointerCapture(e.pointerId);
        this.onDragStateChange?.(true);
      },
      { signal }
    );

    el.addEventListener(
      'pointermove',
      (e: PointerEvent) => {
        if (this.isDragging && e.pointerId === this.activePointerId) {
          const dx = e.clientX - this.lastPointerX;
          const dy = e.clientY - this.lastPointerY;
          this.camera.pan(dx, dy);
          this.lastPointerX = e.clientX;
          this.lastPointerY = e.clientY;
          this.streamer.scheduleUpdate(this.camera);
        } else if (!this.isDragging) {
          this._onHover(this._pickAt(e.clientX, e.clientY));
        }
      },
      { signal }
    );

    const onPointerEnd = (e: PointerEvent) => {
      if (!this.isDragging || e.pointerId !== this.activePointerId) return;
      this.isDragging = false;
      this.activePointerId = null;
      this.onDragStateChange?.(false);

      // Emit a click if the pointer barely moved (not a pan)
      const moved = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
      if (moved < CLICK_MOVE_THRESHOLD) this._onClick(this._pickAt(e.clientX, e.clientY));
    };

    el.addEventListener('pointerup', onPointerEnd, { signal });
    el.addEventListener('pointercancel', onPointerEnd, { signal });

    // The element, not the window: folding the side column changes the map's width too.
    const resize = new ResizeObserver(() => {
      this._fitElement();
      // Resizing empties the canvas; draw it again before the browser paints, or the map flickers.
      this._applyCamera();
      this.app.render();
    });
    resize.observe(el);
    signal.addEventListener('abort', () => {
      resize.disconnect();
    });
  }

  private _fitElement() {
    const el = this.app.canvas.parentElement;
    if (!el || el.clientWidth === 0 || el.clientHeight === 0) return;
    const oldWidth = this.camera.viewportWidth;
    this.camera.resize(el.clientWidth, el.clientHeight);
    // Folding the side column must not shift the map; a resized window keeps its center.
    const { left } = el.getBoundingClientRect();
    if (left !== this.elementLeft) this.camera.keepInPlace(left - this.elementLeft, oldWidth);
    this.elementLeft = left;
    this.app.renderer.resize(el.clientWidth, el.clientHeight);
    this.streamer.scheduleUpdate(this.camera);
  }

  private _pickAt(clientX: number, clientY: number): Pick {
    const rect = this.app.canvas.getBoundingClientRect();
    const world = this.camera.screenToWorld(clientX - rect.left, clientY - rect.top);
    const tolerance = Math.max(15, 20 / this.camera.zoom);
    return {
      world,
      asteroid: this.asteroidLayer.hitTest(world.x, world.y, tolerance),
      ownStation: this.stationInfo
        ? Math.hypot(world.x - this.stationInfo.x, world.y - this.stationInfo.y) <=
          this.activeStationRadius + 5
        : false,
      foreignStation: this.stationLayer.hitTest(world.x, world.y, tolerance),
      slot: this.sectorLayer.hitSlot(world.x, world.y, tolerance),
      frontier: this.sectorLayer.hitFrontier(world.x, world.y),
    };
  }

  private _onHover(pick: Pick) {
    const hoveredId = pick.asteroid?.id ?? null;
    if (hoveredId !== this._hoveredAsteroidId) {
      this._hoveredAsteroidId = hoveredId;
      this._redrawHoverRing();
    }

    this.stationLayer.setHoveredStationId(pick.foreignStation?.id ?? null);
    this.sectorLayer.setHover(pick.slot, pick.frontier);

    if (pick.ownStation !== this._hoveredStation) {
      this._hoveredStation = pick.ownStation;
      this._syncStationOverlay();
    }

    // Unified cursor callback
    const isHovering =
      hoveredId !== null ||
      pick.ownStation ||
      pick.foreignStation !== null ||
      pick.slot !== null ||
      pick.frontier !== null;
    if (isHovering !== this._isHoveringEntity) {
      this._isHoveringEntity = isHovering;
      this.onHoverEntityChange?.(isHovering);
    }
  }

  /** The station selection follows the panel through `setStationSelected`. */
  private _onClick(pick: Pick) {
    this.pendingStation = null; // the player's own click wins over a jump still loading
    this.sectorLayer.pointAt(null);
    if (pick.asteroid) this.onAsteroidClick?.(pick.asteroid.id);
    else if (pick.ownStation) this.onStationClick?.();
    else if (pick.foreignStation) this.onForeignStationClick?.(pick.foreignStation);
    else if (pick.slot) this.onSlotClick?.(pick.slot);
    else if (pick.frontier) this.onFrontierClick?.(pick.frontier);
    else this.onEmptyClick?.(pick.world.x, pick.world.y);
  }
}
