import {
  MAP_REGION_IDS,
  type CheckpointDef,
  type ColorBlindMode,
  type GameOptions,
  type InputDeviceKind,
  type MapRegionId,
  type MapRegionState,
  type MenuNavAction,
  type PickupKind,
  type Rect,
  type SceneId,
  type SimState,
  type Vec2,
  type WorldPickupDef,
  type WorldSceneDef,
} from '../contracts';
import {
  ALL_WORLD_SCENES,
  BIOME_POSTFX_PROFILES,
  BOSS_DEFS,
  RACE_COURSES,
  REGION_NAMES,
  SCENE_NAMES,
  WORLD_SCENES,
} from '../data';
import { getLatestGamepadAnalogSnapshot } from '../input/GamepadDriver';
import { renderControlGlyphSvg } from './Glyphs';

export interface MapOverlayCallbacks {
  onClose(): void;
  onTeleportToCheckpoint?(checkpointId: string, sceneId?: SceneId, pos?: Vec2): void;
}

export interface MapOverlayRenderState {
  readonly state: SimState;
  readonly options: GameOptions;
  readonly activeDevice: InputDeviceKind;
  readonly scene?: WorldSceneDef | null;
}

interface RegionGeometry {
  readonly region: MapRegionId;
  readonly rects: readonly Rect[];
  readonly labelPos: Vec2;
  readonly fillHex: string;
  readonly accentHex: string;
}

interface LandmarkPin {
  readonly id: string;
  readonly sceneId: SceneId;
  readonly label: string;
  readonly shortCode: string;
  readonly kind: 'town' | 'dungeon' | 'temple' | 'tower' | 'snow' | 'cave' | 'arena' | 'subzone';
  readonly pos: Vec2;
  readonly region: MapRegionId;
}

interface ProjectedCheckpoint {
  readonly def: CheckpointDef;
  readonly mapPos: Vec2;
  readonly sceneLabel: string;
  readonly regionLabel: string;
}

interface CollectiblePin {
  readonly id: string;
  readonly kind: PickupKind;
  readonly pos: Vec2;
  readonly count: number;
  readonly region: MapRegionId;
}

interface MapWorldTopology {
  readonly worldBounds: Rect;
  readonly regions: readonly RegionGeometry[];
  readonly landmarks: readonly LandmarkPin[];
  readonly portalAnchorByScene: ReadonlyMap<SceneId, Vec2>;
  readonly allCheckpoints: readonly ProjectedCheckpoint[];
}

const MIN_ZOOM = 0.7;
const MAX_ZOOM = 3.0;
const DRAG_THRESHOLD_PX = 5;

const SCAN_PICKUP_KINDS: ReadonlySet<PickupKind> = new Set([
  'HpShard',
  'EnergyCore',
  'Module',
  'Scarab',
  'LoreTablet',
  'MapFragment',
]);

const COMPLETION_PICKUP_KINDS: ReadonlySet<PickupKind> = new Set([
  'HpShard',
  'EnergyCore',
  'Module',
  'Scarab',
  'LoreTablet',
  'MapFragment',
  'Skill',
  'Power',
  'BulletNumber',
]);

const REGION_PALETTES: Record<MapRegionId, { fill: string; accent: string }> = {
  Green: { fill: BIOME_POSTFX_PROFILES.Overworld.groundPalette[0], accent: '#539445' },
  Beach: { fill: '#e8cb82', accent: '#3ba9d6' },
  Abyss: { fill: BIOME_POSTFX_PROFILES.Abyss.groundPalette[2], accent: '#7c62b5' },
  Forest: { fill: BIOME_POSTFX_PROFILES.Forest.groundPalette[0], accent: '#32633b' },
  Desert: { fill: BIOME_POSTFX_PROFILES.Desert.groundPalette[0], accent: '#c98849' },
  Swamp: { fill: BIOME_POSTFX_PROFILES.Swamp.groundPalette[0], accent: '#4d6638' },
  SunkenCity: { fill: BIOME_POSTFX_PROFILES.SunkenCity.groundPalette[0], accent: '#2c828f' },
  Junkyard: { fill: BIOME_POSTFX_PROFILES.Junkyard.groundPalette[2], accent: '#876d57' },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pointInRect(pos: Vec2, rect: Rect): boolean {
  return (
    pos.x >= rect.x &&
    pos.x <= rect.x + rect.w &&
    pos.y >= rect.y &&
    pos.y <= rect.y + rect.h
  );
}

function rectCenter(r: Rect): Vec2 {
  return { x: r.x + r.w * 0.5, y: r.y + r.h * 0.5 };
}

function unionRects(rects: readonly Rect[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.w > maxX) maxX = r.x + r.w;
    if (r.y + r.h > maxY) maxY = r.y + r.h;
  }
  if (!Number.isFinite(minX)) {
    return { x: -100, y: -80, w: 200, h: 160 };
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function resolveRegionForPoint(
  pos: Vec2,
  regions: readonly RegionGeometry[],
  fallback: MapRegionId = 'Green',
): MapRegionId {
  for (const r of regions) {
    for (const rect of r.rects) {
      if (pointInRect(pos, rect)) return r.region;
    }
  }
  // Nearest region center fallback
  let best = fallback;
  let bestDistSq = Infinity;
  for (const r of regions) {
    const dx = pos.x - r.labelPos.x;
    const dy = pos.y - r.labelPos.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      best = r.region;
    }
  }
  return best;
}

/**
 * Builds the 8-region Overworld map topology directly from `WORLD_SCENES`.
 * Automatically adapts between Wave 1 Overworld bounds and Wave 2's full 8-region Overworld
 * (`X[-296..260], Y[-252..264]`), guaranteeing all 8 `MAP_REGION_IDS` + Town/Cemetery/DeadVillage
 * + every Dungeon/Temple/Tower/Snow/Cave/Arena landmark appear cleanly.
 */
function buildMapWorldTopology(): MapWorldTopology {
  const ow = WORLD_SCENES.Overworld;

  // Group Overworld biomeZones by MapRegionId
  const zoneMap = new Map<MapRegionId, Rect[]>();
  for (const r of MAP_REGION_IDS) {
    zoneMap.set(r, []);
  }
  for (const z of ow.biomeZones) {
    if (z.regionId !== 'None') {
      zoneMap.get(z.regionId)?.push(z.bounds);
    }
  }

  const definedRegionCount = MAP_REGION_IDS.filter(
    (r) => (zoneMap.get(r)?.length ?? 0) > 0,
  ).length;

  const regions: RegionGeometry[] = [];
  if (definedRegionCount >= MAP_REGION_IDS.length) {
    // Full Wave 2 Overworld: every region comes directly from Overworld.biomeZones
    for (const region of MAP_REGION_IDS) {
      const rects = zoneMap.get(region) ?? [];
      const u = unionRects(rects);
      const pal = REGION_PALETTES[region];
      regions.push({
        region,
        rects,
        labelPos: rectCenter(u),
        fillHex: pal.fill,
        accentHex: pal.accent,
      });
    }
  } else {
    // Seamless 8-region interconnected atlas framing Wave 1 Overworld coordinates
    const fallbackRects: Record<MapRegionId, Rect> = {
      SunkenCity: { x: -116, y: 26, w: 66, h: 56 },
      Abyss: { x: -50, y: 34, w: 102, h: 52 },
      Desert: { x: 52, y: -18, w: 72, h: 98 },
      Forest: { x: -116, y: -22, w: 68, h: 48 },
      Green: { x: -48, y: -20, w: 100, h: 54 },
      Swamp: { x: -116, y: -84, w: 74, h: 62 },
      Junkyard: { x: -42, y: -84, w: 74, h: 64 },
      Beach: { x: 32, y: -84, w: 92, h: 66 },
    };

    for (const region of MAP_REGION_IDS) {
      const rect = fallbackRects[region];
      const pal = REGION_PALETTES[region];
      regions.push({
        region,
        rects: [rect],
        labelPos: rectCenter(rect),
        fillHex: pal.fill,
        accentHex: pal.accent,
      });
    }
  }

  const allRects: Rect[] = [ow.bounds];
  for (const r of regions) {
    allRects.push(...r.rects);
  }
  const worldBounds = unionRects(allRects);

  // Map each interior scene to its Overworld entrance portal position
  const portalAnchorByScene = new Map<SceneId, Vec2>();
  for (const portal of ow.portals) {
    if (!portalAnchorByScene.has(portal.toScene)) {
      portalAnchorByScene.set(portal.toScene, { x: portal.pos.x, y: portal.pos.y });
    }
  }

  // Landmarks: Town, Cemetery, DeadVillage + Dungeon1..5, Temple1..3, Tower, Snow, Cave, CaveExtra, CaveArena
  const landmarks: LandmarkPin[] = [];

  const townZone = ow.biomeZones.find((z) => z.biome === 'Town');
  const townPos = townZone ? rectCenter(townZone.bounds) : { x: 0, y: 0 };
  landmarks.push({
    id: 'lm_town',
    sceneId: 'Overworld',
    label: 'Emerald Town',
    shortCode: 'TOWN',
    kind: 'town',
    pos: townPos,
    region: 'Green',
  });

  const cemeteryZone = ow.biomeZones.find((z) => z.biome === 'Cemetery');
  const abyssRegion = regions.find((r) => r.region === 'Abyss');
  const swampRegion = regions.find((r) => r.region === 'Swamp');
  const cemeteryPos = cemeteryZone
    ? rectCenter(cemeteryZone.bounds)
    : {
        x: (abyssRegion?.labelPos.x ?? 0) - 24,
        y: (abyssRegion?.labelPos.y ?? 58) + 8,
      };
  landmarks.push({
    id: 'lm_cemetery',
    sceneId: 'Overworld',
    label: 'Cemetery',
    shortCode: 'CEM',
    kind: 'subzone',
    pos: cemeteryPos,
    region: resolveRegionForPoint(cemeteryPos, regions, 'Abyss'),
  });

  const deadVillageZone = ow.biomeZones.find((z) => z.biome === 'DeadVillage');
  const deadVillagePos = deadVillageZone
    ? rectCenter(deadVillageZone.bounds)
    : {
        x: (swampRegion?.labelPos.x ?? -74) + 12,
        y: (swampRegion?.labelPos.y ?? -52) + 8,
      };
  landmarks.push({
    id: 'lm_dead_village',
    sceneId: 'Overworld',
    label: 'Dead Village',
    shortCode: 'RUIN',
    kind: 'subzone',
    pos: deadVillagePos,
    region: resolveRegionForPoint(deadVillagePos, regions, 'Swamp'),
  });

  const sceneBadgeSpecs: readonly {
    sceneId: SceneId;
    shortCode: string;
    kind: LandmarkPin['kind'];
  }[] = [
    { sceneId: 'Dungeon1', shortCode: 'D1', kind: 'dungeon' },
    { sceneId: 'Dungeon2', shortCode: 'D2', kind: 'dungeon' },
    { sceneId: 'Dungeon3', shortCode: 'D3', kind: 'dungeon' },
    { sceneId: 'Dungeon4', shortCode: 'D4', kind: 'dungeon' },
    { sceneId: 'Dungeon5', shortCode: 'D5', kind: 'dungeon' },
    { sceneId: 'Temple1', shortCode: 'T1', kind: 'temple' },
    { sceneId: 'Temple2', shortCode: 'T2', kind: 'temple' },
    { sceneId: 'Temple3', shortCode: 'T3', kind: 'temple' },
    { sceneId: 'Tower', shortCode: 'SP', kind: 'tower' },
    { sceneId: 'Snow', shortCode: 'SN', kind: 'snow' },
    { sceneId: 'Cave', shortCode: 'CV', kind: 'cave' },
    { sceneId: 'CaveExtra', shortCode: 'GR', kind: 'cave' },
    { sceneId: 'CaveArena', shortCode: 'AR', kind: 'arena' },
  ];

  for (const spec of sceneBadgeSpecs) {
    const anchor = portalAnchorByScene.get(spec.sceneId);
    if (!anchor) continue;
    const sc = WORLD_SCENES[spec.sceneId];
    const reg =
      sc.defaultRegion !== 'None'
        ? sc.defaultRegion
        : resolveRegionForPoint(anchor, regions, 'Green');
    landmarks.push({
      id: `lm_${spec.sceneId}`,
      sceneId: spec.sceneId,
      label: SCENE_NAMES[spec.sceneId] ?? sc.displayName,
      shortCode: spec.shortCode,
      kind: spec.kind,
      pos: anchor,
      region: reg,
    });
  }

  // Gather all checkpoints across all playable scenes and project interior ones near their portal anchor
  const allCheckpoints: ProjectedCheckpoint[] = [];
  for (const sc of ALL_WORLD_SCENES) {
    if (!sc.playable) continue;
    const anchor = portalAnchorByScene.get(sc.id);
    for (let i = 0; i < sc.checkpoints.length; i++) {
      const cp = sc.checkpoints[i];
      let mapPos: Vec2;
      if (sc.id === 'Overworld') {
        mapPos = { x: cp.pos.x, y: cp.pos.y };
      } else if (anchor) {
        const angle = (i * 1.15) - 0.55;
        mapPos = {
          x: anchor.x + Math.cos(angle) * 5.2,
          y: anchor.y + Math.sin(angle) * 5.2,
        };
      } else {
        mapPos = { x: 0, y: -14 - i * 4 };
      }
      const regName =
        cp.regionId !== 'None'
          ? REGION_NAMES[cp.regionId] ?? cp.regionId
          : SCENE_NAMES[sc.id] ?? sc.displayName;
      allCheckpoints.push({
        def: cp,
        mapPos,
        sceneLabel: SCENE_NAMES[sc.id] ?? sc.displayName,
        regionLabel: regName,
      });
    }
  }

  return {
    worldBounds,
    regions,
    landmarks,
    portalAnchorByScene,
    allCheckpoints,
  };
}

function getColorBlindMapPalette(mode: ColorBlindMode): {
  beacon: string;
  beaconSelected: string;
  cleared: string;
  bossAlert: string;
  scanPin: string;
  scanRing: string;
  player: string;
} {
  if (mode === 'protanopia' || mode === 'deuteranopia') {
    return {
      beacon: '#00a8e8',
      beaconSelected: '#ffd23f',
      cleared: '#2196f3',
      bossAlert: '#e040fb',
      scanPin: '#ffea00',
      scanRing: '#40c4ff',
      player: '#fff176',
    };
  }
  if (mode === 'tritanopia') {
    return {
      beacon: '#00d2b4',
      beaconSelected: '#ff6e7f',
      cleared: '#00c4a7',
      bossAlert: '#ff3355',
      scanPin: '#ff90a8',
      scanRing: '#5ef2db',
      player: '#ffffff',
    };
  }
  if (mode === 'high_contrast') {
    return {
      beacon: '#00f5d4',
      beaconSelected: '#ffea00',
      cleared: '#00e676',
      bossAlert: '#ff1744',
      scanPin: '#ffea00',
      scanRing: '#00e5ff',
      player: '#ffffff',
    };
  }
  return {
    beacon: '#30c7a3',
    beaconSelected: '#ffad51',
    cleared: '#2ec88b',
    bossAlert: '#ef4b5b',
    scanPin: '#ffd95e',
    scanRing: '#5cd8f1',
    player: '#ffe173',
  };
}

/**
 * Full Interactive Zoomable 8-Region Storybook World Map Overlay (`mode === 'Map'`).
 *
 * Features:
 * - Parchment & inked 8-region Overworld (`Locked` fog / `Unlocked` biome / `Scanned` golden shimmer)
 * - Pan & Zoom (`0.7x..3.0x`): Mouse wheel, click-drag, Touch drag/pinch, `+`/`-`/`Reset`, Gamepad LS/LT/RT
 * - Live directional player ship marker + current scene badge
 * - Discovered Checkpoint Beacons with click/D-Pad selection & `Teleport` fast-travel
 * - `Compass` module overlay: cleared checkmarks over bosses/dungeons/temples/races + objective beacons
 * - `CollectableScan` module overlay: per-region completion `%` badges + pulsing uncollected pickup pins
 */
export class MapOverlay {
  private readonly callbacks: MapOverlayCallbacks;
  private readonly topology: MapWorldTopology;

  private rootEl: HTMLDivElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;
  private zoomReadoutEl: HTMLSpanElement | null = null;
  private sceneBadgeEl: HTMLSpanElement | null = null;
  private moduleBadgesEl: HTMLDivElement | null = null;
  private beaconListEl: HTMLDivElement | null = null;
  private selectedCardEl: HTMLDivElement | null = null;
  private footerHintsEl: HTMLDivElement | null = null;

  private visible = false;
  private lastState: MapOverlayRenderState | null = null;
  private lastDomSig = '';
  private lastFrameMs = 0;
  private animPhase = 0;

  // Interactive camera transform
  private zoom = 1.0;
  private panX = 0; // world-space offset from worldBounds center
  private panY = 0;

  // Checkpoint selection
  private selectedCheckpointId: string | null = null;
  private hoveredCheckpointId: string | null = null;

  // Pointer drag & pinch state
  private readonly activePointers = new Map<number, { x: number; y: number }>();
  private dragPointerId: number | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragStartPanX = 0;
  private dragStartPanY = 0;
  private didDrag = false;
  private pinchStartDist = 0;
  private pinchStartZoom = 1.0;

  // Canvas-projected beacon screen positions for crisp click/tap hit testing
  private projectedBeaconScreens: { cp: ProjectedCheckpoint; sx: number; sy: number }[] = [];

  private readonly handleKeyDownBound: (e: KeyboardEvent) => void;

  constructor(callbacks: MapOverlayCallbacks) {
    this.callbacks = callbacks;
    this.topology = buildMapWorldTopology();
    this.handleKeyDownBound = this.onWindowKeyDown.bind(this);
  }

  getZoom(): number {
    return this.zoom;
  }

  getPan(): Vec2 {
    return { x: this.panX, y: this.panY };
  }

  setZoom(nextZoom: number): void {
    this.zoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
    this.clampPan();
    this.updateZoomReadout();
    this.drawCanvas();
  }

  resetView(): void {
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.updateZoomReadout();
    this.drawCanvas();
  }

  mount(parent: HTMLElement): void {
    if (typeof document === 'undefined') return;
    this.dispose();

    const root = document.createElement('div');
    root.className = 'km-screen-backdrop km-worldmap-screen';
    root.style.display = 'none';
    root.innerHTML = `
      <div class="km-modal-panel km-worldmap-panel" role="dialog" aria-label="Interactive World Map">
        <div class="km-modal-header km-worldmap-header">
          <div class="km-worldmap-title-group">
            <h2 class="km-modal-title">Atlas of the Frontier</h2>
            <div class="km-worldmap-meta-row">
              <span class="km-pill-tag km-worldmap-scene-badge"></span>
              <div class="km-worldmap-module-badges"></div>
            </div>
          </div>
          <div class="km-worldmap-toolbar">
            <button type="button" class="km-btn km-btn-sm" data-map-action="zoom-out" data-ui-interactive="true" title="Zoom Out (−)">−</button>
            <span class="km-worldmap-zoom-val">100%</span>
            <button type="button" class="km-btn km-btn-sm" data-map-action="zoom-in" data-ui-interactive="true" title="Zoom In (+)">+</button>
            <button type="button" class="km-btn km-btn-sm" data-map-action="reset-view" data-ui-interactive="true" title="Reset View (0)">Reset</button>
            <button type="button" class="km-btn km-btn-secondary km-btn-sm" data-map-action="close" data-ui-interactive="true">Close</button>
          </div>
        </div>

        <div class="km-worldmap-layout">
          <div class="km-worldmap-canvas-frame">
            <canvas class="km-worldmap-canvas" width="760" height="460"></canvas>
            <div class="km-worldmap-legend" aria-label="Map Legend">
              <span class="km-legend-item"><i class="km-legend-dot km-ld-player"></i>Ship</span>
              <span class="km-legend-item"><i class="km-legend-dot km-ld-beacon"></i>Beacon</span>
              <span class="km-legend-item"><i class="km-legend-dot km-ld-dungeon"></i>Dungeon/Temple</span>
              <span class="km-legend-item"><i class="km-legend-dot km-ld-cleared"></i>Cleared (Compass)</span>
              <span class="km-legend-item"><i class="km-legend-dot km-ld-scan"></i>Pickup (Scan)</span>
            </div>
          </div>

          <aside class="km-worldmap-sidebar">
            <div class="km-worldmap-selected-card"></div>
            <div class="km-worldmap-beacons-head">
              <strong>Discovered Beacons</strong>
            </div>
            <div class="km-worldmap-beacon-list km-modal-scroll-body"></div>
          </aside>
        </div>

        <div class="km-modal-footer-hints km-worldmap-footer"></div>
      </div>
    `;

    root.addEventListener('click', (e) => this.handleDomClick(e));

    const canvas = root.querySelector('.km-worldmap-canvas') as HTMLCanvasElement | null;
    if (canvas) {
      canvas.addEventListener('wheel', (e) => this.onCanvasWheel(e), { passive: false });
      canvas.addEventListener('pointerdown', (e) => this.onCanvasPointerDown(e));
      canvas.addEventListener('pointermove', (e) => this.onCanvasPointerMove(e));
      canvas.addEventListener('pointerup', (e) => this.onCanvasPointerUp(e));
      canvas.addEventListener('pointercancel', (e) => this.onCanvasPointerUp(e));
      canvas.addEventListener('dblclick', (e) => this.onCanvasDblClick(e));
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.handleKeyDownBound);
    }

    parent.appendChild(root);

    this.rootEl = root;
    this.canvasEl = canvas;
    this.zoomReadoutEl = root.querySelector('.km-worldmap-zoom-val');
    this.sceneBadgeEl = root.querySelector('.km-worldmap-scene-badge');
    this.moduleBadgesEl = root.querySelector('.km-worldmap-module-badges');
    this.beaconListEl = root.querySelector('.km-worldmap-beacon-list');
    this.selectedCardEl = root.querySelector('.km-worldmap-selected-card');
    this.footerHintsEl = root.querySelector('.km-worldmap-footer');
  }

  setVisible(visible: boolean): void {
    if (!this.rootEl) return;
    const wasVisible = this.visible;
    this.visible = visible;
    this.rootEl.style.display = visible ? 'flex' : 'none';
    if (visible && !wasVisible) {
      this.lastFrameMs = this.now();
      this.activePointers.clear();
      this.dragPointerId = null;
      if (this.lastState) {
        this.ensureValidSelection(this.lastState.state);
        this.focusOnPlayer(this.lastState.state, false);
        this.lastDomSig = '';
        this.renderDomPanels(this.lastState);
        this.drawCanvas();
      }
    }
  }

  update(rs: MapOverlayRenderState): void {
    this.lastState = rs;
    if (!this.rootEl || !this.visible) return;

    const nowMs = this.now();
    const dt = this.lastFrameMs > 0 ? Math.min(0.1, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000)) : 0.016;
    this.lastFrameMs = nowMs;
    this.animPhase += dt;

    // Smooth Gamepad Left-Stick pan & LT/RT calibrated zoom
    this.stepGamepadPanZoom(dt, nowMs);

    this.ensureValidSelection(rs.state);

    const domSig = this.computeDomSignature(rs);
    if (domSig !== this.lastDomSig) {
      this.lastDomSig = domSig;
      this.renderDomPanels(rs);
    }

    this.drawCanvas();
  }

  handleMenuNav(action: MenuNavAction): void {
    const rs = this.lastState;
    if (!rs) return;

    if (action === 'cancel') {
      this.callbacks.onClose();
      return;
    }

    // If Gamepad Left-Stick is actively panning (without D-Pad held), don't jump checkpoint selection on stick repeat
    const snap = getLatestGamepadAnalogSnapshot();
    const isGamepad =
      rs.activeDevice === 'xbox' ||
      rs.activeDevice === 'playstation' ||
      rs.activeDevice === 'switch' ||
      rs.activeDevice === 'gamepad_generic';
    if (
      isGamepad &&
      snap.connected &&
      !snap.dpadHeld &&
      Math.hypot(snap.stickX, snap.stickY) >= 0.4 &&
      (action === 'up' || action === 'down' || action === 'left' || action === 'right')
    ) {
      return;
    }

    const discovered = this.getDiscoveredCheckpoints(rs.state);
    if (action === 'confirm') {
      const selected = discovered.find((c) => c.def.id === this.selectedCheckpointId);
      if (selected && this.canTeleport(rs.state)) {
        this.triggerTeleport(selected);
      } else {
        this.callbacks.onClose();
      }
      return;
    }

    if (discovered.length === 0) return;

    let idx = discovered.findIndex((c) => c.def.id === this.selectedCheckpointId);
    if (idx < 0) idx = 0;

    if (action === 'up' || action === 'left' || action === 'tabLeft') {
      idx = (idx - 1 + discovered.length) % discovered.length;
    } else if (action === 'down' || action === 'right' || action === 'tabRight') {
      idx = (idx + 1) % discovered.length;
    } else {
      return;
    }

    const next = discovered[idx];
    if (next) {
      this.selectedCheckpointId = next.def.id;
      this.centerOnWorldPos(next.mapPos);
      this.lastDomSig = '';
      this.renderDomPanels(rs);
      this.drawCanvas();
    }
  }

  dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleKeyDownBound);
    }
    if (this.rootEl && this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.rootEl = null;
    this.canvasEl = null;
    this.zoomReadoutEl = null;
    this.sceneBadgeEl = null;
    this.moduleBadgesEl = null;
    this.beaconListEl = null;
    this.selectedCardEl = null;
    this.footerHintsEl = null;
    this.activePointers.clear();
    this.projectedBeaconScreens = [];
    this.lastDomSig = '';
    this.visible = false;
  }

  // ===========================================================================
  // Interaction Handlers (Mouse Wheel, Drag, Touch Pinch, Gamepad, Keyboard)
  // ===========================================================================

  private stepGamepadPanZoom(dt: number, nowMs: number): void {
    const snap = getLatestGamepadAnalogSnapshot();
    if (!snap.connected || nowMs - snap.timestampMs > 300) return;

    let changed = false;
    const wb = this.topology.worldBounds;
    const panSpeed = Math.max(wb.w, wb.h) * 0.55;

    if (Math.hypot(snap.stickX, snap.stickY) > 0.14) {
      // stickX +right -> move map center right; stickY +down -> move map center down (-worldY)
      this.panX += (snap.stickX * panSpeed * dt) / this.zoom;
      this.panY -= (snap.stickY * panSpeed * dt) / this.zoom;
      changed = true;
    }

    if (snap.rightTrigger > 0.08) {
      this.zoom = clamp(this.zoom * (1 + snap.rightTrigger * 1.35 * dt), MIN_ZOOM, MAX_ZOOM);
      changed = true;
    }
    if (snap.leftTrigger > 0.08) {
      this.zoom = clamp(this.zoom / (1 + snap.leftTrigger * 1.35 * dt), MIN_ZOOM, MAX_ZOOM);
      changed = true;
    }

    if (changed) {
      this.clampPan();
      this.updateZoomReadout();
    }
  }

  private onWindowKeyDown(e: KeyboardEvent): void {
    if (!this.visible) return;
    if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
      e.preventDefault();
      this.setZoom(this.zoom * 1.2);
    } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
      e.preventDefault();
      this.setZoom(this.zoom / 1.2);
    } else if (e.key === '0' || e.code === 'Numpad0') {
      e.preventDefault();
      this.resetView();
    }
  }

  private handleDomClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target || !this.lastState) return;

    const btn = target.closest('[data-map-action]') as HTMLElement | null;
    if (!btn) return;
    const action = btn.getAttribute('data-map-action');

    switch (action) {
      case 'close':
        this.callbacks.onClose();
        break;
      case 'zoom-in':
        this.setZoom(this.zoom * 1.22);
        break;
      case 'zoom-out':
        this.setZoom(this.zoom / 1.22);
        break;
      case 'reset-view':
        this.resetView();
        break;
      case 'select-cp': {
        const cpId = btn.getAttribute('data-cp-id');
        if (cpId) {
          const found = this.getDiscoveredCheckpoints(this.lastState.state).find(
            (c) => c.def.id === cpId,
          );
          if (found) {
            const wasAlreadySelected = this.selectedCheckpointId === cpId;
            this.selectedCheckpointId = cpId;
            this.centerOnWorldPos(found.mapPos);
            this.lastDomSig = '';
            this.renderDomPanels(this.lastState);
            this.drawCanvas();
            if (wasAlreadySelected && this.canTeleport(this.lastState.state)) {
              this.triggerTeleport(found);
            }
          }
        }
        break;
      }
      case 'teleport-selected': {
        const cpId = btn.getAttribute('data-cp-id') ?? this.selectedCheckpointId;
        if (cpId && this.canTeleport(this.lastState.state)) {
          const found = this.getDiscoveredCheckpoints(this.lastState.state).find(
            (c) => c.def.id === cpId,
          );
          if (found) {
            this.triggerTeleport(found);
          }
        }
        break;
      }
      default:
        break;
    }
  }

  private onCanvasWheel(e: WheelEvent): void {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const prevZoom = this.zoom;
    const nextZoom = clamp(prevZoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(nextZoom - prevZoom) < 1e-4) return;

    // Zoom smoothly toward mouse cursor position on canvas
    const canvas = this.canvasEl;
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      const cx = (e.clientX - rect.left) * (canvas.width / Math.max(1, rect.width));
      const cy = (e.clientY - rect.top) * (canvas.height / Math.max(1, rect.height));
      const before = this.screenToWorld(cx, cy, canvas.width, canvas.height, prevZoom);
      this.zoom = nextZoom;
      const after = this.screenToWorld(cx, cy, canvas.width, canvas.height, nextZoom);
      this.panX += before.x - after.x;
      this.panY += before.y - after.y;
    } else {
      this.zoom = nextZoom;
    }

    this.clampPan();
    this.updateZoomReadout();
    this.drawCanvas();
  }

  private onCanvasPointerDown(e: PointerEvent): void {
    const canvas = this.canvasEl;
    if (!canvas) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic PointerEvent capture errors in tests
    }

    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 1) {
      this.dragPointerId = e.pointerId;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.dragStartPanX = this.panX;
      this.dragStartPanY = this.panY;
      this.didDrag = false;
    } else if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.pinchStartDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      this.pinchStartZoom = this.zoom;
      this.didDrag = true;
    }
  }

  private onCanvasPointerMove(e: PointerEvent): void {
    const canvas = this.canvasEl;
    if (!canvas) return;

    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (this.pinchStartDist > 0 && dist > 10) {
        this.zoom = clamp(this.pinchStartZoom * (dist / this.pinchStartDist), MIN_ZOOM, MAX_ZOOM);
        this.clampPan();
        this.updateZoomReadout();
        this.drawCanvas();
      }
      return;
    }

    if (this.dragPointerId === e.pointerId) {
      const dxPx = e.clientX - this.dragStartX;
      const dyPx = e.clientY - this.dragStartY;
      if (Math.hypot(dxPx, dyPx) >= DRAG_THRESHOLD_PX) {
        this.didDrag = true;
      }
      if (this.didDrag) {
        const rect = canvas.getBoundingClientRect();
        const scale = this.computeBaseScale(canvas.width, canvas.height) * this.zoom;
        const pxToCanvasX = canvas.width / Math.max(1, rect.width);
        const pxToCanvasY = canvas.height / Math.max(1, rect.height);
        this.panX = this.dragStartPanX - (dxPx * pxToCanvasX) / scale;
        this.panY = this.dragStartPanY + (dyPx * pxToCanvasY) / scale;
        this.clampPan();
        this.drawCanvas();
      }
      return;
    }

    // Hover feedback for checkpoint pins
    const hit = this.hitTestBeacon(e.clientX, e.clientY);
    const nextHover = hit ? hit.def.id : null;
    if (nextHover !== this.hoveredCheckpointId) {
      this.hoveredCheckpointId = nextHover;
      canvas.style.cursor = nextHover ? 'pointer' : 'grab';
      this.drawCanvas();
    }
  }

  private onCanvasPointerUp(e: PointerEvent): void {
    this.activePointers.delete(e.pointerId);
    const wasDrag = this.didDrag;
    if (this.dragPointerId === e.pointerId) {
      this.dragPointerId = null;
    }
    if (this.activePointers.size < 2) {
      this.pinchStartDist = 0;
    }

    if (!wasDrag && this.lastState) {
      const hit = this.hitTestBeacon(e.clientX, e.clientY);
      if (hit) {
        const alreadySelected = this.selectedCheckpointId === hit.def.id;
        this.selectedCheckpointId = hit.def.id;
        this.lastDomSig = '';
        this.renderDomPanels(this.lastState);
        this.drawCanvas();
        if (alreadySelected && this.canTeleport(this.lastState.state)) {
          this.triggerTeleport(hit);
        }
      }
    }
  }

  private onCanvasDblClick(e: MouseEvent): void {
    if (!this.lastState) return;
    const hit = this.hitTestBeacon(e.clientX, e.clientY);
    if (hit && this.canTeleport(this.lastState.state)) {
      this.selectedCheckpointId = hit.def.id;
      this.triggerTeleport(hit);
    }
  }

  private hitTestBeacon(clientX: number, clientY: number): ProjectedCheckpoint | null {
    const canvas = this.canvasEl;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = (clientX - rect.left) * (canvas.width / Math.max(1, rect.width));
    const sy = (clientY - rect.top) * (canvas.height / Math.max(1, rect.height));

    let best: ProjectedCheckpoint | null = null;
    let bestDistSq = 22 * 22;
    for (const item of this.projectedBeaconScreens) {
      const dx = item.sx - sx;
      const dy = item.sy - sy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        best = item.cp;
      }
    }
    return best;
  }

  // ===========================================================================
  // State Queries & Helpers
  // ===========================================================================

  private canTeleport(state: SimState): boolean {
    return Boolean(state.player.modulesOwned.Teleport || state.player.modulesEquipped.Teleport);
  }

  private triggerTeleport(cp: ProjectedCheckpoint): void {
    this.callbacks.onTeleportToCheckpoint?.(cp.def.id, cp.def.sceneId, {
      x: cp.def.pos.x,
      y: cp.def.pos.y,
    });
  }

  private getDiscoveredCheckpoints(state: SimState): ProjectedCheckpoint[] {
    return this.topology.allCheckpoints.filter((cp) =>
      Boolean(state.discoveredCheckpoints[cp.def.id]),
    );
  }

  private ensureValidSelection(state: SimState): void {
    const discovered = this.getDiscoveredCheckpoints(state);
    if (discovered.length === 0) {
      this.selectedCheckpointId = null;
      return;
    }
    if (
      this.selectedCheckpointId &&
      discovered.some((c) => c.def.id === this.selectedCheckpointId)
    ) {
      return;
    }
    const active = discovered.find((c) => c.def.id === state.activeCheckpointId);
    this.selectedCheckpointId = active ? active.def.id : discovered[0].def.id;
  }

  private focusOnPlayer(state: SimState, keepZoom = true): void {
    if (!keepZoom) {
      this.zoom = 1.0;
    }
    const playerPos = this.getPlayerOverworldPos(state);
    const center = rectCenter(this.topology.worldBounds);
    this.panX = (playerPos.x - center.x) * 0.25;
    this.panY = (playerPos.y - center.y) * 0.25;
    this.clampPan();
    this.updateZoomReadout();
  }

  private centerOnWorldPos(pos: Vec2): void {
    if (this.zoom <= 1.05) return;
    const center = rectCenter(this.topology.worldBounds);
    this.panX = pos.x - center.x;
    this.panY = pos.y - center.y;
    this.clampPan();
  }

  private getPlayerOverworldPos(state: SimState): Vec2 {
    if (state.sceneId === 'Overworld') {
      return { x: state.player.pos.x, y: state.player.pos.y };
    }
    const anchor = this.topology.portalAnchorByScene.get(state.sceneId);
    if (anchor) return anchor;
    return { x: 0, y: 0 };
  }

  private computeRegionCompletion(state: SimState): Record<MapRegionId, { collected: number; total: number; pct: number }> {
    const counts = {} as Record<MapRegionId, { collected: number; total: number; pct: number }>;
    for (const r of MAP_REGION_IDS) {
      counts[r] = { collected: 0, total: 0, pct: 0 };
    }

    for (const sc of ALL_WORLD_SCENES) {
      if (!sc.playable) continue;
      for (const pk of sc.pickups) {
        if (!COMPLETION_PICKUP_KINDS.has(pk.kind)) continue;
        const reg = this.resolvePickupRegion(sc, pk);
        const bucket = counts[reg];
        bucket.total += 1;
        if (state.collectedWorldPickups[pk.id]) {
          bucket.collected += 1;
        }
      }
    }

    for (const r of MAP_REGION_IDS) {
      const b = counts[r];
      b.pct = b.total > 0 ? Math.round((b.collected / b.total) * 100) : 100;
    }
    return counts;
  }

  private collectUncollectedScanPins(state: SimState): CollectiblePin[] {
    const pins: CollectiblePin[] = [];
    const ow = WORLD_SCENES.Overworld;

    // Exact-coordinate Overworld pickups
    for (const pk of ow.pickups) {
      if (!SCAN_PICKUP_KINDS.has(pk.kind)) continue;
      if (state.collectedWorldPickups[pk.id]) continue;
      const reg = this.resolvePickupRegion(ow, pk);
      pins.push({
        id: pk.id,
        kind: pk.kind,
        pos: pk.pos,
        count: 1,
        region: reg,
      });
    }

    // Interior scene uncollected pickups grouped near each scene's Overworld portal entrance
    for (const sc of ALL_WORLD_SCENES) {
      if (!sc.playable || sc.id === 'Overworld') continue;
      const anchor = this.topology.portalAnchorByScene.get(sc.id);
      if (!anchor) continue;
      const remaining = sc.pickups.filter(
        (pk) => SCAN_PICKUP_KINDS.has(pk.kind) && !state.collectedWorldPickups[pk.id],
      );
      if (remaining.length === 0) continue;
      const reg =
        sc.defaultRegion !== 'None'
          ? sc.defaultRegion
          : resolveRegionForPoint(anchor, this.topology.regions, 'Green');
      pins.push({
        id: `scan_${sc.id}`,
        kind: remaining[0].kind,
        pos: { x: anchor.x + 4.4, y: anchor.y + 4.0 },
        count: remaining.length,
        region: reg,
      });
    }

    return pins;
  }

  private resolvePickupRegion(scene: WorldSceneDef, pk: WorldPickupDef): MapRegionId {
    if (scene.id === 'Overworld') {
      return resolveRegionForPoint(pk.pos, this.topology.regions, 'Green');
    }
    if (scene.defaultRegion !== 'None') {
      return scene.defaultRegion;
    }
    const anchor = this.topology.portalAnchorByScene.get(scene.id);
    return anchor ? resolveRegionForPoint(anchor, this.topology.regions, 'Green') : 'Green';
  }

  private isSceneCleared(state: SimState, sceneId: SceneId): boolean {
    const sc = WORLD_SCENES[sceneId];
    if (!sc) return false;
    if (sceneId === 'Dungeon4') {
      // Monument of Silence has zero live bosses — cleared once its monument lore tablet is claimed
      return sc.pickups.some((p) => p.kind === 'LoreTablet' && state.collectedWorldPickups[p.id]);
    }
    if (sceneId === 'CaveArena') {
      return state.arena.stageCleared.every(Boolean);
    }
    if (sc.bossIds.length === 0) return false;
    return sc.bossIds.every((id) => Boolean(state.defeatedBosses[id]));
  }

  // ===========================================================================
  // DOM Sidebar, Header & Legend Sync
  // ===========================================================================

  private computeDomSignature(rs: MapOverlayRenderState): string {
    const s = rs.state;
    const regSig = MAP_REGION_IDS.map((r) => s.unlockedRegions[r]).join(',');
    const cpSig = Object.keys(s.discoveredCheckpoints)
      .filter((k) => s.discoveredCheckpoints[k])
      .sort()
      .join(',');
    const modSig = `${s.player.modulesOwned.Teleport ? 1 : 0}${s.player.modulesEquipped.Teleport ? 1 : 0}${s.player.modulesEquipped.Compass ? 1 : 0}${s.player.modulesEquipped.CollectableScan ? 1 : 0}`;
    return `${s.sceneId}:${s.regionId}:${s.activeCheckpointId}:${this.selectedCheckpointId ?? ''}|${regSig}|${cpSig}|${modSig}|${rs.activeDevice}|${rs.options.keybinds.map ?? ''}`;
  }

  private updateZoomReadout(): void {
    if (this.zoomReadoutEl) {
      this.zoomReadoutEl.textContent = `${Math.round(this.zoom * 100)}%`;
    }
  }

  private renderDomPanels(rs: MapOverlayRenderState): void {
    const { state, options, activeDevice } = rs;
    const canTp = this.canTeleport(state);
    const compassOn = Boolean(state.player.modulesEquipped.Compass);
    const scanOn = Boolean(state.player.modulesEquipped.CollectableScan);

    this.updateZoomReadout();

    if (this.sceneBadgeEl) {
      const sceneLabel = SCENE_NAMES[state.sceneId] ?? state.sceneId;
      const regLabel =
        state.regionId !== 'None' ? ` · ${REGION_NAMES[state.regionId] ?? state.regionId}` : '';
      this.sceneBadgeEl.textContent = `Current: ${sceneLabel}${regLabel}`;
    }

    if (this.moduleBadgesEl) {
      const chips: string[] = [];
      if (compassOn) {
        chips.push('<span class="km-pill-tag km-pill-teal">Compass Active</span>');
      }
      if (scanOn) {
        chips.push('<span class="km-pill-tag km-pill-gold">Scanner Active</span>');
      }
      if (canTp) {
        chips.push('<span class="km-pill-tag km-pill-teal">Fast-Travel Ready</span>');
      }
      this.moduleBadgesEl.innerHTML = chips.join('');
    }

    const discovered = this.getDiscoveredCheckpoints(state);
    const selected = discovered.find((c) => c.def.id === this.selectedCheckpointId) ?? null;

    if (this.selectedCardEl) {
      if (selected) {
        const isHere = selected.def.id === state.activeCheckpointId;
        this.selectedCardEl.innerHTML = `
          <div class="km-map-selected-head">
            <span class="km-map-selected-kicker">${isHere ? 'ACTIVE BEACON' : 'SELECTED BEACON'}</span>
            <strong>${this.escapeHtml(selected.def.displayName)}</strong>
            <span class="km-map-selected-sub">${this.escapeHtml(selected.sceneLabel)} · ${this.escapeHtml(selected.regionLabel)}</span>
          </div>
          <button type="button" class="km-btn km-btn-block ${canTp ? 'km-btn-teal' : 'km-btn-secondary'}"
            data-map-action="teleport-selected" data-cp-id="${this.escapeHtml(selected.def.id)}"
            data-ui-interactive="true" ${canTp ? '' : 'disabled'}>
            ${canTp ? `${renderControlGlyphSvg('confirm', activeDevice, options.keybinds, 17)} Fast-Travel Here` : 'Recall Beacon Module Needed'}
          </button>
        `;
      } else {
        this.selectedCardEl.innerHTML = `
          <div class="km-map-selected-head">
            <span class="km-map-selected-kicker">WAYPOINTS</span>
            <strong>No Beacons Discovered</strong>
            <span class="km-map-selected-sub">Fly near shrine beacons to attune fast-travel points.</span>
          </div>
        `;
      }
    }

    if (this.beaconListEl) {
      if (discovered.length === 0) {
        this.beaconListEl.innerHTML =
          '<div class="km-empty-notice">No discovered beacons yet.</div>';
      } else {
        this.beaconListEl.innerHTML = discovered
          .map((cp) => {
            const isSel = cp.def.id === this.selectedCheckpointId;
            const isActive = cp.def.id === state.activeCheckpointId;
            return `
              <button type="button"
                class="km-map-beacon-item ${isSel ? 'km-focused km-beacon-selected' : ''}"
                data-map-action="select-cp"
                data-cp-id="${this.escapeHtml(cp.def.id)}"
                data-active="${isActive}"
                data-ui-interactive="true">
                <span class="km-beacon-dot" data-active="${isActive}"></span>
                <span class="km-beacon-copy">
                  <strong>${this.escapeHtml(cp.def.displayName)}</strong>
                  <span>${this.escapeHtml(cp.sceneLabel)}</span>
                </span>
                ${isActive ? '<span class="km-beacon-here">HERE</span>' : ''}
              </button>
            `;
          })
          .join('');
      }
    }

    if (this.footerHintsEl) {
      const isGamepad =
        activeDevice === 'xbox' ||
        activeDevice === 'playstation' ||
        activeDevice === 'switch' ||
        activeDevice === 'gamepad_generic';
      const panZoomHint = isGamepad
        ? `<span class="km-hint-item">${renderControlGlyphSvg('move', activeDevice, options.keybinds, 18)} Pan</span>
           <span class="km-hint-item">${renderControlGlyphSvg('boost', activeDevice, options.keybinds, 18)}/${renderControlGlyphSvg('fire', activeDevice, options.keybinds, 18)} Zoom</span>`
        : `<span class="km-hint-item">Drag Pan · Wheel / + − Zoom</span>`;

      this.footerHintsEl.innerHTML = `
        ${panZoomHint}
        <span class="km-hint-item">${renderControlGlyphSvg('confirm', activeDevice, options.keybinds, 18)} ${canTp ? 'Teleport to Beacon' : 'Inspect Beacon'}</span>
        <span class="km-hint-item">${renderControlGlyphSvg('map', activeDevice, options.keybinds, 18)} / ${renderControlGlyphSvg('cancel', activeDevice, options.keybinds, 18)} Close Map</span>
      `;
    }
  }

  // ===========================================================================
  // Storybook Canvas Renderer
  // ===========================================================================

  private computeBaseScale(cw: number, ch: number): number {
    const wb = this.topology.worldBounds;
    const padX = 36;
    const padY = 34;
    const sx = (cw - padX * 2) / Math.max(1, wb.w);
    const sy = (ch - padY * 2) / Math.max(1, wb.h);
    return Math.min(sx, sy);
  }

  private worldToScreen(
    wx: number,
    wy: number,
    cw: number,
    ch: number,
    zoomOverride = this.zoom,
  ): Vec2 {
    const wb = this.topology.worldBounds;
    const centerX = wb.x + wb.w * 0.5 + this.panX;
    const centerY = wb.y + wb.h * 0.5 + this.panY;
    const scale = this.computeBaseScale(cw, ch) * zoomOverride;
    return {
      x: cw * 0.5 + (wx - centerX) * scale,
      y: ch * 0.5 - (wy - centerY) * scale,
    };
  }

  private screenToWorld(
    sx: number,
    sy: number,
    cw: number,
    ch: number,
    zoomOverride = this.zoom,
  ): Vec2 {
    const wb = this.topology.worldBounds;
    const centerX = wb.x + wb.w * 0.5 + this.panX;
    const centerY = wb.y + wb.h * 0.5 + this.panY;
    const scale = this.computeBaseScale(cw, ch) * zoomOverride;
    return {
      x: centerX + (sx - cw * 0.5) / scale,
      y: centerY - (sy - ch * 0.5) / scale,
    };
  }

  private clampPan(): void {
    const wb = this.topology.worldBounds;
    const maxPanX = wb.w * 0.55;
    const maxPanY = wb.h * 0.55;
    this.panX = clamp(this.panX, -maxPanX, maxPanX);
    this.panY = clamp(this.panY, -maxPanY, maxPanY);
  }

  private drawCanvas(): void {
    const canvas = this.canvasEl;
    const rs = this.lastState;
    if (!canvas || !rs) return;

    // Sync crisp HiDPI resolution safely
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const rect = canvas.getBoundingClientRect();
    const cssW = rect.width > 60 ? Math.round(rect.width) : 760;
    const cssH = rect.height > 60 ? Math.round(rect.height) : 460;
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { state, options } = rs;
    const cw = canvas.width;
    const ch = canvas.height;
    const palette = getColorBlindMapPalette(options.render.colorBlindMode);
    const compassOn = Boolean(state.player.modulesEquipped.Compass);
    const scanOn = Boolean(state.player.modulesEquipped.CollectableScan);
    const pulse = 0.5 + 0.5 * Math.sin(this.animPhase * 4.2);

    ctx.save();

    // 1. Warm storybook parchment sea backdrop with subtle ink graticule
    const bgGrad = ctx.createRadialGradient(cw * 0.5, ch * 0.45, cw * 0.08, cw * 0.5, ch * 0.5, cw * 0.72);
    bgGrad.addColorStop(0, '#f4e8cd');
    bgGrad.addColorStop(0.7, '#e5d1a8');
    bgGrad.addColorStop(1, '#cfba8e');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cw, ch);

    // Cartography grid lines
    ctx.strokeStyle = 'rgba(72, 42, 24, 0.1)';
    ctx.lineWidth = 1 * dpr;
    const step = 48 * dpr;
    for (let x = step; x < cw; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ch);
      ctx.stroke();
    }
    for (let y = step; y < ch; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cw, y);
      ctx.stroke();
    }

    // Subtle decorative compass rose in bottom-left corner
    this.drawCompassRose(ctx, 44 * dpr, ch - 46 * dpr, 24 * dpr, dpr);

    // 2. Render all 8 Overworld Regions (Locked / Unlocked / Scanned)
    const regionCompletion = scanOn ? this.computeRegionCompletion(state) : null;
    for (const reg of this.topology.regions) {
      const regState: MapRegionState = state.unlockedRegions[reg.region] ?? 'Locked';
      this.drawRegion(ctx, reg, regState, cw, ch, dpr, pulse);
    }

    // 3. Render Overworld terrain features (water, bridges, cliff plateaus) inside unlocked regions
    this.drawOverworldTerrainFeatures(ctx, state, cw, ch, dpr);

    // 4. Render region labels & CollectableScan completion % pills
    for (const reg of this.topology.regions) {
      const regState: MapRegionState = state.unlockedRegions[reg.region] ?? 'Locked';
      const pt = this.worldToScreen(reg.labelPos.x, reg.labelPos.y, cw, ch);
      const isCurrentReg = state.regionId === reg.region;
      const name = REGION_NAMES[reg.region] ?? reg.region;

      ctx.save();
      ctx.font = `900 ${Math.round(11.5 * dpr)}px "Trebuchet MS", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const textW = ctx.measureText(name).width;
      const pillW = textW + 14 * dpr;
      const pillH = 19 * dpr;
      const py = pt.y - (scanOn ? 7 * dpr : 0);

      ctx.fillStyle =
        regState === 'Locked'
          ? 'rgba(232, 217, 186, 0.84)'
          : isCurrentReg
            ? 'rgba(255, 244, 200, 0.94)'
            : 'rgba(250, 242, 224, 0.88)';
      ctx.strokeStyle = regState === 'Scanned' ? '#d4941a' : '#270804';
      ctx.lineWidth = (regState === 'Scanned' ? 2 : 1.5) * dpr;
      this.roundRect(ctx, pt.x - pillW * 0.5, py - pillH * 0.5, pillW, pillH, 8 * dpr);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = regState === 'Locked' ? '#7a5c44' : '#270804';
      ctx.fillText(regState === 'Locked' ? `${name}` : name, pt.x, py + 0.5 * dpr);

      if (regState === 'Locked') {
        ctx.font = `800 ${Math.round(8.5 * dpr)}px "Trebuchet MS", sans-serif`;
        ctx.fillStyle = '#8b6a4f';
        ctx.fillText('UNCHARTED', pt.x, py + 15 * dpr);
      } else if (scanOn && regionCompletion) {
        const comp = regionCompletion[reg.region];
        const badgeText = comp.total > 0 ? `${comp.pct}%${comp.pct >= 100 ? ' ★' : ''}` : '—';
        ctx.font = `900 ${Math.round(9.5 * dpr)}px "Trebuchet MS", sans-serif`;
        const bw = ctx.measureText(badgeText).width + 12 * dpr;
        const bh = 15 * dpr;
        const by = py + 16 * dpr;
        ctx.fillStyle = comp.pct >= 100 ? '#ffd25a' : '#1b353c';
        ctx.strokeStyle = '#270804';
        ctx.lineWidth = 1.3 * dpr;
        this.roundRect(ctx, pt.x - bw * 0.5, by - bh * 0.5, bw, bh, 7 * dpr);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = comp.pct >= 100 ? '#270804' : '#8df5e7';
        ctx.fillText(badgeText, pt.x, by + 0.5 * dpr);
      }
      ctx.restore();
    }

    // 5. Render Landmarks (Town, Cemetery, DeadVillage, Dungeons, Temples, Tower, Snow, Caves, Arena)
    for (const lm of this.topology.landmarks) {
      this.drawLandmark(ctx, lm, state, cw, ch, dpr, compassOn, palette);
    }

    // 6. Compass Overlay: Bosses (cleared checkmarks vs objective beacons), Races (cleared checkmarks), Off-screen edge arrows
    if (compassOn) {
      this.drawCompassOverlay(ctx, state, cw, ch, dpr, pulse, palette);
    }

    // 7. CollectableScan Overlay: Pulsing cyan/gold uncollected pickup pins
    if (scanOn) {
      this.drawCollectableScanPins(ctx, state, cw, ch, dpr, pulse, palette);
    }

    // 8. Discovered Checkpoint Beacons (clickable/selectable fast-travel markers)
    this.drawDiscoveredCheckpoints(ctx, state, cw, ch, dpr, pulse, palette);

    // 9. Live Directional Player Ship Indicator
    this.drawPlayerShip(ctx, state, cw, ch, dpr, pulse, palette);

    // Crisp outer storybook ink border around map canvas
    ctx.strokeStyle = '#270804';
    ctx.lineWidth = 3 * dpr;
    ctx.strokeRect(1.5 * dpr, 1.5 * dpr, cw - 3 * dpr, ch - 3 * dpr);

    ctx.restore();
  }

  private drawRegion(
    ctx: CanvasRenderingContext2D,
    reg: RegionGeometry,
    regState: MapRegionState,
    cw: number,
    ch: number,
    dpr: number,
    pulse: number,
  ): void {
    const isLocked = regState === 'Locked';
    const isScanned = regState === 'Scanned';

    for (const r of reg.rects) {
      const tl = this.worldToScreen(r.x, r.y + r.h, cw, ch);
      const br = this.worldToScreen(r.x + r.w, r.y, cw, ch);
      const x = tl.x;
      const y = tl.y;
      const w = br.x - tl.x;
      const h = br.y - tl.y;
      if (x + w < -20 || x > cw + 20 || y + h < -20 || y > ch + 20) continue;

      ctx.save();
      const radius = Math.min(14 * dpr, Math.abs(w) * 0.14, Math.abs(h) * 0.14);
      this.roundRect(ctx, x + 1.5 * dpr, y + 1.5 * dpr, w - 3 * dpr, h - 3 * dpr, radius);

      if (isLocked) {
        // Soft parchment fog with subtle diagonal hatching
        ctx.fillStyle = 'rgba(222, 206, 174, 0.88)';
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = 'rgba(130, 102, 74, 0.16)';
        ctx.lineWidth = 1.2 * dpr;
        const gap = 14 * dpr;
        for (let d = -h; d < w + h; d += gap) {
          ctx.beginPath();
          ctx.moveTo(x + d, y);
          ctx.lineTo(x + d - h, y + h);
          ctx.stroke();
        }
        ctx.restore();

        ctx.strokeStyle = 'rgba(120, 88, 60, 0.62)';
        ctx.lineWidth = 1.6 * dpr;
        ctx.setLineDash([5 * dpr, 4 * dpr]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // Vibrant biome terrain gouache fill
        const grad = ctx.createLinearGradient(x, y, x, y + h);
        grad.addColorStop(0, reg.fillHex);
        grad.addColorStop(1, reg.accentHex);
        ctx.fillStyle = grad;
        ctx.globalAlpha = 0.82;
        ctx.fill();
        ctx.globalAlpha = 1;

        // Subtle inner sunlit rim highlight
        ctx.strokeStyle = 'rgba(255, 248, 224, 0.34)';
        ctx.lineWidth = 2.2 * dpr;
        ctx.stroke();

        // Crisp espresso ink border
        ctx.strokeStyle = '#270804';
        ctx.lineWidth = 2.2 * dpr;
        ctx.stroke();

        // Scanned golden border shimmer!
        if (isScanned) {
          ctx.strokeStyle = `rgba(255, 214, 92, ${(0.55 + 0.45 * pulse).toFixed(2)})`;
          ctx.lineWidth = (3.4 + 1.1 * pulse) * dpr;
          this.roundRect(ctx, x + 3.5 * dpr, y + 3.5 * dpr, w - 7 * dpr, h - 7 * dpr, Math.max(2, radius - 2));
          ctx.stroke();

          ctx.strokeStyle = `rgba(255, 250, 214, ${(0.35 + 0.45 * pulse).toFixed(2)})`;
          ctx.lineWidth = 1.4 * dpr;
          ctx.setLineDash([8 * dpr, 6 * dpr]);
          ctx.lineDashOffset = -this.animPhase * 22 * dpr;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }
  }

  private drawOverworldTerrainFeatures(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    cw: number,
    ch: number,
    dpr: number,
  ): void {
    const ow = WORLD_SCENES.Overworld;
    for (const obs of ow.obstacles) {
      if (
        obs.tileKind !== 'Water' &&
        obs.tileKind !== 'WaterDeep' &&
        obs.tileKind !== 'Bridge' &&
        obs.tileKind !== 'Cliff4'
      ) {
        continue;
      }
      const center = rectCenter(obs.bounds);
      const reg = resolveRegionForPoint(center, this.topology.regions, 'Green');
      if ((state.unlockedRegions[reg] ?? 'Locked') === 'Locked') continue;

      const tl = this.worldToScreen(obs.bounds.x, obs.bounds.y + obs.bounds.h, cw, ch);
      const br = this.worldToScreen(obs.bounds.x + obs.bounds.w, obs.bounds.y, cw, ch);
      const w = br.x - tl.x;
      const h = br.y - tl.y;
      if (w < 1.2 || h < 1.2) continue;

      if (obs.tileKind === 'Water') {
        ctx.fillStyle = 'rgba(42, 166, 178, 0.62)';
      } else if (obs.tileKind === 'WaterDeep') {
        ctx.fillStyle = 'rgba(24, 108, 148, 0.72)';
      } else if (obs.tileKind === 'Bridge') {
        ctx.fillStyle = '#d4a66a';
      } else {
        ctx.fillStyle = 'rgba(90, 56, 36, 0.35)';
      }
      ctx.fillRect(tl.x, tl.y, w, h);

      if (obs.tileKind === 'Bridge') {
        ctx.strokeStyle = '#270804';
        ctx.lineWidth = 0.9 * dpr;
        ctx.strokeRect(tl.x, tl.y, w, h);
      }
    }
  }

  private drawLandmark(
    ctx: CanvasRenderingContext2D,
    lm: LandmarkPin,
    state: SimState,
    cw: number,
    ch: number,
    dpr: number,
    compassOn: boolean,
    palette: ReturnType<typeof getColorBlindMapPalette>,
  ): void {
    const pt = this.worldToScreen(lm.pos.x, lm.pos.y, cw, ch);
    if (pt.x < -30 || pt.x > cw + 30 || pt.y < -30 || pt.y > ch + 30) return;

    const regLocked = (state.unlockedRegions[lm.region] ?? 'Locked') === 'Locked';
    const isCurrentScene = state.sceneId === lm.sceneId && lm.sceneId !== 'Overworld';
    const cleared =
      compassOn &&
      lm.sceneId !== 'Overworld' &&
      this.isSceneCleared(state, lm.sceneId);

    ctx.save();
    ctx.globalAlpha = regLocked && !isCurrentScene ? 0.52 : 1;

    if (lm.kind === 'town') {
      // Storybook Town crest
      ctx.fillStyle = '#fff5d4';
      ctx.strokeStyle = '#270804';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 10.5 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny village roof silhouette
      ctx.fillStyle = '#d95b43';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - 6 * dpr);
      ctx.lineTo(pt.x + 6 * dpr, pt.y - 0.5 * dpr);
      ctx.lineTo(pt.x - 6 * dpr, pt.y - 0.5 * dpr);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f5e2ba';
      ctx.fillRect(pt.x - 4 * dpr, pt.y - 0.5 * dpr, 8 * dpr, 5 * dpr);
      ctx.strokeRect(pt.x - 4 * dpr, pt.y - 0.5 * dpr, 8 * dpr, 5 * dpr);
    } else if (lm.kind === 'subzone') {
      ctx.font = `800 ${Math.round(8.5 * dpr)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(39, 8, 4, 0.72)';
      ctx.fillText(lm.label.toUpperCase(), pt.x, pt.y);
    } else {
      // Dungeon / Temple / Tower / Snow / Cave / Arena badge
      const fill =
        lm.kind === 'dungeon'
          ? '#6a4ca8'
          : lm.kind === 'temple'
            ? '#e5b03d'
            : lm.kind === 'tower'
              ? '#c98849'
              : lm.kind === 'snow'
                ? '#78c2e8'
                : lm.kind === 'arena'
                  ? '#c93c4f'
                  : '#7a667d';

      const r = (isCurrentScene ? 10.5 : 8.5) * dpr;
      ctx.fillStyle = fill;
      ctx.strokeStyle = isCurrentScene ? '#ffe478' : '#270804';
      ctx.lineWidth = (isCurrentScene ? 2.5 : 1.8) * dpr;

      if (lm.kind === 'dungeon' || lm.kind === 'temple') {
        // Diamond fortress / temple seal
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - r);
        ctx.lineTo(pt.x + r, pt.y);
        ctx.lineTo(pt.x, pt.y + r);
        ctx.lineTo(pt.x - r, pt.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.font = `900 ${Math.round(7.5 * dpr)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = lm.kind === 'temple' || lm.kind === 'snow' ? '#270804' : '#fff8e8';
      ctx.fillText(lm.shortCode, pt.x, pt.y + 0.5 * dpr);

      if (this.zoom >= 1.35) {
        ctx.font = `800 ${Math.round(8.5 * dpr)}px "Trebuchet MS", sans-serif`;
        ctx.fillStyle = '#270804';
        ctx.fillText(lm.label.replace(/\s*\([^)]*\)\s*/g, ''), pt.x, pt.y + r + 8 * dpr);
      }

      if (cleared) {
        this.drawClearedCheckBadge(ctx, pt.x + r * 0.72, pt.y - r * 0.72, 6.5 * dpr, dpr, palette.cleared);
      }
    }

    ctx.restore();
  }

  private drawCompassOverlay(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    cw: number,
    ch: number,
    dpr: number,
    pulse: number,
    palette: ReturnType<typeof getColorBlindMapPalette>,
  ): void {
    const undefeatedScreenTargets: Vec2[] = [];

    // 1. Bosses (Overworld minibosses at exact positions, interior bosses at their portal anchors)
    for (const boss of BOSS_DEFS) {
      if (boss.isHardcore) continue;
      let pos: Vec2 | undefined;
      if (boss.sceneId === 'Overworld') {
        pos = boss.spawnPos;
      } else {
        pos = this.topology.portalAnchorByScene.get(boss.sceneId);
      }
      if (!pos) continue;

      const defeated = Boolean(state.defeatedBosses[boss.id]);
      const pt = this.worldToScreen(pos.x, pos.y, cw, ch);
      const offsetY = boss.sceneId === 'Overworld' ? 0 : -11 * dpr;
      const sx = pt.x;
      const sy = pt.y + offsetY;

      if (defeated) {
        if (boss.sceneId === 'Overworld') {
          this.drawClearedCheckBadge(ctx, sx, sy, 7.5 * dpr, dpr, palette.cleared);
        }
      } else {
        undefeatedScreenTargets.push({ x: sx, y: sy });
        if (sx >= 10 && sx <= cw - 10 && sy >= 10 && sy <= ch - 10) {
          // Pulsing objective beacon for undefeated guardian
          ctx.save();
          ctx.strokeStyle = palette.bossAlert;
          ctx.lineWidth = 2 * dpr;
          ctx.globalAlpha = 0.35 + 0.55 * pulse;
          ctx.beginPath();
          ctx.arc(sx, sy, (8 + 5.5 * pulse) * dpr, 0, Math.PI * 2);
          ctx.stroke();

          ctx.globalAlpha = 1;
          ctx.fillStyle = palette.bossAlert;
          ctx.strokeStyle = '#270804';
          ctx.lineWidth = 1.6 * dpr;
          const s = 5.5 * dpr;
          ctx.beginPath();
          ctx.moveTo(sx, sy - s);
          ctx.lineTo(sx + s, sy);
          ctx.lineTo(sx, sy + s);
          ctx.lineTo(sx - s, sy);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 2. Completed Races checkmarks positioned cleanly inside each race's region
    for (let i = 0; i < RACE_COURSES.length; i++) {
      const race = RACE_COURSES[i];
      if (!state.race.completedRaces[race.id]) continue;
      const regGeom = this.topology.regions.find((r) => r.region === race.regionId);
      if (!regGeom) continue;
      const pt = this.worldToScreen(regGeom.labelPos.x + 18, regGeom.labelPos.y - 12, cw, ch);
      this.drawClearedCheckBadge(ctx, pt.x, pt.y, 6.8 * dpr, dpr, palette.cleared);
    }

    // 3. Off-screen directional objective chevrons toward undefeated guardians
    const pad = 18 * dpr;
    for (const target of undefeatedScreenTargets) {
      if (target.x >= pad && target.x <= cw - pad && target.y >= pad && target.y <= ch - pad) {
        continue;
      }
      const angle = Math.atan2(target.y - ch * 0.5, target.x - cw * 0.5);
      const ex = clamp(target.x, pad, cw - pad);
      const ey = clamp(target.y, pad, ch - pad);

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(angle);
      ctx.fillStyle = '#ffd25a';
      ctx.strokeStyle = '#270804';
      ctx.lineWidth = 1.6 * dpr;
      ctx.beginPath();
      ctx.moveTo(7 * dpr, 0);
      ctx.lineTo(-4 * dpr, -5 * dpr);
      ctx.lineTo(-2 * dpr, 0);
      ctx.lineTo(-4 * dpr, 5 * dpr);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawCollectableScanPins(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    cw: number,
    ch: number,
    dpr: number,
    pulse: number,
    palette: ReturnType<typeof getColorBlindMapPalette>,
  ): void {
    const pins = this.collectUncollectedScanPins(state);
    for (const pin of pins) {
      const pt = this.worldToScreen(pin.pos.x, pin.pos.y, cw, ch);
      if (pt.x < -16 || pt.x > cw + 16 || pt.y < -16 || pt.y > ch + 16) continue;

      ctx.save();
      // Pulsing cyan/gold radar ring
      ctx.strokeStyle = pin.kind === 'EnergyCore' || pin.kind === 'Module' ? palette.scanRing : palette.scanPin;
      ctx.lineWidth = 1.6 * dpr;
      ctx.globalAlpha = 0.25 + 0.6 * pulse;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, (5.5 + 4.5 * pulse) * dpr, 0, Math.PI * 2);
      ctx.stroke();

      // Crisp inner pin
      ctx.globalAlpha = 1;
      ctx.fillStyle =
        pin.kind === 'EnergyCore' || pin.kind === 'MapFragment'
          ? palette.scanRing
          : palette.scanPin;
      ctx.strokeStyle = '#270804';
      ctx.lineWidth = 1.4 * dpr;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (pin.count > 1) {
        ctx.font = `900 ${Math.round(8 * dpr)}px "Trebuchet MS", sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#270804';
        ctx.fillText(`+${pin.count}`, pt.x + 5.5 * dpr, pt.y);
      }
      ctx.restore();
    }
  }

  private drawDiscoveredCheckpoints(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    cw: number,
    ch: number,
    dpr: number,
    pulse: number,
    palette: ReturnType<typeof getColorBlindMapPalette>,
  ): void {
    const discovered = this.getDiscoveredCheckpoints(state);
    this.projectedBeaconScreens = [];

    for (const cp of discovered) {
      const pt = this.worldToScreen(cp.mapPos.x, cp.mapPos.y, cw, ch);
      this.projectedBeaconScreens.push({ cp, sx: pt.x, sy: pt.y });
      if (pt.x < -24 || pt.x > cw + 24 || pt.y < -24 || pt.y > ch + 24) continue;

      const isSelected = cp.def.id === this.selectedCheckpointId;
      const isHovered = cp.def.id === this.hoveredCheckpointId;
      const isActive = cp.def.id === state.activeCheckpointId;

      ctx.save();
      if (isSelected || isHovered) {
        ctx.strokeStyle = palette.beaconSelected;
        ctx.lineWidth = 2.2 * dpr;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, (10.5 + 2.8 * pulse) * dpr, 0, Math.PI * 2);
        ctx.stroke();
      }

      const r = (isSelected ? 7.6 : 6.2) * dpr;
      ctx.fillStyle = isSelected || isActive ? palette.beaconSelected : palette.beacon;
      ctx.strokeStyle = '#270804';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - r);
      ctx.lineTo(pt.x + r * 0.78, pt.y);
      ctx.lineTo(pt.x, pt.y + r);
      ctx.lineTo(pt.x - r * 0.78, pt.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner jewel sparkle
      ctx.fillStyle = '#fff9e0';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawPlayerShip(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    cw: number,
    ch: number,
    dpr: number,
    pulse: number,
    palette: ReturnType<typeof getColorBlindMapPalette>,
  ): void {
    const pos = this.getPlayerOverworldPos(state);
    const pt = this.worldToScreen(pos.x, pos.y, cw, ch);
    const heading = Number.isFinite(state.player.aimAngle)
      ? state.player.aimAngle
      : state.player.angle;

    ctx.save();
    // Pulsing golden halo ring
    ctx.strokeStyle = palette.player;
    ctx.lineWidth = 2.2 * dpr;
    ctx.globalAlpha = 0.4 + 0.55 * pulse;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, (11 + 5 * pulse) * dpr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Directional golden starship chevron (canvas Y is down -> negate heading)
    ctx.translate(pt.x, pt.y);
    ctx.rotate(-heading);

    ctx.fillStyle = palette.player;
    ctx.strokeStyle = '#270804';
    ctx.lineWidth = 2.2 * dpr;
    ctx.beginPath();
    ctx.moveTo(10.5 * dpr, 0);
    ctx.lineTo(-7.5 * dpr, -7 * dpr);
    ctx.lineTo(-4.2 * dpr, 0);
    ctx.lineTo(-7.5 * dpr, 7 * dpr);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Teal canopy dot
    ctx.fillStyle = '#30c7a3';
    ctx.beginPath();
    ctx.arc(1.5 * dpr, 0, 2.3 * dpr, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // If player is inside an interior scene, show a subtle callout tag
    if (state.sceneId !== 'Overworld') {
      ctx.save();
      const label = `In ${SCENE_NAMES[state.sceneId] ?? state.sceneId}`;
      ctx.font = `900 ${Math.round(9 * dpr)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(label).width + 10 * dpr;
      const h = 15 * dpr;
      const y = pt.y - 19 * dpr;
      ctx.fillStyle = '#270804';
      this.roundRect(ctx, pt.x - w * 0.5, y - h * 0.5, w, h, 7 * dpr);
      ctx.fill();
      ctx.fillStyle = '#ffe173';
      ctx.fillText(label, pt.x, y + 0.5 * dpr);
      ctx.restore();
    }
  }

  private drawClearedCheckBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    dpr: number,
    fillHex: string,
  ): void {
    ctx.save();
    ctx.fillStyle = fillHex;
    ctx.strokeStyle = '#270804';
    ctx.lineWidth = 1.6 * dpr;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp golden checkmark
    ctx.strokeStyle = '#fff9d6';
    ctx.lineWidth = 2.1 * dpr;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.42, y + r * 0.02);
    ctx.lineTo(x - r * 0.08, y + r * 0.36);
    ctx.lineTo(x + r * 0.44, y - r * 0.32);
    ctx.stroke();
    ctx.restore();
  }

  private drawCompassRose(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    dpr: number,
  ): void {
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = '#5a3822';
    ctx.lineWidth = 1.4 * dpr;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#5a3822';
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.22, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r * 0.22, cy);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx, cy - r * 0.22);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r * 0.22);
    ctx.closePath();
    ctx.fill();

    ctx.font = `900 ${Math.round(8.5 * dpr)}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', cx, cy - r - 7 * dpr);
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const cr = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
    ctx.beginPath();
    ctx.moveTo(x + cr, y);
    ctx.arcTo(x + w, y, x + w, y + h, cr);
    ctx.arcTo(x + w, y + h, x, y + h, cr);
    ctx.arcTo(x, y + h, x, y, cr);
    ctx.arcTo(x, y, x + w, y, cr);
    ctx.closePath();
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }
}
