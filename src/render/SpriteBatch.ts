/**
 * Pre-Allocated Zero-Allocation WebGL2 Batchers, Shared Render Contracts,
 * Camera Ortho Math, Sprite Key Resolution, and Built-In Procedural FX/Fallback Atlas.
 *
 * Strict gl.LINEAR / gl.LINEAR_MIPMAP_LINEAR filtering; zero per-frame buffer/array/gradient allocations.
 */

import {
  INK_OUTLINE_HEX,
  type BiomePostFxProfile,
  type BulletKind,
  type DestructibleEntity,
  type EnemyEntity,
  type NpcEntity,
  type PickupKind,
  type RaceCourseDef,
  type Rect,
  type Vec2,
  type WorldSceneDef,
} from '../contracts';
import { hexToRgb, type RgbTuple } from './shaders';

// ============================================================================
// 1. Public Renderer Contracts (Zero Unmerged Imports)
// ============================================================================

export interface RenderAtlasRegion {
  readonly x?: number;
  readonly y?: number;
  readonly w?: number;
  readonly h?: number;
  readonly width?: number;
  readonly height?: number;
  readonly rect?: Rect;
  readonly u0?: number;
  readonly v0?: number;
  readonly u1?: number;
  readonly v1?: number;
  readonly pivotX?: number;
  readonly pivotY?: number;
  readonly pivot?: Vec2;
  readonly ppu?: number;
}

export interface RenderAtlasSource {
  readonly atlasCanvas: HTMLCanvasElement | OffscreenCanvas | ImageBitmap | null;
  readonly regions:
    | Readonly<Record<string, RenderAtlasRegion>>
    | ReadonlyMap<string, RenderAtlasRegion>;
  readonly isCustomPack: boolean;
  readonly version: number;
}

export interface RenderSceneContext {
  readonly scene: WorldSceneDef;
  readonly biomeProfile: BiomePostFxProfile;
  readonly activeRaceCourse?: RaceCourseDef | null;
  readonly activeRaceBonusTorchIndices?: readonly number[];
}

export interface RenderMetrics {
  backend: 'webgl2' | 'canvas2d' | 'headless';
  fps: number;
  drawCalls: number;
  width: number;
  height: number;
  localPackLoaded: boolean;
}

export interface NormalizedAtlasRegion {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
  readonly pivotX: number;
  readonly pivotY: number;
  readonly aspect: number;
}

export interface ActiveCameraView {
  camX: number;
  camY: number;
  orthoSize: number;
  halfW: number;
  halfH: number;
  shakeAngle: number;
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
}

// ============================================================================
// 2. Interpolation & Camera Projection Math (Zero Allocations)
// ============================================================================

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Write orthographic view-projection matrix (column-major 4x4) directly into `out`.
 * Maps world (camX, camY) -> NDC (0, 0), +X right, +Y up, with optional camera shakeAngle.
 */
export function writeOrthoViewProj(
  out: Float32Array,
  camX: number,
  camY: number,
  halfW: number,
  halfH: number,
  shakeAngle: number,
): void {
  const invW = halfW > 0.0001 ? 1 / halfW : 1;
  const invH = halfH > 0.0001 ? 1 / halfH : 1;
  const c = Math.cos(-shakeAngle);
  const s = Math.sin(-shakeAngle);

  // Rotate around camera center by -shakeAngle, then scale by (1/halfW, 1/halfH)
  const m00 = c * invW;
  const m01 = -s * invW;
  const m10 = s * invH;
  const m11 = c * invH;

  const tx = -(m00 * camX + m01 * camY);
  const ty = -(m10 * camX + m11 * camY);

  // Column 0
  out[0] = m00;
  out[1] = m10;
  out[2] = 0;
  out[3] = 0;
  // Column 1
  out[4] = m01;
  out[5] = m11;
  out[6] = 0;
  out[7] = 0;
  // Column 2
  out[8] = 0;
  out[9] = 0;
  out[10] = 1;
  out[11] = 0;
  // Column 3
  out[12] = tx;
  out[13] = ty;
  out[14] = 0;
  out[15] = 1;
}

/** Exact inverse of active camera ortho projection using canvas bounding client rect. */
export function screenPointToWorld(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  cam: Readonly<ActiveCameraView>,
): Vec2 {
  const rw = rect.width > 1 ? rect.width : 1;
  const rh = rect.height > 1 ? rect.height : 1;
  const nx = ((clientX - rect.left) / rw) * 2 - 1;
  const ny = 1 - ((clientY - rect.top) / rh) * 2;
  const vx = nx * cam.halfW;
  const vy = ny * cam.halfH;
  const c = Math.cos(cam.shakeAngle);
  const s = Math.sin(cam.shakeAngle);
  return {
    x: cam.camX + vx * c - vy * s,
    y: cam.camY + vx * s + vy * c,
  };
}

export function worldPointToScreen(
  worldX: number,
  worldY: number,
  rect: { left: number; top: number; width: number; height: number },
  cam: Readonly<ActiveCameraView>,
): Vec2 {
  const dx = worldX - cam.camX;
  const dy = worldY - cam.camY;
  const c = Math.cos(-cam.shakeAngle);
  const s = Math.sin(-cam.shakeAngle);
  const rx = dx * c - dy * s;
  const ry = dx * s + dy * c;
  const nx = cam.halfW > 0.0001 ? rx / cam.halfW : 0;
  const ny = cam.halfH > 0.0001 ? ry / cam.halfH : 0;
  return {
    x: rect.left + (nx * 0.5 + 0.5) * rect.width,
    y: rect.top + (0.5 - ny * 0.5) * rect.height,
  };
}

// ============================================================================
// 3. Atlas Region Normalization & Sprite Key Resolution
// ============================================================================

export function normalizeAtlasRegions(
  source: RenderAtlasSource,
): Map<string, NormalizedAtlasRegion> {
  const map = new Map<string, NormalizedAtlasRegion>();
  const texW = source.atlasCanvas ? source.atlasCanvas.width || 1 : 1;
  const texH = source.atlasCanvas ? source.atlasCanvas.height || 1 : 1;

  const insert = (key: string, reg: RenderAtlasRegion) => {
    const rx = reg.rect ? reg.rect.x : reg.x ?? 0;
    const ry = reg.rect ? reg.rect.y : reg.y ?? 0;
    const rw = reg.rect ? reg.rect.w : reg.w ?? reg.width ?? 0;
    const rh = reg.rect ? reg.rect.h : reg.h ?? reg.height ?? 0;
    const u0 = reg.u0 !== undefined ? reg.u0 : rx / texW;
    const v0 = reg.v0 !== undefined ? reg.v0 : ry / texH;
    const u1 = reg.u1 !== undefined ? reg.u1 : (rx + rw) / texW;
    const v1 = reg.v1 !== undefined ? reg.v1 : (ry + rh) / texH;
    const pivotX = reg.pivot ? reg.pivot.x : reg.pivotX ?? 0.5;
    const pivotY = reg.pivot ? reg.pivot.y : reg.pivotY ?? 0.5;
    const pixelW = rw > 0 ? rw : Math.max(1, (u1 - u0) * texW);
    const pixelH = rh > 0 ? rh : Math.max(1, (v1 - v0) * texH);
    map.set(key, {
      x: rx,
      y: ry,
      w: pixelW,
      h: pixelH,
      u0,
      v0,
      u1,
      v1,
      pivotX,
      pivotY,
      aspect: pixelW / Math.max(1, pixelH),
    });
  };

  if (source.regions instanceof Map) {
    source.regions.forEach((reg, key) => insert(key, reg));
  } else {
    const rec = source.regions as Readonly<Record<string, RenderAtlasRegion>>;
    for (const key in rec) {
      if (Object.prototype.hasOwnProperty.call(rec, key)) {
        insert(key, rec[key]);
      }
    }
  }

  return map;
}

export function lookupFirstRegion(
  map: ReadonlyMap<string, NormalizedAtlasRegion> | null,
  k0: string,
  k1?: string,
  k2?: string,
): NormalizedAtlasRegion | undefined {
  if (!map || map.size === 0) return undefined;
  let r = map.get(k0);
  if (r) return r;
  if (k1) {
    r = map.get(k1);
    if (r) return r;
  }
  if (k2) {
    r = map.get(k2);
    if (r) return r;
  }
  return undefined;
}

// Pre-computed player lean key strings (zero per-frame string interpolation!)
const LEAN_KEYS_SIGNED: readonly string[] = [
  'ship_lean_-3',
  'ship_lean_-2',
  'ship_lean_-1',
  'ship_lean_0',
  'ship_lean_+1',
  'ship_lean_+2',
  'ship_lean_+3',
];
const LEAN_KEYS_UNSIGNED: readonly string[] = [
  'ship_lean_-3',
  'ship_lean_-2',
  'ship_lean_-1',
  'ship_lean_0',
  'ship_lean_1',
  'ship_lean_2',
  'ship_lean_3',
];
const DASH_KEYS: readonly string[] = [
  'ship_dash_0',
  'ship_dash_1',
  'ship_dash_2',
  'ship_dash_3',
  'ship_dash_4',
];

export function resolvePlayerShipRegion(
  extMap: ReadonlyMap<string, NormalizedAtlasRegion> | null,
  leanFrame: number,
  isDashing: boolean,
  dashRollFrame: number,
): NormalizedAtlasRegion | undefined {
  if (!extMap || extMap.size === 0) return undefined;
  if (isDashing) {
    const dIdx = clamp(Math.round(dashRollFrame), 0, 4);
    const dashReg = extMap.get(DASH_KEYS[dIdx]);
    if (dashReg) return dashReg;
  }
  const lIdx = clamp(Math.round(leanFrame), -3, 3) + 3;
  return extMap.get(LEAN_KEYS_SIGNED[lIdx]) ?? extMap.get(LEAN_KEYS_UNSIGNED[lIdx]) ?? extMap.get('ship_lean_0');
}

export function resolveEnemyRegion(
  extMap: ReadonlyMap<string, NormalizedAtlasRegion> | null,
  enemy: Readonly<EnemyEntity>,
): NormalizedAtlasRegion | undefined {
  if (!extMap || extMap.size === 0) return undefined;
  if (enemy.family === 'Dungeon5BulletBlocker') {
    return extMap.get('enemy_Dungeon5BulletBlocker');
  }
  return (
    extMap.get(`enemy_${enemy.family}_t${enemy.tier}`) ??
    extMap.get(`enemy_${enemy.family}_t1`) ??
    extMap.get(`enemy_${enemy.family}`)
  );
}

export function resolveBossRegion(
  extMap: ReadonlyMap<string, NormalizedAtlasRegion> | null,
  bossId: string,
  form: 1 | 2 = 1,
): NormalizedAtlasRegion | undefined {
  if (!extMap || extMap.size === 0) return undefined;
  if (form === 2 && bossId.includes('Boss4')) {
    const f2 = extMap.get('boss_Boss4_form2');
    if (f2) return f2;
  }
  const direct = extMap.get(`boss_${bossId}`);
  if (direct) return direct;
  if (bossId.includes('TrueLast')) {
    return extMap.get('boss_BossTrueLast') ?? extMap.get('boss_TrueLast') ?? extMap.get('boss_Boss4_form2');
  }
  if (bossId.includes('Boss4')) return extMap.get('boss_Boss4');
  if (bossId.includes('Boss3')) return extMap.get('boss_Boss3');
  if (bossId.includes('Boss2')) return extMap.get('boss_Boss2');
  if (bossId.includes('Boss1')) return extMap.get('boss_Boss1');
  if (bossId.includes('ScarabC')) return extMap.get('boss_MinibossScarabC') ?? extMap.get('boss_MinibossScarabA');
  if (bossId.includes('ScarabB')) return extMap.get('boss_MinibossScarabB') ?? extMap.get('boss_MinibossScarabA');
  if (bossId.includes('Scarab')) return extMap.get('boss_MinibossScarabA');
  if (bossId.includes('DarkerB')) return extMap.get('boss_MinibossDarkerB') ?? extMap.get('boss_MinibossDarkerA');
  if (bossId.includes('Darker')) return extMap.get('boss_MinibossDarkerA');
  if (bossId.includes('Snaker')) return extMap.get('boss_MinibossSnaker');
  if (bossId.includes('Busher')) return extMap.get('boss_MinibossBusher');
  if (bossId.includes('Blober')) return extMap.get('boss_MinibossBlober') ?? extMap.get('enemy_Blober_t3');
  if (bossId.includes('Sheller')) return extMap.get('boss_MinibossSheller');
  return extMap.get('boss_Boss1');
}

export function resolveBulletSpriteKey(kind: BulletKind): string {
  switch (kind) {
    case 'player_normal':
      return 'bullet_player';
    case 'player_rage':
      return 'bullet_rage';
    case 'player_supershot':
    case 'player_supershot_extra':
      return 'bullet_supershot';
    case 'player_primordial':
      return 'bullet_primordial';
    case 'player_burst':
      return 'bullet_burst';
    case 'player_ally':
      return 'bullet_ally';
    case 'enemy_aimed':
      return 'bullet_enemy_aimed';
    case 'enemy_dark':
      return 'bullet_enemy_dark';
    case 'enemy_death':
      return 'bullet_enemy_death';
    default:
      return 'bullet_enemy_std';
  }
}

export interface BulletVisualSpec {
  readonly halo: RgbTuple;
  readonly core: RgbTuple;
  readonly hot: RgbTuple;
  readonly haloScale: number;
  readonly elongated: boolean;
  readonly darkOutlineCore: boolean;
}

const BULLET_VISUAL_SPECS: Record<BulletKind, BulletVisualSpec> = {
  player_normal: {
    halo: hexToRgb('#ffbc42'),
    core: hexToRgb('#ffe066'),
    hot: hexToRgb('#fffdf6'),
    haloScale: 2.35,
    elongated: true,
    darkOutlineCore: true,
  },
  player_rage: {
    halo: hexToRgb('#ff3a1e'),
    core: hexToRgb('#ff7633'),
    hot: hexToRgb('#fff6dc'),
    haloScale: 2.6,
    elongated: true,
    darkOutlineCore: true,
  },
  player_supershot: {
    halo: hexToRgb('#2be2ff'),
    core: hexToRgb('#7ef7ff'),
    hot: hexToRgb('#ffffff'),
    haloScale: 2.7,
    elongated: true,
    darkOutlineCore: true,
  },
  player_supershot_extra: {
    halo: hexToRgb('#35c8ff'),
    core: hexToRgb('#88ecff'),
    hot: hexToRgb('#ffffff'),
    haloScale: 2.5,
    elongated: true,
    darkOutlineCore: true,
  },
  player_primordial: {
    halo: hexToRgb('#ffbe2e'),
    core: hexToRgb('#fff08c'),
    hot: hexToRgb('#ffffff'),
    haloScale: 2.8,
    elongated: false,
    darkOutlineCore: true,
  },
  player_burst: {
    halo: hexToRgb('#ff8a24'),
    core: hexToRgb('#ffd147'),
    hot: hexToRgb('#fffdf6'),
    haloScale: 2.55,
    elongated: false,
    darkOutlineCore: true,
  },
  player_ally: {
    halo: hexToRgb('#2ad9b6'),
    core: hexToRgb('#88ffe2'),
    hot: hexToRgb('#fffdf6'),
    haloScale: 2.3,
    elongated: true,
    darkOutlineCore: true,
  },
  enemy_small: {
    halo: hexToRgb('#ff4c2e'),
    core: hexToRgb('#ff6b42'),
    hot: hexToRgb('#fff4ea'),
    haloScale: 2.4,
    elongated: false,
    darkOutlineCore: true,
  },
  enemy_medium: {
    halo: hexToRgb('#ff3b30'),
    core: hexToRgb('#ff5e47'),
    hot: hexToRgb('#fff5ec'),
    haloScale: 2.45,
    elongated: false,
    darkOutlineCore: true,
  },
  enemy_big: {
    halo: hexToRgb('#f0293d'),
    core: hexToRgb('#ff5465'),
    hot: hexToRgb('#fff5f0'),
    haloScale: 2.5,
    elongated: false,
    darkOutlineCore: true,
  },
  enemy_huge: {
    halo: hexToRgb('#d91c4b'),
    core: hexToRgb('#ff426b'),
    hot: hexToRgb('#fff2f5'),
    haloScale: 2.6,
    elongated: false,
    darkOutlineCore: true,
  },
  enemy_aimed: {
    halo: hexToRgb('#ff2079'),
    core: hexToRgb('#ff66a6'),
    hot: hexToRgb('#fff5fb'),
    haloScale: 2.55,
    elongated: false,
    darkOutlineCore: true,
  },
  enemy_dark: {
    halo: hexToRgb('#9d38ff'),
    core: hexToRgb('#471973'),
    hot: hexToRgb('#f2ccff'),
    haloScale: 2.65,
    elongated: false,
    darkOutlineCore: true,
  },
  enemy_death: {
    halo: hexToRgb('#d4175c'),
    core: hexToRgb('#1b0724'),
    hot: hexToRgb('#ff4f99'),
    haloScale: 2.85,
    elongated: false,
    darkOutlineCore: true,
  },
};

export function getBulletVisualSpec(kind: BulletKind): BulletVisualSpec {
  return BULLET_VISUAL_SPECS[kind] ?? BULLET_VISUAL_SPECS.enemy_small;
}

export function resolvePickupSpriteKey(kind: PickupKind): { ext: string; fb: string; glowHex: string } {
  switch (kind) {
    case 'HpShard':
    case 'HpDrop':
      return { ext: 'pickup_hp', fb: '_fb_pickup_heart', glowHex: '#ff4f6d' };
    case 'EnergyCore':
    case 'EnergyDrop':
      return { ext: 'pickup_energy', fb: '_fb_pickup_energy', glowHex: '#4be3ff' };
    case 'XpCrystal':
      return { ext: 'pickup_xp', fb: '_fb_pickup_gem', glowHex: '#4df5a8' };
    case 'SuperCrystal':
      return { ext: 'pickup_supercrystal', fb: '_fb_pickup_gem', glowHex: '#ffcb47' };
    case 'Scarab':
      return { ext: 'pickup_scarab', fb: '_fb_pickup_scarab', glowHex: '#ffd857' };
    case 'BulletNumber':
      return { ext: 'pickup_gun', fb: '_fb_pickup_major', glowHex: '#ffae38' };
    case 'Skill':
      return { ext: 'pickup_skill', fb: '_fb_pickup_major', glowHex: '#5cd8f1' };
    case 'Power':
      return { ext: 'pickup_power', fb: '_fb_pickup_major', glowHex: '#ff70c8' };
    case 'Module':
      return { ext: 'pickup_module', fb: '_fb_pickup_major', glowHex: '#92ff73' };
    case 'DungeonKey':
    case 'BossKey':
    case 'CrystalBoss':
      return { ext: 'pickup_key', fb: '_fb_pickup_major', glowHex: '#ffd55e' };
    case 'LoreTablet':
      return { ext: 'pickup_lore', fb: '_fb_pickup_gem', glowHex: '#b894ff' };
    case 'MapFragment':
      return { ext: 'pickup_map', fb: '_fb_pickup_gem', glowHex: '#f5dca4' };
  }
}

export function resolveNpcSpriteKey(npc: Readonly<NpcEntity>): { ext: string; fb: string } {
  if (npc.crystalized) return { ext: 'npc_crystal', fb: '_fb_npc_crystal' };
  if (npc.id === 'Blacksmith') return { ext: 'npc_blacksmith', fb: '_fb_npc' };
  if (npc.id === 'Bard') return { ext: 'npc_bard', fb: '_fb_npc' };
  if (npc.id === 'Healer') return { ext: 'npc_healer', fb: '_fb_npc' };
  if (npc.id === 'ScarabCollector') return { ext: 'npc_scarab_collector', fb: '_fb_npc' };
  if (npc.role === 'merchant') return { ext: 'npc_merchant', fb: '_fb_npc' };
  return { ext: 'npc_townsfolk', fb: '_fb_npc' };
}

export function resolveDestructibleSpriteKey(d: Readonly<DestructibleEntity>): {
  ext: string;
  fb: string;
  tintHex: string;
} {
  switch (d.kind) {
    case 'crystal':
      return { ext: 'prop_crystal_blue', fb: '_fb_crystal', tintHex: '#ffffff' };
    case 'crystal_wall':
      return { ext: 'prop_crystal_red', fb: '_fb_crystal', tintHex: '#ffffff' };
    case 'bush':
      return { ext: 'prop_bush_0', fb: '_fb_bush', tintHex: '#ffffff' };
    case 'coconut':
      return { ext: 'prop_coconut', fb: '_fb_rock', tintHex: '#ffffff' };
    case 'jar':
      return { ext: 'prop_jar', fb: '_fb_rock', tintHex: '#ffffff' };
    case 'rock':
    default:
      return { ext: 'prop_rock', fb: '_fb_rock', tintHex: '#ffffff' };
  }
}

export function getEnemyTierRgb(tier: 1 | 2 | 3): RgbTuple {
  if (tier === 2) return hexToRgb('#f05224');
  if (tier === 3) return hexToRgb('#8452bd');
  return hexToRgb('#f4d29c');
}

export function resolveEnemyFallbackKey(enemy: Readonly<EnemyEntity>): string {
  if (enemy.family === 'Dungeon5BulletBlocker') return '_fb_enemy_blocker';
  if (
    enemy.family === 'Creeper' ||
    enemy.family === 'Fighter' ||
    enemy.family === 'Piercer' ||
    enemy.family === 'Slider' ||
    enemy.family === 'Bouncer'
  ) {
    return '_fb_enemy_charger';
  }
  if (
    enemy.family === 'Squider' ||
    enemy.family === 'Crosser' ||
    enemy.family === 'Jarrer' ||
    enemy.family === 'Junker' ||
    enemy.family === 'Timber'
  ) {
    return '_fb_enemy_turret';
  }
  return '_fb_enemy_round';
}

// ============================================================================
// 4. Internal Procedural FX + Inked Fallback Atlas (Built ONCE at Init!)
//    Pure pixel math + crisp Bezier gouache (zero radial-gradient allocations)!
// ============================================================================

export interface InternalFxAtlas {
  readonly canvas: HTMLCanvasElement;
  readonly regions: Map<string, NormalizedAtlasRegion>;
  readonly glyphMap: Map<string, NormalizedAtlasRegion>;
}

const FONT_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ+-!.';

/** Fill a smooth radial falloff disc directly via ImageData (zero gradient allocations). */
function paintRadialDisc(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  power: number,
  r: number,
  g: number,
  b: number,
  peakAlpha: number,
  ringMode = false,
): void {
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = size * 0.5;
  const invHalf = 1 / half;
  for (let py = 0; py < size; py++) {
    const dy = (py + 0.5 - half) * invHalf;
    for (let px = 0; px < size; px++) {
      const dx = (px + 0.5 - half) * invHalf;
      const dist = Math.sqrt(dx * dx + dy * dy);
      let a = 0;
      if (ringMode) {
        const ringDist = Math.abs(dist - 0.72) / 0.24;
        if (ringDist < 1) {
          const s = 1 - ringDist * ringDist;
          a = s * s * peakAlpha;
        }
      } else if (dist < 1) {
        const t = 1 - dist;
        a = Math.pow(t, power) * peakAlpha;
      }
      const idx = (py * size + px) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = Math.round(clamp(a, 0, 1) * 255);
    }
  }
  ctx.putImageData(img, x, y);
}

export function createInternalFxAtlas(): InternalFxAtlas | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const S = 1024;
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, S, S);
  const regions = new Map<string, NormalizedAtlasRegion>();
  const glyphMap = new Map<string, NormalizedAtlasRegion>();

  const register = (key: string, x: number, y: number, w: number, h: number) => {
    const pad = 2; // prevent linear mip bleed
    const rx = x + pad;
    const ry = y + pad;
    const rw = w - pad * 2;
    const rh = h - pad * 2;
    regions.set(key, {
      x: rx,
      y: ry,
      w: rw,
      h: rh,
      u0: rx / S,
      v0: ry / S,
      u1: (rx + rw) / S,
      v1: (ry + rh) / S,
      pivotX: 0.5,
      pivotY: 0.5,
      aspect: rw / Math.max(1, rh),
    });
  };

  // --- Row 0 (y=0, cell=128): Soft FX primitives ---
  // 0: _fx_shadow (soft warm-neutral radial shadow disc)
  paintRadialDisc(ctx, 4, 4, 120, 2.2, 255, 255, 255, 1.0, false);
  register('_fx_shadow', 0, 0, 128, 128);

  // 1: _fx_glow (broad smooth luminous radial halo)
  paintRadialDisc(ctx, 132, 4, 120, 2.8, 255, 255, 255, 1.0, false);
  register('_fx_glow', 128, 0, 128, 128);

  // 2: _fx_ring (smooth glowing ring)
  paintRadialDisc(ctx, 260, 4, 120, 2.0, 255, 255, 255, 1.0, true);
  register('_fx_ring', 256, 0, 128, 128);

  // 3: _fx_bullet_rim (crisp anti-aliased circle)
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(384 + 64, 64, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fx_bullet_rim', 384, 0, 128, 128);

  // 4: _fx_bullet_hot (luminous center)
  paintRadialDisc(ctx, 516, 4, 120, 1.15, 255, 255, 255, 1.0, false);
  register('_fx_bullet_hot', 512, 0, 128, 128);

  // 5: _fx_puff (painterly gouache puff cloud)
  ctx.save();
  ctx.translate(640 + 64, 64);
  ctx.fillStyle = '#ffffff';
  const puffLobes = [
    [0, 0, 34],
    [-20, 6, 24],
    [22, 4, 25],
    [-10, -18, 24],
    [14, -15, 22],
    [2, 18, 23],
  ];
  for (const [lx, ly, lr] of puffLobes) {
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  register('_fx_puff', 640, 0, 128, 128);

  // 6: _fx_spark (elongated glowing diamond)
  ctx.save();
  ctx.translate(768 + 64, 64);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(52, 0);
  ctx.quadraticCurveTo(8, 10, 0, 22);
  ctx.quadraticCurveTo(-8, 10, -52, 0);
  ctx.quadraticCurveTo(-8, -10, 0, -22);
  ctx.quadraticCurveTo(8, -10, 52, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  register('_fx_spark', 768, 0, 128, 128);

  // 7: _fx_star (4-point sparkle star)
  ctx.save();
  ctx.translate(896 + 64, 64);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? 50 : 14;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  register('_fx_star', 896, 0, 128, 128);

  // --- Row 1 (y=128, cell=128): Inked Storybook Fallback Hero, Thruster, Enemies, Ally ---
  const INK = INK_OUTLINE_HEX;

  // 0: _fb_ship_0 (Hero ship pointing UP, cream-gold hull + teal cockpit gem + #270804 ink)
  ctx.save();
  ctx.translate(64, 128 + 64);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Wings & hull
  const hullGrad = ctx.createLinearGradient(0, -48, 0, 44);
  hullGrad.addColorStop(0, '#fff4d6');
  hullGrad.addColorStop(0.55, '#f0d59c');
  hullGrad.addColorStop(1, '#d98f46');
  ctx.fillStyle = hullGrad;
  ctx.strokeStyle = '#240d0b';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.bezierCurveTo(18, -32, 34, -4, 46, 28);
  ctx.quadraticCurveTo(26, 36, 14, 24);
  ctx.lineTo(10, 38);
  ctx.quadraticCurveTo(0, 44, -10, 38);
  ctx.lineTo(-14, 24);
  ctx.quadraticCurveTo(-26, 36, -46, 28);
  ctx.bezierCurveTo(-34, -4, -18, -32, 0, -48);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Warm wing accent stripes
  ctx.fillStyle = '#e89643';
  ctx.beginPath();
  ctx.ellipse(-22, 16, 10, 5, -0.45, 0, Math.PI * 2);
  ctx.ellipse(22, 16, 10, 5, 0.45, 0, Math.PI * 2);
  ctx.fill();
  // Teal cockpit gem
  const gemGrad = ctx.createLinearGradient(0, -24, 0, 12);
  gemGrad.addColorStop(0, '#8ffcf0');
  gemGrad.addColorStop(0.5, '#18b5a4');
  gemGrad.addColorStop(1, '#0d6e66');
  ctx.fillStyle = gemGrad;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.ellipse(0, -6, 13, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Specular highlight dot
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(-4, -14, 4, 6, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fb_ship_0', 0, 128, 128, 128);

  // 1: _fb_ship_thruster (warm teardrop thruster plume pointing DOWN)
  ctx.save();
  ctx.translate(128 + 64, 128 + 64);
  const thrGrad = ctx.createLinearGradient(0, -34, 0, 46);
  thrGrad.addColorStop(0, '#ffffff');
  thrGrad.addColorStop(0.4, '#ffe17a');
  thrGrad.addColorStop(1, 'rgba(255, 118, 40, 0)');
  ctx.fillStyle = thrGrad;
  ctx.beginPath();
  ctx.moveTo(0, 46);
  ctx.bezierCurveTo(24, 10, 22, -26, 0, -34);
  ctx.bezierCurveTo(-22, -26, -24, 10, 0, 46);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  register('_fb_ship_thruster', 128, 128, 128, 128);

  // 2: _fb_enemy_round (expressive storybook bug/shooter, neutral bright base so tier tint shines!)
  ctx.save();
  ctx.translate(256 + 64, 128 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  // Little side wings
  ctx.fillStyle = '#fff5e4';
  ctx.beginPath();
  ctx.ellipse(-34, 4, 16, 22, -0.35, 0, Math.PI * 2);
  ctx.ellipse(34, 4, 16, 22, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Main rounded carapace
  const eGrad = ctx.createLinearGradient(0, -38, 0, 38);
  eGrad.addColorStop(0, '#ffffff');
  eGrad.addColorStop(1, '#c8b4a6');
  ctx.fillStyle = eGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Expressive glowing visor/core facing UP
  ctx.fillStyle = '#270804';
  ctx.beginPath();
  ctx.ellipse(0, -14, 18, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff6b4a';
  ctx.beginPath();
  ctx.arc(-7, -15, 5.5, 0, Math.PI * 2);
  ctx.arc(7, -15, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff8eb';
  ctx.beginPath();
  ctx.arc(-8.5, -16.5, 2, 0, Math.PI * 2);
  ctx.arc(5.5, -16.5, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fb_enemy_round', 256, 128, 128, 128);

  // 3: _fb_enemy_charger (horned armored beetle pointing UP)
  ctx.save();
  ctx.translate(384 + 64, 128 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#f8f0e4';
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.lineTo(22, -16);
  ctx.lineTo(42, 16);
  ctx.lineTo(22, 40);
  ctx.lineTo(-22, 40);
  ctx.lineTo(-42, 16);
  ctx.lineTo(-22, -16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Mandibles
  ctx.fillStyle = '#ff6e42';
  ctx.beginPath();
  ctx.ellipse(0, -8, 12, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  register('_fb_enemy_charger', 384, 128, 128, 128);

  // 4: _fb_enemy_turret (8-petal radial sentry)
  ctx.save();
  ctx.translate(512 + 64, 128 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.5;
  ctx.fillStyle = '#f2e8dc';
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const rad = i % 2 === 0 ? 44 : 28;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ff5050';
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff9ee';
  ctx.beginPath();
  ctx.arc(-4, -4, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fb_enemy_turret', 512, 128, 128, 128);

  // 5: _fb_enemy_blocker (armored invincible obsidian sentinel)
  ctx.save();
  ctx.translate(640 + 64, 128 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.fillStyle = '#4e4664';
  ctx.beginPath();
  ctx.roundRect(-38, -38, 76, 76, 18);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#d4c3ff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-24, -24, 48, 48, 10);
  ctx.stroke();
  ctx.restore();
  register('_fb_enemy_blocker', 640, 128, 128, 128);

  // 6: _fb_boss (grand storybook winged boss construct)
  ctx.save();
  ctx.translate(768 + 64, 128 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.5;
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#f0dec2';
  ctx.beginPath();
  ctx.moveTo(0, -52);
  ctx.lineTo(28, -28);
  ctx.lineTo(54, -8);
  ctx.lineTo(44, 34);
  ctx.lineTo(18, 48);
  ctx.lineTo(-18, 48);
  ctx.lineTo(-44, 34);
  ctx.lineTo(-54, -8);
  ctx.lineTo(-28, -28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Inner crown & glowing power core
  ctx.fillStyle = '#e04f38';
  ctx.beginPath();
  ctx.arc(0, 2, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff2aa';
  ctx.beginPath();
  ctx.arc(0, 2, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fb_boss', 768, 128, 128, 128);

  // 7: _fb_ally (mini helper wingman ship)
  ctx.save();
  ctx.translate(896 + 64, 128 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.fillStyle = '#9cf5e8';
  ctx.beginPath();
  ctx.moveTo(0, -38);
  ctx.lineTo(32, 26);
  ctx.lineTo(0, 14);
  ctx.lineTo(-32, 26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, -6, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fb_ally', 896, 128, 128, 128);

  // --- Row 2 (y=256, cell=128): Props, Bushes, Crystals, Water Flora, Checkpoints, Portal ---
  // 0: _fb_crystal
  ctx.save();
  ctx.translate(64, 256 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.5;
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#d8faff';
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.lineTo(24, -12);
  ctx.lineTo(18, 42);
  ctx.lineTo(-18, 42);
  ctx.lineTo(-24, -12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -42);
  ctx.lineTo(12, -10);
  ctx.lineTo(0, 32);
  ctx.lineTo(-10, -10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  register('_fb_crystal', 0, 256, 128, 128);

  // 1: _fb_bush (lush storybook gouache shrub)
  ctx.save();
  ctx.translate(128 + 64, 256 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.fillStyle = '#4e9649';
  const bLobes = [
    [-22, 10, 24],
    [22, 10, 24],
    [0, -16, 26],
    [0, 14, 26],
  ];
  ctx.beginPath();
  for (const [lx, ly, lr] of bLobes) {
    ctx.moveTo(lx + lr, ly);
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();
  // Sunlit crown highlights
  ctx.fillStyle = '#89cc64';
  ctx.beginPath();
  ctx.arc(-8, -14, 16, 0, Math.PI * 2);
  ctx.arc(14, -4, 13, 0, Math.PI * 2);
  ctx.arc(-18, 2, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fb_bush', 128, 256, 128, 128);

  // 2: _fb_rock
  ctx.save();
  ctx.translate(256 + 64, 256 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.fillStyle = '#c8b8a4';
  ctx.beginPath();
  ctx.moveTo(-36, 18);
  ctx.quadraticCurveTo(-40, -24, -8, -36);
  ctx.quadraticCurveTo(32, -34, 38, 12);
  ctx.quadraticCurveTo(28, 38, -2, 36);
  ctx.quadraticCurveTo(-32, 36, -36, 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ece2d4';
  ctx.beginPath();
  ctx.ellipse(-8, -12, 18, 11, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fb_rock', 256, 256, 128, 128);

  // 3: _fb_lilypad
  ctx.save();
  ctx.translate(384 + 64, 256 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5.5;
  ctx.fillStyle = '#4ea65b';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 42, 0.35, Math.PI * 2 - 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#8ad67a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-26, -12);
  ctx.moveTo(0, 0);
  ctx.lineTo(-14, 26);
  ctx.moveTo(0, 0);
  ctx.lineTo(14, -26);
  ctx.stroke();
  ctx.restore();
  register('_fb_lilypad', 384, 256, 128, 128);

  // 4: _fb_lotus
  ctx.save();
  ctx.translate(512 + 64, 256 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5;
  ctx.fillStyle = '#ffbcd4';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.beginPath();
    ctx.ellipse(0, -18, 11, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#ffe266';
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  register('_fb_lotus', 512, 256, 128, 128);

  // 5: _fb_checkpoint_off (teal obelisk #30c7a3/#22735f)
  ctx.save();
  ctx.translate(640 + 64, 256 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.5;
  ctx.fillStyle = '#22735f';
  ctx.beginPath();
  ctx.roundRect(-24, -44, 48, 88, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#30c7a3';
  ctx.beginPath();
  ctx.moveTo(0, -28);
  ctx.lineTo(14, 0);
  ctx.lineTo(0, 28);
  ctx.lineTo(-14, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  register('_fb_checkpoint_off', 640, 256, 128, 128);

  // 6: _fb_checkpoint_on (warm amber obelisk #ffad51/#b26a3e)
  ctx.save();
  ctx.translate(768 + 64, 256 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.5;
  ctx.fillStyle = '#b26a3e';
  ctx.beginPath();
  ctx.roundRect(-24, -44, 48, 88, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffcf70';
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.lineTo(16, 0);
  ctx.lineTo(0, 30);
  ctx.lineTo(-16, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  register('_fb_checkpoint_on', 768, 256, 128, 128);

  // 7: _fb_portal (swirling magical vortex)
  ctx.save();
  ctx.translate(896 + 64, 256 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.fillStyle = '#2f2059';
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#6cf2ff';
  ctx.lineWidth = 7;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(0, 0, 34 - i * 10, i * 1.4, i * 1.4 + Math.PI * 1.35);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fb_portal', 896, 256, 128, 128);

  // --- Row 3 (y=384, cell=128): NPCs, Pickups, Shrine, Shard, White ---
  // 0: _fb_npc
  ctx.save();
  ctx.translate(64, 384 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.5;
  ctx.fillStyle = '#f2d9b1';
  ctx.beginPath();
  ctx.arc(0, -10, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#4e8fc2';
  ctx.beginPath();
  ctx.roundRect(-26, 10, 52, 30, 14);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(-9, -12, 4.5, 0, Math.PI * 2);
  ctx.arc(9, -12, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fb_npc', 0, 384, 128, 128);

  // 1: _fb_npc_crystal
  ctx.save();
  ctx.translate(128 + 64, 384 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.fillStyle = '#5ee8ff';
  ctx.beginPath();
  ctx.moveTo(0, -50);
  ctx.lineTo(36, -14);
  ctx.lineTo(28, 44);
  ctx.lineTo(-28, 44);
  ctx.lineTo(-36, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.moveTo(-4, -40);
  ctx.lineTo(14, -8);
  ctx.lineTo(-8, 34);
  ctx.lineTo(-22, -6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  register('_fb_npc_crystal', 128, 384, 128, 128);

  // 2: _fb_pickup_heart
  ctx.save();
  ctx.translate(256 + 64, 384 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.5;
  ctx.fillStyle = '#ff4b68';
  ctx.beginPath();
  ctx.moveTo(0, 36);
  ctx.bezierCurveTo(-46, 6, -44, -36, -18, -36);
  ctx.bezierCurveTo(-4, -36, 0, -22, 0, -22);
  ctx.bezierCurveTo(0, -22, 4, -36, 18, -36);
  ctx.bezierCurveTo(44, -36, 46, 6, 0, 36);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffbdcb';
  ctx.beginPath();
  ctx.ellipse(-14, -14, 7, 5, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fb_pickup_heart', 256, 384, 128, 128);

  // 3: _fb_pickup_energy
  ctx.save();
  ctx.translate(384 + 64, 384 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.5;
  ctx.fillStyle = '#40dfff';
  ctx.beginPath();
  ctx.moveTo(8, -44);
  ctx.lineTo(-26, 4);
  ctx.lineTo(-2, 4);
  ctx.lineTo(-10, 44);
  ctx.lineTo(28, -4);
  ctx.lineTo(4, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  register('_fb_pickup_energy', 384, 384, 128, 128);

  // 4: _fb_pickup_gem
  ctx.save();
  ctx.translate(512 + 64, 384 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6.5;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -42);
  ctx.lineTo(30, 0);
  ctx.lineTo(0, 42);
  ctx.lineTo(-30, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  register('_fb_pickup_gem', 512, 384, 128, 128);

  // 5: _fb_pickup_scarab
  ctx.save();
  ctx.translate(640 + 64, 384 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.fillStyle = '#ffcf48';
  ctx.beginPath();
  ctx.ellipse(0, 4, 28, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2ad6c0';
  ctx.beginPath();
  ctx.arc(0, -24, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  register('_fb_pickup_scarab', 640, 384, 128, 128);

  // 6: _fb_pickup_major
  ctx.save();
  ctx.translate(768 + 64, 384 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.fillStyle = '#ffe066';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rad = i % 2 === 0 ? 44 : 22;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff9de';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  register('_fb_pickup_major', 768, 384, 128, 128);

  // 7: _fb_shrine (Dungeon4 BossDead4 fallen shrine)
  ctx.save();
  ctx.translate(896 + 64, 384 + 64);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.fillStyle = '#7c758a';
  ctx.beginPath();
  ctx.roundRect(-42, -32, 84, 68, 14);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#a99bd4';
  ctx.beginPath();
  ctx.arc(0, -2, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  register('_fb_shrine', 896, 384, 128, 128);

  // --- Row 4 (y=512): _fx_shard, _fx_white, and outlined bitmap font ---
  ctx.save();
  ctx.translate(64, 512 + 64);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -40);
  ctx.lineTo(24, 32);
  ctx.lineTo(-24, 20);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  register('_fx_shard', 0, 512, 128, 128);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(132, 516, 120, 120);
  register('_fx_white', 128, 512, 128, 128);

  // Crisp outlined bitmap font glyphs for pooled WebGL2 floating combat text (y=640..832)
  ctx.save();
  ctx.font = '900 40px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const cellW = 64;
  const cellH = 64;
  const cols = 16;
  for (let i = 0; i < FONT_CHARS.length; i++) {
    const ch = FONT_CHARS[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const gx = col * cellW;
    const gy = 640 + row * cellH;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.strokeText(ch, gx + cellW * 0.5, gy + cellH * 0.52);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(ch, gx + cellW * 0.5, gy + cellH * 0.52);
    const pad = 3;
    glyphMap.set(ch, {
      x: gx + pad,
      y: gy + pad,
      w: cellW - pad * 2,
      h: cellH - pad * 2,
      u0: (gx + pad) / S,
      v0: (gy + pad) / S,
      u1: (gx + cellW - pad) / S,
      v1: (gy + cellH - pad) / S,
      pivotX: 0.5,
      pivotY: 0.5,
      aspect: 1,
    });
  }
  ctx.restore();

  return { canvas, regions, glyphMap };
}

// ============================================================================
// 5. Zero-Allocation WebGL2 Batches (SpriteBatch, CliffBatch, WaterBatch, LightBatch)
// ============================================================================

const SPRITE_FLOATS_PER_VERT = 11; // x, y, u, v, r, g, b, a, flash, texSlot, outline
const MAX_SPRITE_QUADS = 8192;

export class SpriteBatch {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;
  private readonly ibo: WebGLBuffer;
  private readonly vertices: Float32Array;

  private readonly uViewProj: WebGLUniformLocation | null;
  private readonly uTex0: WebGLUniformLocation | null;
  private readonly uTex1: WebGLUniformLocation | null;
  private readonly uTex0InvSize: WebGLUniformLocation | null;
  private readonly uOutlineColor: WebGLUniformLocation | null;

  private quadCount = 0;
  private blendMode: 'alpha' | 'additive' = 'alpha';
  private activeTex0: WebGLTexture | null = null;
  private activeTex1: WebGLTexture | null = null;
  private drawCalls = 0;

  constructor(gl: WebGL2RenderingContext, program: WebGLProgram) {
    this.gl = gl;
    this.program = program;
    this.vertices = new Float32Array(MAX_SPRITE_QUADS * 4 * SPRITE_FLOATS_PER_VERT);

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vao || !vbo || !ibo) {
      throw new Error('[Render] Failed to allocate SpriteBatch GPU buffers');
    }
    this.vao = vao;
    this.vbo = vbo;
    this.ibo = ibo;

    // Pre-build static quad index buffer once
    const indices = new Uint16Array(MAX_SPRITE_QUADS * 6);
    for (let i = 0; i < MAX_SPRITE_QUADS; i++) {
      const vi = i * 4;
      const ii = i * 6;
      indices[ii] = vi;
      indices[ii + 1] = vi + 1;
      indices[ii + 2] = vi + 2;
      indices[ii + 3] = vi;
      indices[ii + 4] = vi + 2;
      indices[ii + 5] = vi + 3;
    }

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertices.byteLength, gl.DYNAMIC_DRAW);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    const stride = SPRITE_FLOATS_PER_VERT * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 32);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 36);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 1, gl.FLOAT, false, stride, 40);

    gl.bindVertexArray(null);

    this.uViewProj = gl.getUniformLocation(program, 'uViewProj');
    this.uTex0 = gl.getUniformLocation(program, 'uTex0');
    this.uTex1 = gl.getUniformLocation(program, 'uTex1');
    this.uTex0InvSize = gl.getUniformLocation(program, 'uTex0InvSize');
    this.uOutlineColor = gl.getUniformLocation(program, 'uOutlineColor');
  }

  public begin(
    viewProj: Float32Array,
    tex0: WebGLTexture | null,
    tex0InvW: number,
    tex0InvH: number,
    tex1: WebGLTexture,
    outlineColor: RgbTuple,
    blendMode: 'alpha' | 'additive' = 'alpha',
  ): void {
    const gl = this.gl;
    this.quadCount = 0;
    this.drawCalls = 0;
    this.activeTex0 = tex0 ?? tex1;
    this.activeTex1 = tex1;
    this.blendMode = blendMode;

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.uViewProj, false, viewProj);
    gl.uniform1i(this.uTex0, 0);
    gl.uniform1i(this.uTex1, 1);
    gl.uniform2f(this.uTex0InvSize, tex0InvW, tex0InvH);
    gl.uniform3f(this.uOutlineColor, outlineColor.r, outlineColor.g, outlineColor.b);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.activeTex0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.activeTex1);

    this.applyBlendMode();
  }

  private applyBlendMode(): void {
    const gl = this.gl;
    gl.enable(gl.BLEND);
    if (this.blendMode === 'additive') {
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE);
    } else {
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
  }

  public setBlendMode(mode: 'alpha' | 'additive'): void {
    if (this.blendMode === mode) return;
    this.flush();
    this.blendMode = mode;
    this.applyBlendMode();
  }

  public drawQuad(
    cx: number,
    cy: number,
    w: number,
    h: number,
    rotation: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    r: number,
    g: number,
    b: number,
    a: number,
    flash = 0,
    texSlot = 1,
    outline = 0,
  ): void {
    if (this.quadCount >= MAX_SPRITE_QUADS) {
      this.flush();
    }

    const hw = w * 0.5;
    const hh = h * 0.5;
    let x0: number;
    let y0: number;
    let x1: number;
    let y1: number;
    let x2: number;
    let y2: number;
    let x3: number;
    let y3: number;

    if (rotation === 0) {
      x0 = cx - hw; y0 = cy + hh;
      x1 = cx + hw; y1 = cy + hh;
      x2 = cx + hw; y2 = cy - hh;
      x3 = cx - hw; y3 = cy - hh;
    } else {
      const c = Math.cos(rotation);
      const s = Math.sin(rotation);
      const cHw = c * hw;
      const sHw = s * hw;
      const cHh = c * hh;
      const sHh = s * hh;
      // Top-left (-hw, +hh)
      x0 = cx - cHw - sHh; y0 = cy - sHw + cHh;
      // Top-right (+hw, +hh)
      x1 = cx + cHw - sHh; y1 = cy + sHw + cHh;
      // Bottom-right (+hw, -hh)
      x2 = cx + cHw + sHh; y2 = cy + sHw - cHh;
      // Bottom-left (-hw, -hh)
      x3 = cx - cHw + sHh; y3 = cy - sHw - cHh;
    }

    const v = this.vertices;
    let o = this.quadCount * 4 * SPRITE_FLOATS_PER_VERT;

    // Top-left (u0, v0)
    v[o++] = x0; v[o++] = y0; v[o++] = u0; v[o++] = v0;
    v[o++] = r;  v[o++] = g;  v[o++] = b;  v[o++] = a;
    v[o++] = flash; v[o++] = texSlot; v[o++] = outline;

    // Top-right (u1, v0)
    v[o++] = x1; v[o++] = y1; v[o++] = u1; v[o++] = v0;
    v[o++] = r;  v[o++] = g;  v[o++] = b;  v[o++] = a;
    v[o++] = flash; v[o++] = texSlot; v[o++] = outline;

    // Bottom-right (u1, v1)
    v[o++] = x2; v[o++] = y2; v[o++] = u1; v[o++] = v1;
    v[o++] = r;  v[o++] = g;  v[o++] = b;  v[o++] = a;
    v[o++] = flash; v[o++] = texSlot; v[o++] = outline;

    // Bottom-left (u0, v1)
    v[o++] = x3; v[o++] = y3; v[o++] = u0; v[o++] = v1;
    v[o++] = r;  v[o++] = g;  v[o++] = b;  v[o++] = a;
    v[o++] = flash; v[o++] = texSlot; v[o++] = outline;

    this.quadCount++;
  }

  public drawRegion(
    region: NormalizedAtlasRegion,
    cx: number,
    cy: number,
    w: number,
    h: number,
    rotation: number,
    r: number,
    g: number,
    b: number,
    a: number,
    flash: number,
    texSlot: number,
    outline = 0,
  ): void {
    this.drawQuad(
      cx,
      cy,
      w,
      h,
      rotation,
      region.u0,
      region.v0,
      region.u1,
      region.v1,
      r,
      g,
      b,
      a,
      flash,
      texSlot,
      outline,
    );
  }

  public flush(): number {
    if (this.quadCount === 0) return 0;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const floatCount = this.quadCount * 4 * SPRITE_FLOATS_PER_VERT;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertices.subarray(0, floatCount));
    gl.drawElements(gl.TRIANGLES, this.quadCount * 6, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    this.quadCount = 0;
    this.drawCalls++;
    return 1;
  }

  public end(): number {
    this.flush();
    return this.drawCalls;
  }

  public dispose(): void {
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteBuffer(this.vbo);
    this.gl.deleteBuffer(this.ibo);
  }
}

// ----------------------------------------------------------------------------
// Zero-Allocation WaterBatch (Pass 1)
// ----------------------------------------------------------------------------

const WATER_FLOATS_PER_VERT = 7; // x, y, lx, ly, hw, hh, deep
const MAX_WATER_QUADS = 1024;

export class WaterBatch {
  private readonly gl: WebGL2RenderingContext;
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;
  private readonly ibo: WebGLBuffer;
  private readonly vertices: Float32Array;
  private quadCount = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.vertices = new Float32Array(MAX_WATER_QUADS * 4 * WATER_FLOATS_PER_VERT);

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vao || !vbo || !ibo) throw new Error('[Render] Failed to allocate WaterBatch');
    this.vao = vao;
    this.vbo = vbo;
    this.ibo = ibo;

    const indices = new Uint16Array(MAX_WATER_QUADS * 6);
    for (let i = 0; i < MAX_WATER_QUADS; i++) {
      const vi = i * 4;
      const ii = i * 6;
      indices[ii] = vi;
      indices[ii + 1] = vi + 1;
      indices[ii + 2] = vi + 2;
      indices[ii + 3] = vi;
      indices[ii + 4] = vi + 2;
      indices[ii + 5] = vi + 3;
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertices.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    const stride = WATER_FLOATS_PER_VERT * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 24);
    gl.bindVertexArray(null);
  }

  public reset(): void {
    this.quadCount = 0;
  }

  public addWaterRect(x: number, y: number, w: number, h: number, deep: number): void {
    if (this.quadCount >= MAX_WATER_QUADS) return;
    const hw = w * 0.5;
    const hh = h * 0.5;
    const pad = 0.22; // room for organic shoreline wave
    const cx = x + hw;
    const cy = y + hh;
    const px = hw + pad;
    const py = hh + pad;
    const lx = px / Math.max(0.001, hw);
    const ly = py / Math.max(0.001, hh);

    const v = this.vertices;
    let o = this.quadCount * 4 * WATER_FLOATS_PER_VERT;
    v[o++] = cx - px; v[o++] = cy + py; v[o++] = -lx; v[o++] = ly;  v[o++] = hw; v[o++] = hh; v[o++] = deep;
    v[o++] = cx + px; v[o++] = cy + py; v[o++] = lx;  v[o++] = ly;  v[o++] = hw; v[o++] = hh; v[o++] = deep;
    v[o++] = cx + px; v[o++] = cy - py; v[o++] = lx;  v[o++] = -ly; v[o++] = hw; v[o++] = hh; v[o++] = deep;
    v[o++] = cx - px; v[o++] = cy - py; v[o++] = -lx; v[o++] = -ly; v[o++] = hw; v[o++] = hh; v[o++] = deep;
    this.quadCount++;
  }

  public flush(): number {
    if (this.quadCount === 0) return 0;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertices.subarray(0, this.quadCount * 4 * WATER_FLOATS_PER_VERT));
    gl.drawElements(gl.TRIANGLES, this.quadCount * 6, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    this.quadCount = 0;
    return 1;
  }

  public dispose(): void {
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteBuffer(this.vbo);
    this.gl.deleteBuffer(this.ibo);
  }
}

// ----------------------------------------------------------------------------
// Zero-Allocation CliffBatch (Pass 2: 4-band cliffs, walls, bridges, shadows)
// ----------------------------------------------------------------------------

const CLIFF_FLOATS_PER_VERT = 8; // x, y, lx, ly, hw, hh, elev, kind
const MAX_CLIFF_QUADS = 2048;

export class CliffBatch {
  private readonly gl: WebGL2RenderingContext;
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;
  private readonly ibo: WebGLBuffer;
  private readonly vertices: Float32Array;
  private quadCount = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.vertices = new Float32Array(MAX_CLIFF_QUADS * 4 * CLIFF_FLOATS_PER_VERT);

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vao || !vbo || !ibo) throw new Error('[Render] Failed to allocate CliffBatch');
    this.vao = vao;
    this.vbo = vbo;
    this.ibo = ibo;

    const indices = new Uint16Array(MAX_CLIFF_QUADS * 6);
    for (let i = 0; i < MAX_CLIFF_QUADS; i++) {
      const vi = i * 4;
      const ii = i * 6;
      indices[ii] = vi;
      indices[ii + 1] = vi + 1;
      indices[ii + 2] = vi + 2;
      indices[ii + 3] = vi;
      indices[ii + 4] = vi + 2;
      indices[ii + 5] = vi + 3;
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertices.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    const stride = CLIFF_FLOATS_PER_VERT * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 28);
    gl.bindVertexArray(null);
  }

  public reset(): void {
    this.quadCount = 0;
  }

  public addRect(
    x: number,
    y: number,
    w: number,
    h: number,
    elev: number,
    kind: number,
  ): void {
    if (this.quadCount >= MAX_CLIFF_QUADS) return;
    const hw = w * 0.5;
    const hh = h * 0.5;
    const pad = kind === 9 ? 0.3 : 0.14;
    const cx = x + hw;
    const cy = y + hh;
    const px = hw + pad;
    const py = hh + pad;
    const lx = px / Math.max(0.001, hw);
    const ly = py / Math.max(0.001, hh);

    const v = this.vertices;
    let o = this.quadCount * 4 * CLIFF_FLOATS_PER_VERT;
    v[o++] = cx - px; v[o++] = cy + py; v[o++] = -lx; v[o++] = ly;  v[o++] = hw; v[o++] = hh; v[o++] = elev; v[o++] = kind;
    v[o++] = cx + px; v[o++] = cy + py; v[o++] = lx;  v[o++] = ly;  v[o++] = hw; v[o++] = hh; v[o++] = elev; v[o++] = kind;
    v[o++] = cx + px; v[o++] = cy - py; v[o++] = lx;  v[o++] = -ly; v[o++] = hw; v[o++] = hh; v[o++] = elev; v[o++] = kind;
    v[o++] = cx - px; v[o++] = cy - py; v[o++] = -lx; v[o++] = -ly; v[o++] = hw; v[o++] = hh; v[o++] = elev; v[o++] = kind;
    this.quadCount++;
  }

  public flush(): number {
    if (this.quadCount === 0) return 0;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertices.subarray(0, this.quadCount * 4 * CLIFF_FLOATS_PER_VERT));
    gl.drawElements(gl.TRIANGLES, this.quadCount * 6, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    this.quadCount = 0;
    return 1;
  }

  public dispose(): void {
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteBuffer(this.vbo);
    this.gl.deleteBuffer(this.ibo);
  }
}

// ----------------------------------------------------------------------------
// Zero-Allocation LightBatch (Pass 6B: 2D Analytical Radial Lights)
// ----------------------------------------------------------------------------

const LIGHT_FLOATS_PER_VERT = 9; // x, y, lx, ly, r, g, b, intensity, falloff
const MAX_LIGHTS = 512;

export class LightBatch {
  private readonly gl: WebGL2RenderingContext;
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;
  private readonly ibo: WebGLBuffer;
  private readonly vertices: Float32Array;
  private lightCount = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.vertices = new Float32Array(MAX_LIGHTS * 4 * LIGHT_FLOATS_PER_VERT);

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vao || !vbo || !ibo) throw new Error('[Render] Failed to allocate LightBatch');
    this.vao = vao;
    this.vbo = vbo;
    this.ibo = ibo;

    const indices = new Uint16Array(MAX_LIGHTS * 6);
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const vi = i * 4;
      const ii = i * 6;
      indices[ii] = vi;
      indices[ii + 1] = vi + 1;
      indices[ii + 2] = vi + 2;
      indices[ii + 3] = vi;
      indices[ii + 4] = vi + 2;
      indices[ii + 5] = vi + 3;
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertices.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    const stride = LIGHT_FLOATS_PER_VERT * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 28);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 32);
    gl.bindVertexArray(null);
  }

  public reset(): void {
    this.lightCount = 0;
  }

  public addLight(
    cx: number,
    cy: number,
    radius: number,
    r: number,
    g: number,
    b: number,
    intensity: number,
    falloff = 2.1,
  ): void {
    if (this.lightCount >= MAX_LIGHTS || radius <= 0.01 || intensity <= 0.005) return;
    const v = this.vertices;
    let o = this.lightCount * 4 * LIGHT_FLOATS_PER_VERT;
    v[o++] = cx - radius; v[o++] = cy + radius; v[o++] = -1; v[o++] = 1;  v[o++] = r; v[o++] = g; v[o++] = b; v[o++] = intensity; v[o++] = falloff;
    v[o++] = cx + radius; v[o++] = cy + radius; v[o++] = 1;  v[o++] = 1;  v[o++] = r; v[o++] = g; v[o++] = b; v[o++] = intensity; v[o++] = falloff;
    v[o++] = cx + radius; v[o++] = cy - radius; v[o++] = 1;  v[o++] = -1; v[o++] = r; v[o++] = g; v[o++] = b; v[o++] = intensity; v[o++] = falloff;
    v[o++] = cx - radius; v[o++] = cy - radius; v[o++] = -1; v[o++] = -1; v[o++] = r; v[o++] = g; v[o++] = b; v[o++] = intensity; v[o++] = falloff;
    this.lightCount++;
  }

  public flush(): number {
    if (this.lightCount === 0) return 0;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertices.subarray(0, this.lightCount * 4 * LIGHT_FLOATS_PER_VERT));
    gl.drawElements(gl.TRIANGLES, this.lightCount * 6, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    this.lightCount = 0;
    return 1;
  }

  public dispose(): void {
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteBuffer(this.vbo);
    this.gl.deleteBuffer(this.ibo);
  }
}
