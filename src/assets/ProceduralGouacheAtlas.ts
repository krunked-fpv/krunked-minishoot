/**
 * Krunked Minishoot Adventures — High-DPI Procedural Storybook Gouache Atlas
 *
 * Node-safe metadata & sprite key catalog (`BUILTIN_SPRITE_KEYS`,
 * `BUILTIN_SPRITE_SPECS`) plus browser high-DPI (`100 PPU`) procedural gouache
 * atlas renderer (`buildBuiltinGouacheAtlas`).
 *
 * Craft rules:
 * - Zero blocky pixel art or untextured flat circles.
 * - Smooth anti-aliased Bezier silhouettes, sunlit top-left gradients, warm
 *   shaded underbellies, soft matte gouache paper grain clipped to each sprite,
 *   specular highlight crescents, and crisp warm espresso-mahogany ink outlines
 *   (`#270804` / `#240d0b`).
 * - All directional ships, enemies, bosses, and thrusters face NOSE-UP (`-Y`
 *   in canvas coordinates), matching retail Unity sprite orientation so
 *   Built-In and Custom Pack sprites hot-swap 1:1 with zero rotation offset.
 */

import {
  ACTIVE_ENEMY_FAMILY_IDS,
  SPRITE_PPU,
  type ActiveEnemyFamilyId,
  type ColorBlindMode,
  type EnemyTier,
  type Rect,
  type Vec2,
} from '../contracts';
import {
  ALLY_DRONE_PALETTE,
  BULLET_PALETTES,
  ENEMY_BLOCKER_PALETTE,
  GOUACHE_SPECULAR,
  HERO_PALETTE,
  INK_OUTLINE,
  PLAYER_INK,
  getBulletPalette,
  getCheckpointPalette,
  getEnemyTierPalette,
  hexToRgbaCss,
  type BulletSpriteKey,
  type EnemyTierPalette,
} from './palettes';

// ============================================================================
// 1. Public Atlas Region & Result Types
// ============================================================================

export const ATLAS_DIRECTIONAL_FACING = 'up' as const;
export const DEFAULT_ATLAS_PAGE_SIZE = 2048 as const;
export const ATLAS_PACK_PADDING = 4 as const;

export interface AtlasSpriteRegion {
  readonly key: string;
  /** Pixel rect inside the atlas canvas (top-left origin) */
  readonly rect: Rect;
  /** Normalized texture coordinates [0..1] (top-left origin) */
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
  readonly width: number;
  readonly height: number;
  readonly pivot: Vec2;
  readonly ppu: number;
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly pageIndex: number;
}

export interface RenderAtlasSource {
  readonly atlasCanvas: HTMLCanvasElement;
  readonly regions: Readonly<Record<string, AtlasSpriteRegion>>;
  readonly width: number;
  readonly height: number;
  readonly isCustomPack: boolean;
  readonly version: number;
}

export interface BuiltinAtlasResult extends RenderAtlasSource {
  readonly spriteCount: number;
  readonly colorBlindMode: ColorBlindMode;
  readonly ppu: number;
}

export interface BuiltinSpriteSpec {
  readonly key: string;
  readonly width: number;
  readonly height: number;
  readonly pivot: Vec2;
  readonly ppu: number;
  readonly category:
    | 'hero'
    | 'enemy'
    | 'boss'
    | 'bullet'
    | 'prop'
    | 'npc'
    | 'pickup'
    | 'fx';
}

// ============================================================================
// 2. Complete Node-Safe Built-In Sprite Catalog (151 High-Craft Sprites)
// ============================================================================

const HERO_LEAN_KEYS = [
  'ship_lean_-3',
  'ship_lean_-2',
  'ship_lean_-1',
  'ship_lean_0',
  'ship_lean_+1',
  'ship_lean_+2',
  'ship_lean_+3',
] as const;

/** Exact retail barrel-roll squash dimensions: 91x87 -> 55x89 -> 38x89 -> 35x89 -> 55x89 */
export const HERO_DASH_FRAME_DIMENSIONS = [
  { key: 'ship_dash_0', width: 91, height: 87 },
  { key: 'ship_dash_1', width: 55, height: 89 },
  { key: 'ship_dash_2', width: 38, height: 89 },
  { key: 'ship_dash_3', width: 35, height: 89 },
  { key: 'ship_dash_4', width: 55, height: 89 },
] as const;

const ENEMY_KEYS: readonly string[] = [
  ...ACTIVE_ENEMY_FAMILY_IDS.flatMap((family) => [
    `enemy_${family}_t1`,
    `enemy_${family}_t2`,
    `enemy_${family}_t3`,
  ]),
  'enemy_Dungeon5BulletBlocker',
];

const BOSS_KEYS = [
  'boss_Boss1',
  'boss_Boss2',
  'boss_Boss3',
  'boss_Boss4',
  'boss_Boss4_form2',
  'boss_BossTrueLast',
  'boss_MinibossScarabA',
  'boss_MinibossScarabB',
  'boss_MinibossScarabC',
  'boss_MinibossSnaker',
  'boss_MinibossBusher',
  'boss_MinibossSheller',
  'boss_MinibossBlober',
  'boss_MinibossDarkerA',
  'boss_MinibossDarkerB',
  'boss_part_turret',
  'boss_part_wing',
  'boss_dead_shrine',
] as const;

const BULLET_KEYS: readonly BulletSpriteKey[] = [
  'bullet_player',
  'bullet_rage',
  'bullet_supershot',
  'bullet_primordial',
  'bullet_burst',
  'bullet_ally',
  'bullet_enemy_std',
  'bullet_enemy_aimed',
  'bullet_enemy_dark',
  'bullet_enemy_death',
] as const;

const PROP_KEYS = [
  'prop_bush_0',
  'prop_bush_1',
  'prop_bush_2',
  'prop_crystal_blue',
  'prop_crystal_red',
  'prop_crystal_gold',
  'prop_crystal_dark',
  'prop_ruin_pillar',
  'prop_ruin_arch',
  'prop_cracked_wall',
  'prop_bridge',
  'prop_springboard',
  'prop_lilypad_0',
  'prop_lilypad_1',
  'prop_lotus',
  'prop_checkpoint_off',
  'prop_checkpoint_on',
  'prop_portal',
  'prop_house',
  'prop_forge',
  'prop_jar',
  'prop_coconut',
  'prop_rock',
] as const;

const NPC_KEYS = [
  'npc_crystal',
  'npc_townsfolk',
  'npc_blacksmith',
  'npc_merchant',
  'npc_bard',
  'npc_healer',
  'npc_scarab_collector',
] as const;

const PICKUP_KEYS = [
  'pickup_hp',
  'pickup_energy',
  'pickup_xp',
  'pickup_supercrystal',
  'pickup_scarab',
  'pickup_gun',
  'pickup_skill',
  'pickup_power',
  'pickup_module',
  'pickup_key',
  'pickup_lore',
  'pickup_map',
] as const;

const FX_KEYS = [
  'fx_shadow_soft',
  'fx_light_radial',
  'fx_ring_shockwave',
  'fx_particle_soft',
] as const;

export const BUILTIN_SPRITE_KEYS: readonly string[] = [
  ...HERO_LEAN_KEYS,
  ...HERO_DASH_FRAME_DIMENSIONS.map((d) => d.key),
  'ship_spirit_aura',
  'thruster_base',
  'thruster_boost',
  'ally_drone',
  ...ENEMY_KEYS,
  ...BOSS_KEYS,
  ...BULLET_KEYS,
  ...PROP_KEYS,
  ...NPC_KEYS,
  ...PICKUP_KEYS,
  ...FX_KEYS,
];

function buildSpriteSpecs(): readonly BuiltinSpriteSpec[] {
  const specs: BuiltinSpriteSpec[] = [];
  const centerPivot: Vec2 = { x: 0.5, y: 0.5 };

  for (const key of HERO_LEAN_KEYS) {
    specs.push({ key, width: 100, height: 100, pivot: centerPivot, ppu: SPRITE_PPU, category: 'hero' });
  }
  for (const dash of HERO_DASH_FRAME_DIMENSIONS) {
    specs.push({
      key: dash.key,
      width: dash.width,
      height: dash.height,
      pivot: centerPivot,
      ppu: SPRITE_PPU,
      category: 'hero',
    });
  }
  specs.push(
    { key: 'ship_spirit_aura', width: 120, height: 120, pivot: centerPivot, ppu: SPRITE_PPU, category: 'hero' },
    { key: 'thruster_base', width: 48, height: 72, pivot: { x: 0.5, y: 0.15 }, ppu: SPRITE_PPU, category: 'hero' },
    { key: 'thruster_boost', width: 64, height: 96, pivot: { x: 0.5, y: 0.15 }, ppu: SPRITE_PPU, category: 'hero' },
    { key: 'ally_drone', width: 64, height: 64, pivot: centerPivot, ppu: SPRITE_PPU, category: 'hero' },
  );

  for (const key of ENEMY_KEYS) {
    specs.push({ key, width: 104, height: 104, pivot: centerPivot, ppu: SPRITE_PPU, category: 'enemy' });
  }

  for (const key of BOSS_KEYS) {
    const isPart = key === 'boss_part_turret' || key === 'boss_part_wing';
    specs.push({
      key,
      width: isPart ? 92 : 176,
      height: isPart ? 92 : 176,
      pivot: centerPivot,
      ppu: SPRITE_PPU,
      category: 'boss',
    });
  }

  for (const key of BULLET_KEYS) {
    const isLarge = key === 'bullet_primordial' || key === 'bullet_burst' || key === 'bullet_enemy_death';
    specs.push({
      key,
      width: isLarge ? 104 : 84,
      height: isLarge ? 104 : 84,
      pivot: centerPivot,
      ppu: SPRITE_PPU,
      category: 'bullet',
    });
  }

  const propSizes: Record<(typeof PROP_KEYS)[number], [number, number]> = {
    prop_bush_0: [112, 112],
    prop_bush_1: [116, 112],
    prop_bush_2: [112, 112],
    prop_crystal_blue: [96, 112],
    prop_crystal_red: [96, 112],
    prop_crystal_gold: [96, 112],
    prop_crystal_dark: [96, 112],
    prop_ruin_pillar: [96, 136],
    prop_ruin_arch: [164, 148],
    prop_cracked_wall: [128, 128],
    prop_bridge: [152, 116],
    prop_springboard: [104, 104],
    prop_lilypad_0: [96, 96],
    prop_lilypad_1: [96, 96],
    prop_lotus: [92, 92],
    prop_checkpoint_off: [108, 140],
    prop_checkpoint_on: [108, 140],
    prop_portal: [148, 148],
    prop_house: [168, 168],
    prop_forge: [152, 132],
    prop_jar: [72, 84],
    prop_coconut: [68, 68],
    prop_rock: [108, 96],
  };
  for (const key of PROP_KEYS) {
    const [width, height] = propSizes[key];
    specs.push({ key, width, height, pivot: centerPivot, ppu: SPRITE_PPU, category: 'prop' });
  }

  for (const key of NPC_KEYS) {
    specs.push({ key, width: 100, height: 108, pivot: centerPivot, ppu: SPRITE_PPU, category: 'npc' });
  }

  for (const key of PICKUP_KEYS) {
    specs.push({ key, width: 84, height: 84, pivot: centerPivot, ppu: SPRITE_PPU, category: 'pickup' });
  }

  for (const key of FX_KEYS) {
    specs.push({ key, width: 144, height: 144, pivot: centerPivot, ppu: SPRITE_PPU, category: 'fx' });
  }

  return specs;
}

export const BUILTIN_SPRITE_SPECS: readonly BuiltinSpriteSpec[] = buildSpriteSpecs();

export const BUILTIN_SPRITE_SPEC_MAP: Readonly<Record<string, BuiltinSpriteSpec>> =
  Object.fromEntries(BUILTIN_SPRITE_SPECS.map((s) => [s.key, s]));

// ============================================================================
// 3. Deterministic Seeded Helpers & Gouache Painterly Primitives
// ============================================================================

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createMulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvasElement(width: number, height: number): HTMLCanvasElement {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    throw new Error(
      'buildBuiltinGouacheAtlas requires a browser DOM Canvas2D context. Use BUILTIN_SPRITE_KEYS in Node.',
    );
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Generates a tileable warm gouache brush-paper pigment grain canvas once per atlas build.
 * Clipped with `source-atop` over each painted sprite to give tactile storybook tooth.
 */
function createGouacheGrainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const size = 96;
  const tile = createCanvasElement(size, size);
  const g = tile.getContext('2d');
  if (!g) return null;

  const rand = createMulberry32(0x5a7f91c3);
  g.clearRect(0, 0, size, size);

  // Soft overlapping warm cream & sepia gouache brush dabs
  for (let i = 0; i < 260; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 1.4 + rand() * 3.8;
    const ry = 0.8 + rand() * 2.1;
    const rot = (rand() - 0.5) * Math.PI;
    const warmLight = rand() > 0.45;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.fillStyle = warmLight
      ? `rgba(255, 249, 232, ${(0.035 + rand() * 0.045).toFixed(3)})`
      : `rgba(54, 18, 10, ${(0.03 + rand() * 0.045).toFixed(3)})`;
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  return ctx.createPattern(tile, 'repeat');
}

function applyClippedGouacheGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pattern: CanvasPattern | null,
  alpha = 0.85,
): void {
  if (!pattern) return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/** Sunlit top-left to warm shaded bottom-right linear gradient */
function sunlitGradient(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  light: string,
  mid: string,
  shade: string,
): CanvasGradient {
  const grad = ctx.createLinearGradient(cx - r * 0.72, cy - r * 0.85, cx + r * 0.72, cy + r * 0.9);
  grad.addColorStop(0, light);
  grad.addColorStop(0.52, mid);
  grad.addColorStop(1, shade);
  return grad;
}

/** Soft crescent specular highlight brushed on upper-left rounded forms */
function drawSpecularCrescent(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rotation = -0.55,
  alpha = 0.65,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.fillStyle = hexToRgbaCss(GOUACHE_SPECULAR, alpha);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Luminous jeweled eye or energy core with outer bloom, mid glow, and hot white glint */
function drawGlowingCore(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  coreColor: string,
  glowColor: string,
  inkColor = INK_OUTLINE,
): void {
  const halo = ctx.createRadialGradient(x, y, r * 0.15, x, y, r * 2.1);
  halo.addColorStop(0, hexToRgbaCss(glowColor, 0.75));
  halo.addColorStop(0.55, hexToRgbaCss(coreColor, 0.25));
  halo.addColorStop(1, hexToRgbaCss(coreColor, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.1, 0, Math.PI * 2);
  ctx.fill();

  const fill = ctx.createRadialGradient(x - r * 0.28, y - r * 0.3, r * 0.1, x, y, r);
  fill.addColorStop(0, '#ffffff');
  fill.addColorStop(0.35, glowColor);
  fill.addColorStop(0.85, coreColor);
  fill.addColorStop(1, inkColor);

  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = inkColor;
  ctx.lineWidth = Math.max(1.5, r * 0.32);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(x - r * 0.28, y - r * 0.28, Math.max(1.1, r * 0.26), 0, Math.PI * 2);
  ctx.fill();
}

function drawInkPath(
  ctx: CanvasRenderingContext2D,
  fill: string | CanvasGradient,
  strokeColor = INK_OUTLINE,
  lineWidth = 3.2,
): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function drawFacetedCrystalCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  light: string,
  mid: string,
  shade: string,
  glow: string,
  shards: readonly { dx: number; dy: number; rot: number; w: number; h: number }[],
): void {
  // Ambient crystalline glow aura
  const aura = ctx.createRadialGradient(cx, cy, 4 * scale, cx, cy, 46 * scale);
  aura.addColorStop(0, hexToRgbaCss(glow, 0.42));
  aura.addColorStop(1, hexToRgbaCss(glow, 0));
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, 46 * scale, 0, Math.PI * 2);
  ctx.fill();

  for (const s of shards) {
    ctx.save();
    ctx.translate(cx + s.dx * scale, cy + s.dy * scale);
    ctx.rotate(s.rot);
    const hw = s.w * 0.5 * scale;
    const hh = s.h * 0.5 * scale;

    // Outer hexagonal crystal body
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, -hh * 0.35);
    ctx.lineTo(hw * 0.78, hh * 0.85);
    ctx.lineTo(0, hh);
    ctx.lineTo(-hw * 0.78, hh * 0.85);
    ctx.lineTo(-hw, -hh * 0.35);
    ctx.closePath();

    const grad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    grad.addColorStop(0, light);
    grad.addColorStop(0.5, mid);
    grad.addColorStop(1, shade);
    drawInkPath(ctx, grad, INK_OUTLINE, 3.0);

    // Sunlit left bevel facet
    ctx.beginPath();
    ctx.moveTo(0, -hh * 0.92);
    ctx.lineTo(-hw * 0.85, -hh * 0.32);
    ctx.lineTo(-hw * 0.12, hh * 0.32);
    ctx.lineTo(0, -hh * 0.05);
    ctx.closePath();
    ctx.fillStyle = hexToRgbaCss('#ffffff', 0.42);
    ctx.fill();

    // Shaded right facet
    ctx.beginPath();
    ctx.moveTo(0, -hh * 0.05);
    ctx.lineTo(hw * 0.85, -hh * 0.32);
    ctx.lineTo(hw * 0.68, hh * 0.78);
    ctx.lineTo(0, hh * 0.92);
    ctx.closePath();
    ctx.fillStyle = hexToRgbaCss(shade, 0.45);
    ctx.fill();

    // Crisp interior ridge line
    ctx.strokeStyle = hexToRgbaCss(INK_OUTLINE, 0.5);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -hh * 0.88);
    ctx.lineTo(0, hh * 0.86);
    ctx.moveTo(-hw * 0.85, -hh * 0.32);
    ctx.lineTo(0, -hh * 0.05);
    ctx.lineTo(hw * 0.85, -hh * 0.32);
    ctx.stroke();

    // Specular edge glint
    ctx.strokeStyle = hexToRgbaCss('#ffffff', 0.82);
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.56, -hh * 0.25);
    ctx.lineTo(-hw * 0.08, -hh * 0.72);
    ctx.stroke();

    ctx.restore();
  }
}

// ============================================================================
// 4. Hero Ship (7-Frame Banking + 5-Frame Barrel-Roll Squash + Aura + Thrusters)
// ============================================================================

/**
 * Renders the iconic Krunked storybook toy starship at lean index -3..+3.
 * Oriented NOSE-UP (`-Y` is forward). Leaning banks one wing closer/brighter
 * and shifts the cockpit perspective across the hull with crisp `#240d0b` ink.
 */
function drawHeroShipLean(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  leanIndex: number,
): void {
  const cx = w * 0.5;
  const cy = h * 0.52;
  const bank = leanIndex / 3; // -1 .. +1
  const absBank = Math.abs(bank);

  const leftWingSpan = 38 * (1 - Math.max(0, -bank) * 0.34 + Math.max(0, bank) * 0.06);
  const rightWingSpan = 38 * (1 - Math.max(0, bank) * 0.34 + Math.max(0, -bank) * 0.06);
  const wingTiltY = bank * 4.5;
  const centerShiftX = bank * 5.2;

  ctx.save();
  ctx.translate(cx, cy);

  // Rear thruster nozzle skirts
  for (const side of [-1, 1]) {
    const nx = centerShiftX * 0.5 + side * (11.5 - absBank * 2.2);
    const ny = 24 + side * wingTiltY * 0.25;
    ctx.beginPath();
    ctx.ellipse(nx, ny, 5.2, 7.0, side * 0.1, 0, Math.PI * 2);
    drawInkPath(ctx, HERO_PALETTE.hullDeep, PLAYER_INK, 2.8);
  }

  // Swept curved storybook wings (single sculptural Bezier contour)
  ctx.beginPath();
  // Nose tip
  ctx.moveTo(centerShiftX * 0.35, -39);
  // Right cheek -> right swept wingtip -> right trailing notch
  ctx.bezierCurveTo(
    centerShiftX * 0.4 + 10,
    -27,
    rightWingSpan * 0.65,
    -8 + wingTiltY,
    rightWingSpan,
    13 + wingTiltY,
  );
  ctx.bezierCurveTo(
    rightWingSpan * 1.03,
    24 + wingTiltY,
    rightWingSpan * 0.66,
    31 + wingTiltY,
    17 + centerShiftX * 0.25,
    23,
  );
  // Tail rear curve
  ctx.quadraticCurveTo(centerShiftX * 0.3, 30, -17 + centerShiftX * 0.25, 23);
  // Left trailing notch -> left swept wingtip -> left cheek -> nose
  ctx.bezierCurveTo(
    -leftWingSpan * 0.66,
    31 - wingTiltY,
    -leftWingSpan * 1.03,
    24 - wingTiltY,
    -leftWingSpan,
    13 - wingTiltY,
  );
  ctx.bezierCurveTo(
    -leftWingSpan * 0.65,
    -8 - wingTiltY,
    centerShiftX * 0.4 - 10,
    -27,
    centerShiftX * 0.35,
    -39,
  );
  ctx.closePath();

  const wingGrad = ctx.createLinearGradient(-34, -34, 34, 30);
  wingGrad.addColorStop(0, bank < 0 ? HERO_PALETTE.hullMid : HERO_PALETTE.highlight);
  wingGrad.addColorStop(0.38, HERO_PALETTE.hullLight);
  wingGrad.addColorStop(0.75, HERO_PALETTE.hullMid);
  wingGrad.addColorStop(1, HERO_PALETTE.hullShade);
  drawInkPath(ctx, wingGrad, PLAYER_INK, 3.6);

  // Wing stripe trim decals (warm apricot-terracotta)
  for (const side of [-1, 1]) {
    const span = side < 0 ? leftWingSpan : rightWingSpan;
    const tilt = side < 0 ? -wingTiltY : wingTiltY;
    ctx.beginPath();
    ctx.moveTo(side * span * 0.56, 3 + tilt * 0.5);
    ctx.quadraticCurveTo(side * span * 0.82, 10 + tilt * 0.85, side * span * 0.88, 19 + tilt);
    ctx.quadraticCurveTo(side * span * 0.66, 22 + tilt * 0.85, side * span * 0.45, 16 + tilt * 0.5);
    ctx.closePath();
    ctx.fillStyle = side * bank > 0 ? HERO_PALETTE.wingTrimShade : HERO_PALETTE.wingTrim;
    ctx.fill();
    ctx.strokeStyle = PLAYER_INK;
    ctx.lineWidth = 1.9;
    ctx.stroke();
  }

  // Sculpted central cream-gold fuselage ridge
  const bodyRx = 15.5 * (1 - absBank * 0.14);
  ctx.beginPath();
  ctx.moveTo(centerShiftX * 0.35, -39);
  ctx.bezierCurveTo(
    centerShiftX + bodyRx,
    -20,
    centerShiftX + bodyRx * 1.05,
    12,
    centerShiftX * 0.5 + 8,
    25,
  );
  ctx.quadraticCurveTo(centerShiftX * 0.4, 29, centerShiftX * 0.5 - 8, 25);
  ctx.bezierCurveTo(
    centerShiftX - bodyRx * 1.05,
    12,
    centerShiftX - bodyRx,
    -20,
    centerShiftX * 0.35,
    -39,
  );
  ctx.closePath();

  const hullGrad = sunlitGradient(
    ctx,
    centerShiftX,
    -4,
    34,
    HERO_PALETTE.highlight,
    HERO_PALETTE.hullLight,
    HERO_PALETTE.hullMid,
  );
  drawInkPath(ctx, hullGrad, PLAYER_INK, 3.0);

  // Subtle nose cream specular sheen
  drawSpecularCrescent(ctx, centerShiftX - 4.2, -19, 3.2, 8.5, -0.18, 0.72);

  // Glowing teal-cyan cockpit gem (#10a090) shifted subtly with banking perspective
  const gemX = centerShiftX * 1.15;
  const gemY = -3.5;
  const gemRx = 8.4 * (1 - absBank * 0.18);
  const gemRy = 12.2;

  // Soft cockpit recess bezel
  ctx.beginPath();
  ctx.ellipse(gemX, gemY + 1, gemRx + 2.2, gemRy + 2.0, bank * 0.08, 0, Math.PI * 2);
  ctx.fillStyle = HERO_PALETTE.hullDeep;
  ctx.fill();

  const gemGrad = ctx.createRadialGradient(
    gemX - gemRx * 0.35,
    gemY - gemRy * 0.35,
    1.5,
    gemX,
    gemY,
    gemRy * 1.1,
  );
  gemGrad.addColorStop(0, HERO_PALETTE.gemHighlight);
  gemGrad.addColorStop(0.42, HERO_PALETTE.gemCore);
  gemGrad.addColorStop(1, HERO_PALETTE.gemDeep);

  ctx.beginPath();
  ctx.ellipse(gemX, gemY, gemRx, gemRy, bank * 0.08, 0, Math.PI * 2);
  drawInkPath(ctx, gemGrad, PLAYER_INK, 2.8);

  // Crisp glossy specular teardrop on teal cockpit canopy
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.ellipse(gemX - gemRx * 0.32, gemY - gemRy * 0.34, gemRx * 0.28, gemRy * 0.32, -0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.beginPath();
  ctx.arc(gemX + gemRx * 0.25, gemY + gemRy * 0.38, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Warm tail stabilizer fin
  ctx.beginPath();
  ctx.moveTo(centerShiftX * 0.3, 14);
  ctx.lineTo(centerShiftX * 0.5 + 3.2, 27);
  ctx.lineTo(centerShiftX * 0.5 - 3.2, 27);
  ctx.closePath();
  drawInkPath(ctx, HERO_PALETTE.wingTrim, PLAYER_INK, 2.2);

  ctx.restore();
}

/**
 * 5-frame Dash barrel-roll squash (`91x87 -> 55x89 -> 38x89 -> 35x89 -> 55x89`).
 * Shows dynamic 3D roll foreshortening of the wings, underside warmth on mid-roll,
 * and luminous motion-sheen streak.
 */
function drawHeroShipDash(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  frameIndex: number,
): void {
  const cx = w * 0.5;
  const cy = h * 0.5;
  // Roll angle across 5 frames: 0 -> ~55deg -> ~95deg -> ~135deg -> ~160deg
  const widthRatio = Math.min(1, w / 91);
  const edgeOn = frameIndex === 2 || frameIndex === 3;
  const showingBelly = frameIndex === 3;

  ctx.save();
  ctx.translate(cx, cy);

  // Subtle dash speed-sheen halo behind ship
  const sheen = ctx.createRadialGradient(0, 0, 4, 0, 0, Math.max(w, h) * 0.48);
  sheen.addColorStop(0, hexToRgbaCss(HERO_PALETTE.spiritAuraHighlight, 0.42));
  sheen.addColorStop(1, hexToRgbaCss(HERO_PALETTE.spiritAuraCore, 0));
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.46, h * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();

  const spanX = w * 0.43;
  const noseY = -h * 0.43;
  const tailY = h * 0.38;

  // Foreshortened rolling hull & wings
  ctx.beginPath();
  ctx.moveTo(0, noseY);
  ctx.bezierCurveTo(spanX * 0.55, noseY * 0.55, spanX, -2, spanX * 0.96, tailY * 0.62);
  ctx.bezierCurveTo(spanX * 0.9, tailY * 1.05, spanX * 0.45, tailY * 1.05, 0, tailY * 0.85);
  ctx.bezierCurveTo(-spanX * 0.45, tailY * 1.05, -spanX * 0.9, tailY * 1.05, -spanX * 0.96, tailY * 0.62);
  ctx.bezierCurveTo(-spanX, -2, -spanX * 0.55, noseY * 0.55, 0, noseY);
  ctx.closePath();

  const grad = ctx.createLinearGradient(-spanX, noseY, spanX, tailY);
  if (showingBelly) {
    grad.addColorStop(0, HERO_PALETTE.hullMid);
    grad.addColorStop(0.55, HERO_PALETTE.hullShade);
    grad.addColorStop(1, HERO_PALETTE.hullDeep);
  } else {
    grad.addColorStop(0, HERO_PALETTE.highlight);
    grad.addColorStop(0.45, HERO_PALETTE.hullLight);
    grad.addColorStop(0.8, HERO_PALETTE.hullMid);
    grad.addColorStop(1, HERO_PALETTE.hullShade);
  }
  drawInkPath(ctx, grad, PLAYER_INK, 3.3);

  // Rolling wing edge ridge when edge-on
  if (edgeOn) {
    ctx.beginPath();
    ctx.moveTo(0, noseY + 4);
    ctx.quadraticCurveTo(frameIndex === 2 ? 5 : -5, 0, 0, tailY - 2);
    ctx.strokeStyle = HERO_PALETTE.highlight;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.strokeStyle = PLAYER_INK;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Cockpit gem (foreshortened along roll)
  const gemW = Math.max(3.6, 8.2 * widthRatio);
  const gemX = frameIndex === 1 ? 4.5 : frameIndex === 4 ? -4.5 : frameIndex === 2 ? 4.2 : 0;
  if (!showingBelly) {
    ctx.beginPath();
    ctx.ellipse(gemX, -3, gemW, 11.5, 0, 0, Math.PI * 2);
    const gg = ctx.createRadialGradient(gemX - gemW * 0.3, -7, 1, gemX, -3, 12);
    gg.addColorStop(0, HERO_PALETTE.gemHighlight);
    gg.addColorStop(0.5, HERO_PALETTE.gemCore);
    gg.addColorStop(1, HERO_PALETTE.gemDeep);
    drawInkPath(ctx, gg, PLAYER_INK, 2.3);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.ellipse(gemX - gemW * 0.25, -7, Math.max(1.2, gemW * 0.3), 3.4, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Underside spine plate during inverted mid-roll
    ctx.beginPath();
    ctx.ellipse(0, 2, Math.max(3.2, spanX * 0.45), 14, 0, 0, Math.PI * 2);
    drawInkPath(ctx, HERO_PALETTE.wingTrim, PLAYER_INK, 2.1);
  }

  ctx.restore();
}

function drawSpiritAura(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w * 0.5;
  const cy = h * 0.52;
  ctx.save();
  ctx.translate(cx, cy);

  // Soft outer cyan spirit halo (#5cd8f1)
  const radial = ctx.createRadialGradient(0, -4, 10, 0, 0, 56);
  radial.addColorStop(0, hexToRgbaCss(HERO_PALETTE.spiritAuraHighlight, 0.72));
  radial.addColorStop(0.48, hexToRgbaCss(HERO_PALETTE.spiritAuraCore, 0.45));
  radial.addColorStop(0.82, hexToRgbaCss(HERO_PALETTE.spiritAuraOuter, 0.16));
  radial.addColorStop(1, hexToRgbaCss(HERO_PALETTE.spiritAuraOuter, 0));
  ctx.fillStyle = radial;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.fill();

  // Winged spirit silhouette contour
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.bezierCurveTo(18, -32, 40, -10, 48, 16);
  ctx.bezierCurveTo(46, 32, 24, 34, 10, 26);
  ctx.quadraticCurveTo(0, 38, -10, 26);
  ctx.bezierCurveTo(-24, 34, -46, 32, -48, 16);
  ctx.bezierCurveTo(-40, -10, -18, -32, 0, -48);
  ctx.closePath();

  const inner = ctx.createLinearGradient(0, -48, 0, 36);
  inner.addColorStop(0, hexToRgbaCss(HERO_PALETTE.spiritAuraHighlight, 0.75));
  inner.addColorStop(0.55, hexToRgbaCss(HERO_PALETTE.spiritAuraCore, 0.48));
  inner.addColorStop(1, hexToRgbaCss(HERO_PALETTE.spiritAuraOuter, 0.18));
  ctx.fillStyle = inner;
  ctx.fill();
  ctx.strokeStyle = hexToRgbaCss(HERO_PALETTE.spiritAuraHighlight, 0.85);
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.restore();
}

function drawThrusterFlame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  boost: boolean,
): void {
  const cx = w * 0.5;
  const topY = h * 0.12;
  const botY = h * 0.92;
  const core = boost ? HERO_PALETTE.thrusterBoostCore : HERO_PALETTE.thrusterBaseCore;
  const mid = boost ? HERO_PALETTE.thrusterBoostMid : HERO_PALETTE.thrusterBaseMid;
  const outer = boost ? HERO_PALETTE.thrusterBoostOuter : HERO_PALETTE.thrusterBaseOuter;

  // Wide outer flame bloom
  const bloom = ctx.createRadialGradient(cx, h * 0.35, 3, cx, h * 0.45, w * 0.52);
  bloom.addColorStop(0, hexToRgbaCss(mid, 0.7));
  bloom.addColorStop(0.6, hexToRgbaCss(outer, 0.28));
  bloom.addColorStop(1, hexToRgbaCss(outer, 0));
  ctx.fillStyle = bloom;
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.45, w * 0.48, h * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer stylized teardrop flame tongue
  ctx.beginPath();
  ctx.moveTo(cx, botY);
  ctx.bezierCurveTo(cx + w * 0.36, h * 0.58, cx + w * 0.32, topY, cx, topY);
  ctx.bezierCurveTo(cx - w * 0.32, topY, cx - w * 0.36, h * 0.58, cx, botY);
  ctx.closePath();
  const fg = ctx.createLinearGradient(cx, topY, cx, botY);
  fg.addColorStop(0, core);
  fg.addColorStop(0.45, mid);
  fg.addColorStop(1, outer);
  ctx.fillStyle = fg;
  ctx.fill();

  // Crisp inner hot core plume
  ctx.beginPath();
  ctx.moveTo(cx, topY + (botY - topY) * 0.62);
  ctx.bezierCurveTo(cx + w * 0.16, h * 0.42, cx + w * 0.15, topY + 2, cx, topY + 2);
  ctx.bezierCurveTo(cx - w * 0.15, topY + 2, cx - w * 0.16, h * 0.42, cx, topY + (botY - topY) * 0.62);
  ctx.closePath();
  ctx.fillStyle = core;
  ctx.fill();
}

function drawAllyDrone(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w * 0.5;
  const cy = h * 0.5;
  ctx.save();
  ctx.translate(cx, cy);

  // Cute winged mini companion pod
  ctx.beginPath();
  ctx.moveTo(0, -23);
  ctx.bezierCurveTo(14, -14, 24, 4, 20, 16);
  ctx.quadraticCurveTo(10, 22, 0, 17);
  ctx.quadraticCurveTo(-10, 22, -20, 16);
  ctx.bezierCurveTo(-24, 4, -14, -14, 0, -23);
  ctx.closePath();

  const grad = sunlitGradient(
    ctx,
    0,
    0,
    22,
    ALLY_DRONE_PALETTE.hullLight,
    ALLY_DRONE_PALETTE.hullMid,
    ALLY_DRONE_PALETTE.hullShade,
  );
  drawInkPath(ctx, grad, ALLY_DRONE_PALETTE.ink, 3.0);

  drawGlowingCore(ctx, 0, -1, 6.2, ALLY_DRONE_PALETTE.hullShade, ALLY_DRONE_PALETTE.core, ALLY_DRONE_PALETTE.ink);
  drawSpecularCrescent(ctx, -6, -9, 2.5, 5.2, -0.45, 0.72);
  ctx.restore();
}

// ============================================================================
// 5. All 20 Active Enemy Families + Dungeon5BulletBlocker (Unique Silhouettes!)
// ============================================================================

function drawEnemyFamily(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  family: ActiveEnemyFamilyId | 'Dungeon5BulletBlocker',
  pal: EnemyTierPalette,
): void {
  const cx = w * 0.5;
  const cy = h * 0.52;
  ctx.save();
  ctx.translate(cx, cy);

  const bodyGrad = (r = 34) => sunlitGradient(ctx, 0, 0, r, pal.bodyLight, pal.bodyMid, pal.bodyShade);

  switch (family) {
    case 'Shooter': {
      // Sleek beetle-wing gunship with forward twin barrels & cyclops eye
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(s * 12 - 4, -40, 8, 20, 3);
        drawInkPath(ctx, pal.bodyShade, pal.ink, 2.6);
      }
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.bezierCurveTo(26, -24, 38, 2, 32, 24);
      ctx.quadraticCurveTo(16, 34, 0, 26);
      ctx.quadraticCurveTo(-16, 34, -32, 24);
      ctx.bezierCurveTo(-38, 2, -26, -24, 0, -34);
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(34), pal.ink, 3.5);
      // Shell seam + highlight
      ctx.strokeStyle = hexToRgbaCss(pal.ink, 0.65);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.lineTo(0, 22);
      ctx.stroke();
      drawSpecularCrescent(ctx, -13, -12, 5, 11, -0.35, 0.55);
      drawGlowingCore(ctx, 0, -8, 8.5, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Creeper': {
      // Multi-legged chittering scarab bug with curved front mandibles
      for (const s of [-1, 1]) {
        for (const ly of [-12, 2, 16]) {
          ctx.beginPath();
          ctx.moveTo(s * 20, ly);
          ctx.quadraticCurveTo(s * 36, ly - 5, s * 40, ly + 8);
          ctx.strokeStyle = pal.ink;
          ctx.lineWidth = 5.5;
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.strokeStyle = pal.bodyShade;
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
        // Mandibles
        ctx.beginPath();
        ctx.moveTo(s * 8, -24);
        ctx.quadraticCurveTo(s * 20, -40, s * 6, -42);
        ctx.quadraticCurveTo(s * 12, -33, s * 4, -26);
        ctx.closePath();
        drawInkPath(ctx, pal.highlight, pal.ink, 2.5);
      }
      ctx.beginPath();
      ctx.ellipse(0, 2, 26, 30, 0, 0, Math.PI * 2);
      drawInkPath(ctx, bodyGrad(30), pal.ink, 3.5);
      // Carapace segments
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 2.2;
      for (const ry of [-4, 8, 18]) {
        ctx.beginPath();
        ctx.arc(0, ry - 12, 23, 0.35, Math.PI - 0.35);
        ctx.stroke();
      }
      drawSpecularCrescent(ctx, -10, -10, 5, 9, -0.3, 0.58);
      drawGlowingCore(ctx, -8, -17, 4.6, pal.eyeCore, pal.eyeGlow, pal.ink);
      drawGlowingCore(ctx, 8, -17, 4.6, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Fighter': {
      // Aggressive swept delta-wing interceptor with twin engine pods
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(s * 22, 16, 7, 14, s * 0.15, 0, Math.PI * 2);
        drawInkPath(ctx, pal.bodyShade, pal.ink, 2.8);
      }
      ctx.beginPath();
      ctx.moveTo(0, -42);
      ctx.lineTo(14, -14);
      ctx.lineTo(40, 12);
      ctx.lineTo(32, 26);
      ctx.lineTo(12, 16);
      ctx.lineTo(0, 28);
      ctx.lineTo(-12, 16);
      ctx.lineTo(-32, 26);
      ctx.lineTo(-40, 12);
      ctx.lineTo(-14, -14);
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(36), pal.ink, 3.5);
      // Center fuselage ridge
      ctx.beginPath();
      ctx.moveTo(0, -38);
      ctx.lineTo(11, 14);
      ctx.lineTo(0, 24);
      ctx.lineTo(-11, 14);
      ctx.closePath();
      drawInkPath(ctx, pal.accent, pal.ink, 2.2);
      drawSpecularCrescent(ctx, -5, -16, 2.6, 8, -0.2, 0.65);
      drawGlowingCore(ctx, 0, -4, 7.5, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Doubler': {
      // Symmetrical twin-pod catamaran hull with dual parallel cannons
      ctx.beginPath();
      ctx.roundRect(-24, -4, 48, 16, 6);
      drawInkPath(ctx, pal.bodyShade, pal.ink, 3.2);
      for (const s of [-1, 1]) {
        const px = s * 18;
        ctx.beginPath();
        ctx.roundRect(px - 4, -40, 8, 18, 3);
        drawInkPath(ctx, pal.accent, pal.ink, 2.5);
        ctx.beginPath();
        ctx.ellipse(px, 2, 14, 28, 0, 0, Math.PI * 2);
        drawInkPath(ctx, bodyGrad(26), pal.ink, 3.4);
        drawSpecularCrescent(ctx, px - 5, -10, 3, 8, -0.25, 0.6);
        drawGlowingCore(ctx, px, -8, 5.5, pal.eyeCore, pal.eyeGlow, pal.ink);
      }
      drawGlowingCore(ctx, 0, 4, 4.5, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Stroller': {
      // Rotund clockwork tortoise-bot with 4 stubby corner pods & riveted dome
      for (const [sx, sy] of [
        [-24, -18],
        [24, -18],
        [-24, 20],
        [24, 20],
      ]) {
        ctx.beginPath();
        ctx.arc(sx, sy, 9, 0, Math.PI * 2);
        drawInkPath(ctx, pal.bodyShade, pal.ink, 3.0);
      }
      ctx.beginPath();
      ctx.ellipse(0, 0, 30, 32, 0, 0, Math.PI * 2);
      drawInkPath(ctx, bodyGrad(32), pal.ink, 3.6);
      // Inner armored octagon plate
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        const rx = Math.cos(a) * 18;
        const ry = Math.sin(a) * 18;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      drawInkPath(ctx, pal.accent, pal.ink, 2.2);
      drawSpecularCrescent(ctx, -11, -14, 5, 7, -0.5, 0.6);
      drawGlowingCore(ctx, 0, -2, 7.5, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Piercer': {
      // Sharp lance-nosed needle wasp with swept translucent blade fins
      ctx.beginPath();
      ctx.moveTo(0, -45);
      ctx.lineTo(9, -12);
      ctx.lineTo(36, 8);
      ctx.lineTo(14, 18);
      ctx.lineTo(6, 36);
      ctx.lineTo(0, 28);
      ctx.lineTo(-6, 36);
      ctx.lineTo(-14, 18);
      ctx.lineTo(-36, 8);
      ctx.lineTo(-9, -12);
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(38), pal.ink, 3.4);
      // Glowing spearhead highlight
      ctx.beginPath();
      ctx.moveTo(0, -42);
      ctx.lineTo(5, -14);
      ctx.lineTo(0, -8);
      ctx.lineTo(-5, -14);
      ctx.closePath();
      drawInkPath(ctx, pal.highlight, pal.ink, 2.0);
      drawGlowingCore(ctx, 0, 4, 6.8, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Spitter': {
      // Bulbous spotted puffer-beetle with flared funnel snout
      ctx.beginPath();
      ctx.moveTo(-11, -24);
      ctx.lineTo(-16, -40);
      ctx.lineTo(16, -40);
      ctx.lineTo(11, -24);
      ctx.closePath();
      drawInkPath(ctx, pal.bodyShade, pal.ink, 3.2);
      ctx.beginPath();
      ctx.ellipse(0, 6, 32, 29, 0, 0, Math.PI * 2);
      drawInkPath(ctx, bodyGrad(32), pal.ink, 3.6);
      // Glowing cheek sacs
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(s * 20, 6, 8, 12, s * 0.25, 0, Math.PI * 2);
        drawInkPath(ctx, pal.accent, pal.ink, 2.2);
      }
      drawSpecularCrescent(ctx, -11, -8, 6, 8, -0.4, 0.58);
      drawGlowingCore(ctx, -9, -12, 4.8, pal.eyeCore, pal.eyeGlow, pal.ink);
      drawGlowingCore(ctx, 9, -12, 4.8, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Blober': {
      // Glossy organic gelatinous gouache slime with bubbly contour & wide eyes
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.bezierCurveTo(22, -34, 34, -14, 34, 6);
      ctx.bezierCurveTo(36, 26, 20, 34, 6, 31);
      ctx.bezierCurveTo(-4, 35, -22, 34, -32, 22);
      ctx.bezierCurveTo(-38, 8, -32, -26, 0, -34);
      ctx.closePath();
      const jellyGrad = ctx.createRadialGradient(-10, -14, 5, 0, 2, 38);
      jellyGrad.addColorStop(0, pal.highlight);
      jellyGrad.addColorStop(0.45, pal.bodyLight);
      jellyGrad.addColorStop(0.85, pal.bodyMid);
      jellyGrad.addColorStop(1, pal.bodyShade);
      drawInkPath(ctx, jellyGrad, pal.ink, 3.6);
      // Internal suspended bubbles
      for (const [bx, by, br] of [
        [15, 14, 6],
        [-17, 16, 4.5],
        [18, -8, 3.8],
      ]) {
        ctx.fillStyle = hexToRgbaCss(pal.highlight, 0.55);
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      drawSpecularCrescent(ctx, -13, -15, 6.5, 9.5, -0.55, 0.78);
      drawGlowingCore(ctx, -10, -4, 5.8, pal.eyeCore, pal.eyeGlow, pal.ink);
      drawGlowingCore(ctx, 10, -4, 5.8, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Busher': {
      // Scalloped storybook bush-disguise critter with peeking glowing eyes
      const lobes = 7;
      ctx.beginPath();
      for (let i = 0; i < lobes; i++) {
        const a0 = (i / lobes) * Math.PI * 2;
        const aMid = ((i + 0.5) / lobes) * Math.PI * 2;
        const a1 = ((i + 1) / lobes) * Math.PI * 2;
        const rIn = 26;
        const rOut = 38;
        if (i === 0) ctx.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
        ctx.quadraticCurveTo(
          Math.cos(aMid) * rOut,
          Math.sin(aMid) * rOut,
          Math.cos(a1) * rIn,
          Math.sin(a1) * rIn,
        );
      }
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(36), pal.ink, 3.6);
      // Shadowed eyehole slit in foliage
      ctx.beginPath();
      ctx.ellipse(0, -6, 20, 10, 0, 0, Math.PI * 2);
      drawInkPath(ctx, pal.ink, pal.ink, 2.0);
      drawGlowingCore(ctx, -8, -6, 4.5, pal.eyeCore, pal.eyeGlow, pal.ink);
      drawGlowingCore(ctx, 8, -6, 4.5, pal.eyeCore, pal.eyeGlow, pal.ink);
      drawSpecularCrescent(ctx, -14, -20, 6, 4, -0.4, 0.55);
      break;
    }

    case 'Squider': {
      // Curved-mantle floating squid construct with 4 inked wavy tentacles
      for (const tx of [-20, -7, 7, 20]) {
        ctx.beginPath();
        ctx.moveTo(tx * 0.75, 8);
        ctx.bezierCurveTo(tx * 1.2, 20, tx * 0.55, 28, tx * 1.15, 39);
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 8.5;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.strokeStyle = pal.bodyMid;
        ctx.lineWidth = 4.2;
        ctx.stroke();
      }
      // Mantle hood
      ctx.beginPath();
      ctx.moveTo(0, -40);
      ctx.bezierCurveTo(26, -26, 30, 6, 22, 16);
      ctx.quadraticCurveTo(0, 22, -22, 16);
      ctx.bezierCurveTo(-30, 6, -26, -26, 0, -40);
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(34), pal.ink, 3.6);
      drawSpecularCrescent(ctx, -10, -16, 4.5, 9, -0.35, 0.65);
      drawGlowingCore(ctx, 0, -4, 8.8, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Jarrer': {
      // Storybook painted amphora pottery turret with side handles & glowing lid eye
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(s * 26, -4, 11, -Math.PI * 0.5, Math.PI * 0.5, s < 0);
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 8.5;
        ctx.stroke();
        ctx.strokeStyle = pal.bodyMid;
        ctx.lineWidth = 4.2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(0, 4, 28, 32, 0, 0, Math.PI * 2);
      drawInkPath(ctx, bodyGrad(32), pal.ink, 3.6);
      // Decorative glazed ceramic band
      ctx.beginPath();
      ctx.ellipse(0, 8, 26, 8, 0, 0, Math.PI);
      ctx.strokeStyle = pal.highlight;
      ctx.lineWidth = 4;
      ctx.stroke();
      // Jar rim collar at top
      ctx.beginPath();
      ctx.ellipse(0, -24, 16, 8, 0, 0, Math.PI * 2);
      drawInkPath(ctx, pal.bodyShade, pal.ink, 3.0);
      drawSpecularCrescent(ctx, -12, -6, 4.5, 11, -0.2, 0.6);
      drawGlowingCore(ctx, 0, -24, 6.2, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Crosser': {
      // 4-point Maltese cross rotating turret star with 4 corner nozzles
      ctx.beginPath();
      const arm = 37;
      const wArm = 12;
      ctx.moveTo(-wArm, -arm);
      ctx.lineTo(wArm, -arm);
      ctx.lineTo(wArm, -wArm);
      ctx.lineTo(arm, -wArm);
      ctx.lineTo(arm, wArm);
      ctx.lineTo(wArm, wArm);
      ctx.lineTo(wArm, arm);
      ctx.lineTo(-wArm, arm);
      ctx.lineTo(-wArm, wArm);
      ctx.lineTo(-arm, wArm);
      ctx.lineTo(-arm, -wArm);
      ctx.lineTo(-wArm, -wArm);
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(36), pal.ink, 3.5);
      // Central turret ring
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      drawInkPath(ctx, pal.accent, pal.ink, 2.8);
      drawGlowingCore(ctx, 0, 0, 8.2, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Dodger': {
      // Agile crescent-wing swallow/moth silhouette with notched tail feathers
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.bezierCurveTo(18, -28, 42, -16, 40, 6);
      ctx.bezierCurveTo(36, 16, 20, 8, 12, 10);
      ctx.lineTo(16, 34);
      ctx.lineTo(0, 22);
      ctx.lineTo(-16, 34);
      ctx.lineTo(-12, 10);
      ctx.bezierCurveTo(-20, 8, -36, 16, -40, 6);
      ctx.bezierCurveTo(-42, -16, -18, -28, 0, -34);
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(36), pal.ink, 3.4);
      drawSpecularCrescent(ctx, -14, -14, 7, 4, -0.5, 0.62);
      drawGlowingCore(ctx, -8, -12, 4.4, pal.eyeCore, pal.eyeGlow, pal.ink);
      drawGlowingCore(ctx, 8, -12, 4.4, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Sneaker': {
      // Cloaked shadow-moth ninja bug with twin scarf tails & glowing visor slit
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 10, 10);
        ctx.quadraticCurveTo(s * 24, 24, s * 16, 40);
        ctx.quadraticCurveTo(s * 6, 30, s * 3, 18);
        ctx.closePath();
        drawInkPath(ctx, pal.bodyShade, pal.ink, 2.6);
      }
      ctx.beginPath();
      ctx.moveTo(0, -38);
      ctx.bezierCurveTo(28, -24, 34, 8, 22, 22);
      ctx.quadraticCurveTo(0, 14, -22, 22);
      ctx.bezierCurveTo(-34, 8, -28, -24, 0, -38);
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(34), pal.ink, 3.6);
      // Dark hood visor recess
      ctx.beginPath();
      ctx.moveTo(-16, -14);
      ctx.quadraticCurveTo(0, -24, 16, -14);
      ctx.quadraticCurveTo(0, -4, -16, -14);
      ctx.closePath();
      drawInkPath(ctx, pal.ink, pal.ink, 2.0);
      drawGlowingCore(ctx, -6, -14, 3.6, pal.eyeCore, pal.eyeGlow, pal.ink);
      drawGlowingCore(ctx, 6, -14, 3.6, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Slider': {
      // Chamfered diamond hover-sled with bumper rails & directional chevron
      ctx.beginPath();
      ctx.moveTo(0, -40);
      ctx.lineTo(34, 0);
      ctx.lineTo(0, 38);
      ctx.lineTo(-34, 0);
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(36), pal.ink, 3.6);
      // Inner chevron armor trim
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(18, 0);
      ctx.lineTo(0, 10);
      ctx.lineTo(-18, 0);
      ctx.closePath();
      drawInkPath(ctx, pal.accent, pal.ink, 2.4);
      drawSpecularCrescent(ctx, -9, -12, 4, 8, 0.55, 0.65);
      drawGlowingCore(ctx, 0, -2, 7.2, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Frogger': {
      // Plump storybook frog-construct with perched big eyes & folded hind legs
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(s * 26, 16, 12, 16, s * -0.4, 0, Math.PI * 2);
        drawInkPath(ctx, pal.bodyShade, pal.ink, 3.2);
      }
      ctx.beginPath();
      ctx.ellipse(0, 4, 28, 25, 0, 0, Math.PI * 2);
      drawInkPath(ctx, bodyGrad(30), pal.ink, 3.6);
      // Wide frog smile ridge
      ctx.beginPath();
      ctx.arc(0, -8, 18, Math.PI * 1.15, Math.PI * 1.85);
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      // Perched eye domes
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(s * 14, -20, 10.5, 0, Math.PI * 2);
        drawInkPath(ctx, pal.bodyLight, pal.ink, 3.0);
        drawGlowingCore(ctx, s * 14, -21, 5.2, pal.eyeCore, pal.eyeGlow, pal.ink);
      }
      drawSpecularCrescent(ctx, -8, 2, 6, 8, -0.35, 0.55);
      break;
    }

    case 'Bouncer': {
      // Chunky octagonal rubberized bumper orb with brass studs
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const x = Math.cos(a) * 34;
        const y = Math.sin(a) * 34;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(34), pal.ink, 3.8);
      // Inner bumper ring
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      drawInkPath(ctx, pal.accent, pal.ink, 2.6);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 26, Math.sin(a) * 26, 3.8, 0, Math.PI * 2);
        drawInkPath(ctx, pal.highlight, pal.ink, 1.8);
      }
      drawSpecularCrescent(ctx, -10, -11, 5, 7, -0.5, 0.65);
      drawGlowingCore(ctx, 0, 0, 8.5, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Fisher': {
      // Lantern-jawed angler-bug with curved dorsal lure & glowing bulb
      ctx.beginPath();
      ctx.ellipse(0, 8, 28, 26, 0, 0, Math.PI * 2);
      drawInkPath(ctx, bodyGrad(30), pal.ink, 3.6);
      // Side pectoral fins
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 24, 4);
        ctx.quadraticCurveTo(s * 42, -2, s * 36, 20);
        ctx.quadraticCurveTo(s * 28, 22, s * 22, 16);
        ctx.closePath();
        drawInkPath(ctx, pal.accent, pal.ink, 2.8);
      }
      // Curved glowing angler lure stem reaching forward
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.bezierCurveTo(-12, -24, 14, -34, 0, -39);
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.strokeStyle = pal.highlight;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      drawGlowingCore(ctx, 0, -39, 6.2, pal.eyeGlow, '#ffffff', pal.ink);
      drawGlowingCore(ctx, -10, -6, 4.4, pal.eyeCore, pal.eyeGlow, pal.ink);
      drawGlowingCore(ctx, 10, -6, 4.4, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Junker': {
      // Asymmetrical bolted scrap-iron mech-crab with claw & exhaust pipe
      // Exhaust stack right
      ctx.beginPath();
      ctx.roundRect(18, 12, 14, 22, 4);
      drawInkPath(ctx, pal.bodyShade, pal.ink, 2.8);
      // Scrap pincer claw left
      ctx.beginPath();
      ctx.moveTo(-20, -12);
      ctx.lineTo(-36, -34);
      ctx.lineTo(-22, -38);
      ctx.lineTo(-14, -22);
      ctx.closePath();
      drawInkPath(ctx, pal.highlight, pal.ink, 3.0);
      // Bolted angular hull
      ctx.beginPath();
      ctx.moveTo(-18, -26);
      ctx.lineTo(16, -30);
      ctx.lineTo(32, -8);
      ctx.lineTo(26, 24);
      ctx.lineTo(-24, 26);
      ctx.lineTo(-32, 0);
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(32), pal.ink, 3.6);
      // Patched armor seam & rivets
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-28, 2);
      ctx.lineTo(28, -4);
      ctx.stroke();
      for (const [rx, ry] of [
        [-18, -16],
        [14, -18],
        [16, 14],
        [-14, 16],
      ]) {
        ctx.fillStyle = pal.highlight;
        ctx.beginPath();
        ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      drawGlowingCore(ctx, 2, -10, 7.6, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Timber': {
      // Carved bark-golem beetle with tree-ring crown & leafy sprout
      ctx.beginPath();
      ctx.ellipse(0, 4, 28, 30, 0, 0, Math.PI * 2);
      drawInkPath(ctx, bodyGrad(32), pal.ink, 3.8);
      // Organic wood grain rings
      ctx.strokeStyle = hexToRgbaCss(pal.ink, 0.55);
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(0, 6, 19, 21, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Sprouting leaf tuft on crown
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, -24);
        ctx.quadraticCurveTo(s * 18, -44, s * 22, -26);
        ctx.quadraticCurveTo(s * 10, -20, 0, -24);
        ctx.closePath();
        drawInkPath(ctx, '#73c959', pal.ink, 2.6);
      }
      drawSpecularCrescent(ctx, -11, -8, 4.5, 9, -0.3, 0.45);
      drawGlowingCore(ctx, 0, -6, 7.5, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }

    case 'Dungeon5BulletBlocker': {
      // Monolithic obsidian-iron hexagonal sentinel shield-statue
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(a) * 38;
        const y = Math.sin(a) * 38;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      drawInkPath(ctx, bodyGrad(38), pal.ink, 4.0);
      // Inner armored bevel plate
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(a) * 24;
        const y = Math.sin(a) * 24;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      drawInkPath(ctx, pal.bodyShade, pal.ink, 2.8);
      // Etched crimson barrier rune
      ctx.strokeStyle = pal.eyeCore;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-12, -10);
      ctx.lineTo(12, 10);
      ctx.moveTo(12, -10);
      ctx.lineTo(-12, 10);
      ctx.stroke();
      drawGlowingCore(ctx, 0, 0, 7.5, pal.eyeCore, pal.eyeGlow, pal.ink);
      break;
    }
  }

  ctx.restore();
}

// ============================================================================
// 6. Flagship Bosses, Minibosses, Parts & Dead Boss Shrine
// ============================================================================

function drawBossSprite(ctx: CanvasRenderingContext2D, w: number, h: number, key: string): void {
  const cx = w * 0.5;
  const cy = h * 0.5;
  ctx.save();
  ctx.translate(cx, cy);

  if (key === 'boss_part_turret') {
    ctx.beginPath();
    ctx.arc(0, 4, 28, 0, Math.PI * 2);
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 28, '#f0d4a8', '#c76846', '#6e2824'), INK_OUTLINE, 3.6);
    ctx.beginPath();
    ctx.roundRect(-8, -36, 16, 26, 5);
    drawInkPath(ctx, '#874838', INK_OUTLINE, 3.2);
    drawGlowingCore(ctx, 0, 4, 9.5, '#ff4d4d', '#ffd666', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_part_wing') {
    ctx.beginPath();
    ctx.moveTo(-28, -30);
    ctx.bezierCurveTo(10, -28, 34, -4, 30, 30);
    ctx.quadraticCurveTo(4, 24, -28, 12);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 32, '#f5dec0', '#d48650', '#7a3c28'), INK_OUTLINE, 3.6);
    drawSpecularCrescent(ctx, -6, -12, 10, 4, -0.3, 0.6);
    ctx.restore();
    return;
  }

  if (key === 'boss_dead_shrine') {
    // Dungeon4 weathered mossy fallen guardian monument with dormant cracked core
    ctx.beginPath();
    ctx.ellipse(0, 12, 66, 48, 0, 0, Math.PI * 2);
    drawInkPath(ctx, sunlitGradient(ctx, 0, 10, 60, '#a3ab9e', '#6f7a73', '#3e4747'), INK_OUTLINE, 4.2);
    // Cracked monument shoulders & crown
    ctx.beginPath();
    ctx.moveTo(-48, 22);
    ctx.lineTo(-40, -36);
    ctx.lineTo(-14, -58);
    ctx.lineTo(14, -58);
    ctx.lineTo(40, -36);
    ctx.lineTo(48, 22);
    ctx.quadraticCurveTo(0, 40, -48, 22);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, -10, 56, '#b8bfb4', '#7e8882', '#495252'), INK_OUTLINE, 4.2);
    // Moss patches
    for (const [mx, my, rx, ry] of [
      [-26, -24, 16, 10],
      [22, 8, 18, 11],
      [-10, 22, 15, 8],
    ]) {
      ctx.beginPath();
      ctx.ellipse(mx, my, rx, ry, 0.25, 0, Math.PI * 2);
      drawInkPath(ctx, '#689958', INK_OUTLINE, 2.4);
    }
    // Deep diagonal fracture across dormant eye socket
    ctx.beginPath();
    ctx.arc(0, -12, 17, 0, Math.PI * 2);
    drawInkPath(ctx, '#2a3036', INK_OUTLINE, 3.4);
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-26, -42);
    ctx.lineTo(-4, -14);
    ctx.lineTo(14, 18);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Flagship & named boss art palettes
  if (key === 'boss_Boss1') {
    // Dungeon 1 Crystal Guardian: winged cream-gold & emerald crystal colossus
    for (const s of [-1, 1]) {
      // Sweeping armored outer wings
      ctx.beginPath();
      ctx.moveTo(s * 22, -32);
      ctx.bezierCurveTo(s * 68, -44, s * 80, 4, s * 64, 44);
      ctx.bezierCurveTo(s * 46, 48, s * 30, 32, s * 20, 20);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 40, 0, 52, '#fff0cc', '#e8a258', '#9c4e2a'), INK_OUTLINE, 4.0);
      // Wing shoulder emerald crystal
      drawFacetedCrystalCluster(ctx, s * 46, -6, 0.55, '#99ffe6', '#21b89a', '#0c5c52', '#5cffdc', [
        { dx: 0, dy: 0, rot: s * 0.35, w: 30, h: 48 },
      ]);
      // Curved mandibles
      ctx.beginPath();
      ctx.moveTo(s * 16, -40);
      ctx.quadraticCurveTo(s * 36, -68, s * 10, -74);
      ctx.quadraticCurveTo(s * 20, -56, s * 8, -42);
      ctx.closePath();
      drawInkPath(ctx, '#f7e4bc', INK_OUTLINE, 3.4);
    }
    // Central armored carapace
    ctx.beginPath();
    ctx.moveTo(0, -54);
    ctx.bezierCurveTo(42, -36, 46, 22, 28, 52);
    ctx.quadraticCurveTo(0, 66, -28, 52);
    ctx.bezierCurveTo(-46, 22, -42, -36, 0, -54);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 56, '#fff4d9', '#f0b86e', '#a85932'), INK_OUTLINE, 4.2);
    drawSpecularCrescent(ctx, -16, -22, 8, 18, -0.35, 0.65);
    drawGlowingCore(ctx, 0, -6, 17, '#14b89a', '#8fffe8', INK_OUTLINE);
    drawGlowingCore(ctx, -20, -28, 5.5, '#ff5938', '#ffd266', INK_OUTLINE);
    drawGlowingCore(ctx, 20, -28, 5.5, '#ff5938', '#ffd266', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (
    key === 'boss_MinibossScarabA' ||
    key === 'boss_MinibossScarabB' ||
    key === 'boss_MinibossScarabC'
  ) {
    // Radiant Temple Scarab Guardians (Gold/Emerald, Gold/Sapphire, Gold/Amethyst)
    const gemColors =
      key === 'boss_MinibossScarabA'
        ? { core: '#16b592', glow: '#85ffdf', trim: '#f2b84b' }
        : key === 'boss_MinibossScarabB'
          ? { core: '#2680eb', glow: '#8cd4ff', trim: '#e6b85c' }
          : { core: '#9947eb', glow: '#e0a6ff', trim: '#f0b254' };
    // Horned royal pincers
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 14, -44);
      ctx.bezierCurveTo(s * 42, -58, s * 36, -78, s * 10, -74);
      ctx.quadraticCurveTo(s * 22, -62, s * 8, -48);
      ctx.closePath();
      drawInkPath(ctx, '#fff0c2', INK_OUTLINE, 3.6);
      // Radiant sun-wing elytra
      ctx.beginPath();
      ctx.moveTo(s * 6, -34);
      ctx.bezierCurveTo(s * 62, -26, s * 74, 24, s * 46, 56);
      ctx.quadraticCurveTo(s * 20, 62, s * 6, 44);
      ctx.closePath();
      drawInkPath(
        ctx,
        sunlitGradient(ctx, s * 32, 10, 50, '#fff4cc', gemColors.trim, '#995c1e'),
        INK_OUTLINE,
        4.0,
      );
      // Decorative wing gold rib
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(s * 14, -12);
      ctx.quadraticCurveTo(s * 42, 0, s * 48, 30);
      ctx.stroke();
    }
    // Thoracic collar
    ctx.beginPath();
    ctx.ellipse(0, -30, 32, 20, 0, 0, Math.PI * 2);
    drawInkPath(ctx, sunlitGradient(ctx, 0, -30, 28, '#fff7dc', '#f0ba59', '#9e5d1f'), INK_OUTLINE, 3.8);
    drawGlowingCore(ctx, 0, 8, 16, gemColors.core, gemColors.glow, INK_OUTLINE);
    drawGlowingCore(ctx, -14, -36, 5.2, gemColors.core, gemColors.glow, INK_OUTLINE);
    drawGlowingCore(ctx, 14, -36, 5.2, gemColors.core, gemColors.glow, INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_MinibossSnaker') {
    // Segmented serpentine charger head + coiled dorsal plates
    for (let i = 3; i >= 1; i--) {
      const sy = i * 17;
      const sx = Math.sin(i * 1.1) * 14;
      const r = 34 - i * 4;
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * 1.15, r * 0.78, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, sx, sy, r, '#f5d8a8', '#de7b4b', '#873322'), INK_OUTLINE, 3.6);
    }
    // Horned serpent head
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 22, -26);
      ctx.quadraticCurveTo(s * 48, -56, s * 32, -72);
      ctx.quadraticCurveTo(s * 28, -46, s * 12, -38);
      ctx.closePath();
      drawInkPath(ctx, '#fff1cf', INK_OUTLINE, 3.4);
    }
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.bezierCurveTo(38, -50, 44, -8, 28, 12);
    ctx.quadraticCurveTo(0, 22, -28, 12);
    ctx.bezierCurveTo(-44, -8, -38, -50, 0, -64);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, -24, 44, '#ffecd0', '#e88b54', '#943a24'), INK_OUTLINE, 4.2);
    drawSpecularCrescent(ctx, -14, -38, 6, 12, -0.3, 0.65);
    drawGlowingCore(ctx, -14, -30, 7.2, '#ff4530', '#ffd452', INK_OUTLINE);
    drawGlowingCore(ctx, 14, -30, 7.2, '#ff4530', '#ffd452', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_MinibossBusher') {
    // Giant Forest Ambush Sovereign — layered scalloped leafy crown + glowing eyes
    const outerLobes = 11;
    ctx.beginPath();
    for (let i = 0; i < outerLobes; i++) {
      const a0 = (i / outerLobes) * Math.PI * 2;
      const aMid = ((i + 0.5) / outerLobes) * Math.PI * 2;
      const a1 = ((i + 1) / outerLobes) * Math.PI * 2;
      if (i === 0) ctx.moveTo(Math.cos(a0) * 56, Math.sin(a0) * 56);
      ctx.quadraticCurveTo(
        Math.cos(aMid) * 76,
        Math.sin(aMid) * 76,
        Math.cos(a1) * 56,
        Math.sin(a1) * 56,
      );
    }
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 72, '#9ce066', '#4c9c43', '#23572a'), INK_OUTLINE, 4.4);
    // Inner blossom crown
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 44, Math.sin(a) * 44, 7.5, 0, Math.PI * 2);
      drawInkPath(ctx, '#ff9c66', INK_OUTLINE, 2.4);
    }
    // Deep forest-shadow face cavern
    ctx.beginPath();
    ctx.ellipse(0, -10, 34, 18, 0, 0, Math.PI * 2);
    drawInkPath(ctx, INK_OUTLINE, INK_OUTLINE, 2.4);
    drawGlowingCore(ctx, -14, -10, 7.8, '#ff7326', '#ffe966', INK_OUTLINE);
    drawGlowingCore(ctx, 14, -10, 7.8, '#ff7326', '#ffe966', INK_OUTLINE);
    drawSpecularCrescent(ctx, -26, -38, 12, 7, -0.45, 0.55);
    ctx.restore();
    return;
  }

  // Remaining named bosses with tailored silhouettes & palettes
  const bossThemes: Record<
    string,
    { light: string; mid: string; shade: string; eye: string; glow: string; style: 'wing' | 'fortress' | 'emperor' | 'seraph' | 'shell' | 'slime' | 'wraith' }
  > = {
    boss_Boss2: { light: '#ffdbb8', mid: '#df5c46', shade: '#7a1f28', eye: '#ffe259', glow: '#ff9033', style: 'wing' },
    boss_Boss3: { light: '#f5d99d', mid: '#c77f42', shade: '#6b361e', eye: '#ff4f33', glow: '#ffc247', style: 'fortress' },
    boss_Boss4: { light: '#d6c2ff', mid: '#6e4ba3', shade: '#2c184d', eye: '#ff3b7c', glow: '#ffa6d4', style: 'emperor' },
    boss_Boss4_form2: { light: '#ffb3f0', mid: '#8f27a8', shade: '#29093b', eye: '#ff1f5e', glow: '#7ef5ff', style: 'emperor' },
    boss_BossTrueLast: { light: '#f2fbff', mid: '#78c5e8', shade: '#31588f', eye: '#ffe878', glow: '#ffffff', style: 'seraph' },
    boss_MinibossSheller: { light: '#f2d9b8', mid: '#c96f53', shade: '#6e2c26', eye: '#59f2d8', glow: '#c2fff5', style: 'shell' },
    boss_MinibossBlober: { light: '#d4f5ff', mid: '#6f7ee0', shade: '#333275', eye: '#ff5ce1', glow: '#99f5ff', style: 'slime' },
    boss_MinibossDarkerA: { light: '#c4b3eb', mid: '#563e85', shade: '#201338', eye: '#ff3d6e', glow: '#ffb0c7', style: 'wraith' },
    boss_MinibossDarkerB: { light: '#b8d0f2', mid: '#444b8f', shade: '#181a3d', eye: '#c45cff', glow: '#9ef2ff', style: 'wraith' },
  };
  const t = bossThemes[key] ?? bossThemes.boss_Boss2;

  if (t.style === 'wing') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 14, -44);
      ctx.lineTo(s * 76, -12);
      ctx.lineTo(s * 68, 38);
      ctx.lineTo(s * 18, 22);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 40, 0, 56, t.light, t.mid, t.shade), INK_OUTLINE, 4.0);
      drawGlowingCore(ctx, s * 44, 6, 8.5, t.eye, t.glow, INK_OUTLINE);
    }
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.bezierCurveTo(32, -32, 34, 24, 18, 56);
    ctx.lineTo(0, 44);
    ctx.lineTo(-18, 56);
    ctx.bezierCurveTo(-34, 24, -32, -32, 0, -64);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 56, t.light, t.mid, t.shade), INK_OUTLINE, 4.2);
    drawGlowingCore(ctx, 0, -10, 15, t.eye, t.glow, INK_OUTLINE);
  } else if (t.style === 'fortress') {
    for (const [bx, by] of [
      [-48, -36],
      [48, -36],
      [-48, 36],
      [48, 36],
    ]) {
      ctx.beginPath();
      ctx.roundRect(bx - 12, by - 16, 24, 32, 6);
      drawInkPath(ctx, t.shade, INK_OUTLINE, 3.6);
    }
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const x = Math.cos(a) * 64;
      const y = Math.sin(a) * 64;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 64, t.light, t.mid, t.shade), INK_OUTLINE, 4.4);
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    drawInkPath(ctx, t.shade, INK_OUTLINE, 3.2);
    drawGlowingCore(ctx, 0, 0, 17, t.eye, t.glow, INK_OUTLINE);
  } else if (t.style === 'emperor') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 24, -54);
      ctx.bezierCurveTo(s * 78, -46, s * 80, 26, s * 54, 58);
      ctx.lineTo(s * 22, 34);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 46, 0, 56, t.light, t.mid, t.shade), INK_OUTLINE, 4.2);
    }
    // Crown horns
    ctx.beginPath();
    ctx.moveTo(-34, -44);
    ctx.lineTo(-42, -74);
    ctx.lineTo(-14, -56);
    ctx.lineTo(0, -78);
    ctx.lineTo(14, -56);
    ctx.lineTo(42, -74);
    ctx.lineTo(34, -44);
    ctx.bezierCurveTo(46, 0, 42, 46, 0, 66);
    ctx.bezierCurveTo(-42, 46, -46, 0, -34, -44);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 64, t.light, t.mid, t.shade), INK_OUTLINE, 4.4);
    drawGlowingCore(ctx, 0, -4, 18, t.eye, t.glow, INK_OUTLINE);
    drawGlowingCore(ctx, -20, -28, 6.2, t.eye, t.glow, INK_OUTLINE);
    drawGlowingCore(ctx, 20, -28, 6.2, t.eye, t.glow, INK_OUTLINE);
  } else if (t.style === 'seraph') {
    // Celestial halo ring + 6 crystalline wing blades
    ctx.strokeStyle = hexToRgbaCss('#ffe878', 0.88);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 66, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(14, -54);
      ctx.lineTo(0, -76);
      ctx.lineTo(-14, -54);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, 0, -52, 26, t.light, t.mid, t.shade), INK_OUTLINE, 3.4);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 36, '#ffffff', t.light, t.mid), INK_OUTLINE, 4.2);
    drawGlowingCore(ctx, 0, 0, 17, t.eye, t.glow, INK_OUTLINE);
  } else if (t.style === 'shell') {
    // Armored hermit crab sheller with claws & spiral shell
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * 42, -46, 16, 22, s * -0.4, 0, Math.PI * 2);
      drawInkPath(ctx, t.light, INK_OUTLINE, 3.8);
    }
    ctx.beginPath();
    ctx.ellipse(0, 8, 62, 54, 0, 0, Math.PI * 2);
    drawInkPath(ctx, sunlitGradient(ctx, 0, 8, 60, t.light, t.mid, t.shade), INK_OUTLINE, 4.4);
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 10, 38, 0.2, Math.PI * 1.6);
    ctx.arc(0, 10, 20, 0.6, Math.PI * 1.8);
    ctx.stroke();
    drawGlowingCore(ctx, -16, -34, 7.2, t.eye, t.glow, INK_OUTLINE);
    drawGlowingCore(ctx, 16, -34, 7.2, t.eye, t.glow, INK_OUTLINE);
  } else if (t.style === 'slime') {
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.bezierCurveTo(56, -60, 74, -10, 68, 34);
    ctx.bezierCurveTo(60, 66, 24, 70, 0, 62);
    ctx.bezierCurveTo(-24, 70, -60, 66, -68, 34);
    ctx.bezierCurveTo(-74, -10, -56, -60, 0, -64);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 68, t.light, t.mid, t.shade), INK_OUTLINE, 4.4);
    drawSpecularCrescent(ctx, -26, -28, 12, 20, -0.5, 0.78);
    drawGlowingCore(ctx, -22, -8, 10, t.eye, t.glow, INK_OUTLINE);
    drawGlowingCore(ctx, 22, -8, 10, t.eye, t.glow, INK_OUTLINE);
    drawGlowingCore(ctx, 0, 22, 11, t.eye, t.glow, INK_OUTLINE);
  } else {
    // Abyssal wraith sentinel
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 16, -42);
      ctx.bezierCurveTo(s * 74, -56, s * 78, 16, s * 44, 62);
      ctx.quadraticCurveTo(s * 30, 16, s * 14, 18);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 40, 0, 56, t.light, t.mid, t.shade), INK_OUTLINE, 4.0);
    }
    ctx.beginPath();
    ctx.moveTo(0, -66);
    ctx.lineTo(32, -16);
    ctx.lineTo(22, 54);
    ctx.lineTo(0, 68);
    ctx.lineTo(-22, 54);
    ctx.lineTo(-32, -16);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 58, t.light, t.mid, t.shade), INK_OUTLINE, 4.2);
    drawGlowingCore(ctx, 0, -14, 15, t.eye, t.glow, INK_OUTLINE);
  }

  ctx.restore();
}

// ============================================================================
// 7. 3-Layer Glowing Bullets (Luminous Outer Halo -> Vibrant Mid -> Hot Core)
// ============================================================================

function drawGlowingBullet(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  key: BulletSpriteKey,
  colorBlindMode: ColorBlindMode,
): void {
  const pal = getBulletPalette(key, colorBlindMode);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const rMax = Math.min(w, h) * 0.46;

  ctx.save();
  ctx.translate(cx, cy);

  // Layer 1: Wide luminous outer bloom halo
  const halo = ctx.createRadialGradient(0, 0, rMax * 0.14, 0, 0, rMax);
  halo.addColorStop(0, hexToRgbaCss(pal.outerHalo, 0.92));
  halo.addColorStop(0.45, hexToRgbaCss(pal.outerHalo, 0.45));
  halo.addColorStop(0.78, hexToRgbaCss(pal.outerHalo, 0.14));
  halo.addColorStop(1, hexToRgbaCss(pal.outerHalo, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, rMax, 0, Math.PI * 2);
  ctx.fill();

  if (pal.shape === 'teardrop') {
    // Sleek directional comet-drop (nose UP)
    const rx = rMax * 0.42;
    const ry = rMax * 0.62;
    ctx.beginPath();
    ctx.moveTo(0, -ry);
    ctx.bezierCurveTo(rx * 1.15, -ry * 0.45, rx * 1.05, ry * 0.42, 0, ry * 0.92);
    ctx.bezierCurveTo(-rx * 1.05, ry * 0.42, -rx * 1.15, -ry * 0.45, 0, -ry);
    ctx.closePath();
    const midGrad = ctx.createRadialGradient(0, -ry * 0.15, 2, 0, 0, ry);
    midGrad.addColorStop(0, pal.hotCore);
    midGrad.addColorStop(0.55, pal.midRing);
    midGrad.addColorStop(1, pal.outerHalo);
    ctx.fillStyle = midGrad;
    ctx.fill();
    ctx.strokeStyle = hexToRgbaCss(pal.inkRim, 0.55);
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Layer 3: Crisp hot white core
    ctx.fillStyle = pal.hotCore;
    ctx.beginPath();
    ctx.ellipse(0, -ry * 0.14, rx * 0.54, ry * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (pal.shape === 'solar') {
    // Primordial radiant 8-ray golden core
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rad = i % 2 === 0 ? rMax * 0.72 : rMax * 0.52;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fillStyle = pal.midRing;
    ctx.fill();
    ctx.strokeStyle = hexToRgbaCss(pal.inkRim, 0.65);
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.fillStyle = pal.hotCore;
    ctx.beginPath();
    ctx.arc(0, 0, rMax * 0.36, 0, Math.PI * 2);
    ctx.fill();
  } else if (pal.shape === 'void_skull') {
    // BulletDeath: ominous crimson-rimmed obsidian void orb (unmistakably lethal!)
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rad = i % 2 === 0 ? rMax * 0.74 : rMax * 0.58;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fillStyle = pal.outerHalo;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, rMax * 0.55, 0, Math.PI * 2);
    drawInkPath(ctx, pal.midRing, pal.inkRim, 3.4);

    // Pulsing crimson inner core & bright center
    ctx.beginPath();
    ctx.arc(0, 0, rMax * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = pal.hotCore;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, rMax * 0.14, 0, Math.PI * 2);
    ctx.fillStyle = '#fff5f8';
    ctx.fill();
  } else {
    // Classic 3-layer luminous orb / petal
    const midR = rMax * 0.56;
    const midGrad = ctx.createRadialGradient(-midR * 0.15, -midR * 0.15, 2, 0, 0, midR);
    midGrad.addColorStop(0, pal.hotCore);
    midGrad.addColorStop(0.55, pal.midRing);
    midGrad.addColorStop(1, pal.outerHalo);

    ctx.beginPath();
    ctx.arc(0, 0, midR, 0, Math.PI * 2);
    ctx.fillStyle = midGrad;
    ctx.fill();
    ctx.strokeStyle = hexToRgbaCss(pal.inkRim, 0.72);
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Layer 3: Pure luminous crisp center hotspot
    ctx.fillStyle = pal.hotCore;
    ctx.beginPath();
    ctx.arc(0, 0, midR * 0.56, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// ============================================================================
// 8. Diorama Environment Props, Foliage, Crystals, Ruins & Town Structures
// ============================================================================

function drawPropSprite(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  key: string,
  colorBlindMode: ColorBlindMode,
): void {
  const cx = w * 0.5;
  const cy = h * 0.5;

  switch (key) {
    case 'prop_bush_0':
    case 'prop_bush_1':
    case 'prop_bush_2': {
      const variant = key === 'prop_bush_0' ? 0 : key === 'prop_bush_1' ? 1 : 2;
      const puffs =
        variant === 0
          ? [
              [-20, 8, 22],
              [20, 8, 22],
              [-14, -14, 21],
              [16, -12, 20],
              [0, 2, 26],
            ]
          : variant === 1
            ? [
                [-24, 6, 20],
                [24, 6, 20],
                [0, -18, 23],
                [-12, -4, 22],
                [14, -4, 22],
                [0, 14, 22],
              ]
            : [
                [-18, 12, 20],
                [18, 12, 20],
                [0, -16, 24],
                [-20, -6, 18],
                [20, -6, 18],
              ];
      const baseColors =
        variant === 2
          ? { hi: '#b8e86b', mid: '#63b34b', lo: '#2f6e33', accent: '#ff8a6b' }
          : { hi: '#a3e36b', mid: '#50a646', lo: '#286330', accent: '#ffe169' };

      // Unified dark espresso ink back-silhouette
      ctx.fillStyle = INK_OUTLINE;
      for (const [dx, dy, r] of puffs) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, r + 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      // Deep shade base puffs
      for (const [dx, dy, r] of puffs) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
        ctx.fillStyle = sunlitGradient(ctx, cx + dx, cy + dy, r, baseColors.hi, baseColors.mid, baseColors.lo);
        ctx.fill();
      }
      // Painterly upper sunlit leaf clusters
      for (const [dx, dy, r] of [
        [-10, -14, 15],
        [8, -12, 13],
        [-2, -2, 16],
      ]) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
        ctx.fillStyle = hexToRgbaCss(baseColors.hi, 0.55);
        ctx.fill();
      }
      // Storybook little berries / blossoms
      for (const [bx, by] of [
        [-14, 4],
        [12, -8],
        [6, 12],
      ]) {
        ctx.beginPath();
        ctx.arc(cx + bx, cy + by, 4.2, 0, Math.PI * 2);
        drawInkPath(ctx, baseColors.accent, INK_OUTLINE, 1.8);
      }
      break;
    }

    case 'prop_crystal_blue':
      drawFacetedCrystalCluster(ctx, cx, cy + 4, 1.0, '#d4ffff', '#2cc4e8', '#14588a', '#78f5ff', [
        { dx: -18, dy: 8, rot: -0.34, w: 24, h: 52 },
        { dx: 19, dy: 10, rot: 0.36, w: 22, h: 48 },
        { dx: 0, dy: -6, rot: 0.04, w: 34, h: 74 },
      ]);
      break;

    case 'prop_crystal_red':
      drawFacetedCrystalCluster(ctx, cx, cy + 4, 1.0, '#ffd4db', '#eb445a', '#7d122c', '#ff738f', [
        { dx: -19, dy: 10, rot: -0.38, w: 22, h: 48 },
        { dx: 18, dy: 8, rot: 0.34, w: 24, h: 54 },
        { dx: 0, dy: -6, rot: -0.05, w: 34, h: 74 },
      ]);
      break;

    case 'prop_crystal_gold':
      drawFacetedCrystalCluster(ctx, cx, cy + 4, 1.0, '#fff7cc', '#f5b83d', '#9c5616', '#ffe878', [
        { dx: -18, dy: 10, rot: -0.32, w: 24, h: 50 },
        { dx: 18, dy: 10, rot: 0.32, w: 24, h: 50 },
        { dx: 0, dy: -6, rot: 0, w: 34, h: 76 },
      ]);
      break;

    case 'prop_crystal_dark':
      drawFacetedCrystalCluster(ctx, cx, cy + 4, 1.0, '#e3bdff', '#7b3dc7', '#2b1054', '#c070ff', [
        { dx: -18, dy: 9, rot: -0.35, w: 23, h: 52 },
        { dx: 18, dy: 9, rot: 0.35, w: 23, h: 52 },
        { dx: 0, dy: -6, rot: 0.03, w: 34, h: 74 },
      ]);
      break;

    case 'prop_ruin_pillar': {
      // Carved ancient sandstone column with beveled top cap & moss tufts
      ctx.beginPath();
      ctx.roundRect(cx - 26, cy + 32, 52, 22, 6);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 42, 28, '#e3d0b1', '#b89f7d', '#735e4a'), INK_OUTLINE, 3.6);
      ctx.beginPath();
      ctx.roundRect(cx - 20, cy - 36, 40, 74, 5);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 38, '#f0e1c4', '#c9b28f', '#826b54'), INK_OUTLINE, 3.8);
      // Fluted vertical grooves
      ctx.strokeStyle = hexToRgbaCss(INK_OUTLINE, 0.45);
      ctx.lineWidth = 2.2;
      for (const gx of [-9, 0, 9]) {
        ctx.beginPath();
        ctx.moveTo(cx + gx, cy - 28);
        ctx.lineTo(cx + gx, cy + 30);
        ctx.stroke();
      }
      // Capital top cap
      ctx.beginPath();
      ctx.roundRect(cx - 28, cy - 54, 56, 22, 6);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy - 42, 30, '#faf0d7', '#d6c19e', '#8c745b'), INK_OUTLINE, 3.8);
      // Moss accent
      ctx.beginPath();
      ctx.ellipse(cx - 14, cy - 44, 11, 6, -0.2, 0, Math.PI * 2);
      drawInkPath(ctx, '#6db553', INK_OUTLINE, 2.2);
      break;
    }

    case 'prop_ruin_arch': {
      // Ancient diorama stone archway with keystone & creeping vines
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(cx + s * 44 - 18, cy - 16, 36, 74, 5);
        drawInkPath(ctx, sunlitGradient(ctx, cx + s * 44, cy + 20, 42, '#ebdcb9', '#bfa682', '#7a634d'), INK_OUTLINE, 3.8);
      }
      // Curved arch lintel
      ctx.beginPath();
      ctx.arc(cx, cy - 4, 62, Math.PI, 0);
      ctx.lineTo(cx + 32, cy - 4);
      ctx.arc(cx, cy - 4, 32, 0, Math.PI, true);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy - 34, 60, '#f7ebd0', '#d1ba94', '#856c54'), INK_OUTLINE, 4.0);
      // Keystone
      ctx.beginPath();
      ctx.moveTo(cx - 13, cy - 66);
      ctx.lineTo(cx + 13, cy - 66);
      ctx.lineTo(cx + 9, cy - 34);
      ctx.lineTo(cx - 9, cy - 34);
      ctx.closePath();
      drawInkPath(ctx, '#e8d5b0', INK_OUTLINE, 3.0);
      // Creeping foliage leaves
      for (const [lx, ly, r] of [
        [-42, -32, 11],
        [-30, -44, 9],
        [44, -22, 10],
      ]) {
        ctx.beginPath();
        ctx.arc(cx + lx, cy + ly, r, 0, Math.PI * 2);
        drawInkPath(ctx, '#68b551', INK_OUTLINE, 2.4);
      }
      break;
    }

    case 'prop_cracked_wall': {
      // Chunky destructible stone masonry block with luminous amber fracture seams
      ctx.beginPath();
      ctx.roundRect(cx - 50, cy - 48, 100, 96, 14);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 52, '#d4c2a5', '#9e886e', '#5c4b3f'), INK_OUTLINE, 4.2);
      // Sub-blocks
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(cx - 48, cy - 4);
      ctx.lineTo(cx + 48, cy - 4);
      ctx.moveTo(cx - 8, cy - 46);
      ctx.lineTo(cx - 8, cy - 4);
      ctx.moveTo(cx + 14, cy - 4);
      ctx.lineTo(cx + 14, cy + 46);
      ctx.stroke();
      // Glowing fracture cracks signaling destructibility
      ctx.strokeStyle = '#ffcb6b';
      ctx.lineWidth = 5.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 26, cy - 34);
      ctx.lineTo(cx - 4, cy - 8);
      ctx.lineTo(cx + 22, cy + 28);
      ctx.moveTo(cx - 4, cy - 8);
      ctx.lineTo(cx + 28, cy - 18);
      ctx.stroke();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      break;
    }

    case 'prop_bridge': {
      // Hand-painted wooden plank bridge with timber grain & side posts
      const plankCount = 5;
      const plankW = 24;
      const startX = cx - (plankCount * plankW) / 2;
      for (let i = 0; i < plankCount; i++) {
        const px = startX + i * plankW;
        ctx.beginPath();
        ctx.roundRect(px + 1, cy - 38, plankW - 2, 76, 4);
        drawInkPath(
          ctx,
          sunlitGradient(ctx, px + plankW / 2, cy, 38, '#e3b078', '#bd7e48', '#784625'),
          INK_OUTLINE,
          3.0,
        );
        ctx.strokeStyle = hexToRgbaCss(INK_OUTLINE, 0.35);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px + 9, cy - 28);
        ctx.lineTo(px + 9, cy + 28);
        ctx.stroke();
      }
      // Side railings & corner posts
      for (const ry of [-40, 32]) {
        ctx.beginPath();
        ctx.roundRect(cx - 66, cy + ry, 132, 10, 4);
        drawInkPath(ctx, '#9c6034', INK_OUTLINE, 2.8);
      }
      for (const [px, py] of [
        [-60, -35],
        [60, -35],
        [-60, 37],
        [60, 37],
      ]) {
        ctx.beginPath();
        ctx.arc(cx + px, cy + py, 9, 0, Math.PI * 2);
        drawInkPath(ctx, '#deb07a', INK_OUTLINE, 3.0);
      }
      break;
    }

    case 'prop_springboard': {
      // Coiled brass-and-coral diorama jump pad with crisp directional chevron
      ctx.beginPath();
      ctx.arc(cx, cy, 40, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 40, '#f5d28c', '#c9883c', '#73441b'), INK_OUTLINE, 4.0);
      ctx.beginPath();
      ctx.arc(cx, cy, 30, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 30, '#ffad7a', '#eb5c46', '#912321'), INK_OUTLINE, 3.2);
      // Forward bounce chevrons
      ctx.strokeStyle = '#fff9df';
      ctx.lineWidth = 5.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const oy of [-8, 8]) {
        ctx.beginPath();
        ctx.moveTo(cx - 13, cy + oy + 6);
        ctx.lineTo(cx, cy + oy - 8);
        ctx.lineTo(cx + 13, cy + oy + 6);
        ctx.stroke();
      }
      drawSpecularCrescent(ctx, cx - 14, cy - 16, 8, 4.5, -0.5, 0.55);
      break;
    }

    case 'prop_lilypad_0':
    case 'prop_lilypad_1': {
      const notchAngle = key === 'prop_lilypad_0' ? -0.4 : 0.7;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(notchAngle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 38, 0.25, Math.PI * 2 - 0.25);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 38, '#a6e673', '#52ab52', '#266b3a'), INK_OUTLINE, 3.4);
      // Radial leaf veins
      ctx.strokeStyle = hexToRgbaCss('#c7f794', 0.6);
      ctx.lineWidth = 2.0;
      for (let i = 1; i <= 5; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 28, Math.sin(a) * 28);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }

    case 'prop_lotus': {
      // Blooming layered pink-cream storybook lotus
      for (let layer = 0; layer < 2; layer++) {
        const count = layer === 0 ? 8 : 6;
        const r = layer === 0 ? 34 : 22;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + layer * 0.35;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(a);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(10, -r * 0.6, 0, -r);
          ctx.quadraticCurveTo(-10, -r * 0.6, 0, 0);
          ctx.closePath();
          drawInkPath(
            ctx,
            layer === 0 ? '#f799ba' : '#ffdbe8',
            INK_OUTLINE,
            2.4,
          );
          ctx.restore();
        }
      }
      ctx.beginPath();
      ctx.arc(cx, cy, 9.5, 0, Math.PI * 2);
      drawInkPath(ctx, '#ffd84d', INK_OUTLINE, 2.4);
      break;
    }

    case 'prop_checkpoint_off':
    case 'prop_checkpoint_on': {
      const active = key === 'prop_checkpoint_on';
      const cpal = getCheckpointPalette(active, colorBlindMode);
      // Ambient activation halo when lit
      const halo = ctx.createRadialGradient(cx, cy - 12, 8, cx, cy - 12, 52);
      halo.addColorStop(0, hexToRgbaCss(cpal.glow, active ? 0.68 : 0.32));
      halo.addColorStop(1, hexToRgbaCss(cpal.lit, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy - 12, 52, 0, Math.PI * 2);
      ctx.fill();

      // Stepped stone pedestal base
      ctx.beginPath();
      ctx.ellipse(cx, cy + 44, 34, 16, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 44, 32, cpal.stoneLight, cpal.stoneShade, INK_OUTLINE), cpal.ink, 3.6);
      // Tapered obelisk spire
      ctx.beginPath();
      ctx.moveTo(cx, cy - 58);
      ctx.lineTo(cx + 22, cy - 18);
      ctx.lineTo(cx + 26, cy + 42);
      ctx.lineTo(cx - 26, cy + 42);
      ctx.lineTo(cx - 22, cy - 18);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 50, cpal.stoneLight, cpal.stoneShade, '#2d3038'), cpal.ink, 3.8);
      // Glowing carved crystal core inlay (#30c7a3/#22735f -> #ffad51/#b26a3e)
      ctx.beginPath();
      ctx.moveTo(cx, cy - 38);
      ctx.lineTo(cx + 13, cy - 8);
      ctx.lineTo(cx, cy + 24);
      ctx.lineTo(cx - 13, cy - 8);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy - 8, 28, cpal.glow, cpal.lit, cpal.shaded), cpal.ink, 3.0);
      drawGlowingCore(ctx, cx, cy - 8, 7.2, cpal.lit, cpal.core, cpal.ink);
      break;
    }

    case 'prop_portal': {
      // Swirling celestial-teal & gold storybook vortex portal
      const outer = ctx.createRadialGradient(cx, cy, 12, cx, cy, 68);
      outer.addColorStop(0, '#ffffff');
      outer.addColorStop(0.28, '#72f5e4');
      outer.addColorStop(0.62, '#1f98c7');
      outer.addColorStop(0.88, '#4a308a');
      outer.addColorStop(1, 'rgba(74, 48, 138, 0)');
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.arc(cx, cy, 68, 0, Math.PI * 2);
      ctx.fill();
      // Carved outer stone ring
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, 54, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#e8c47a';
      ctx.lineWidth = 4.6;
      ctx.stroke();
      // Spiral energy ribbons
      for (let i = 0; i < 3; i++) {
        const baseA = (i / 3) * Math.PI * 2;
        ctx.strokeStyle = i === 0 ? '#ffffff' : '#9cf7ff';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        for (let t = 0; t <= 24; t++) {
          const frac = t / 24;
          const a = baseA + frac * Math.PI * 2.1;
          const r = 8 + frac * 38;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (t === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      break;
    }

    case 'prop_house': {
      // Storybook round-roofed town cottage with warm glowing window & terracotta dome
      // Cream plaster cottage walls
      ctx.beginPath();
      ctx.roundRect(cx - 52, cy - 8, 104, 64, 14);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 20, 56, '#fff5de', '#e8d0a8', '#b59268'), INK_OUTLINE, 4.2);
      // Wooden arched door
      ctx.beginPath();
      ctx.moveTo(cx - 14, cy + 56);
      ctx.lineTo(cx - 14, cy + 22);
      ctx.arc(cx, cy + 22, 14, Math.PI, 0);
      ctx.lineTo(cx + 14, cy + 56);
      ctx.closePath();
      drawInkPath(ctx, '#9c5a34', INK_OUTLINE, 3.2);
      // Warm lit round windows
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(cx + s * 32, cy + 24, 10, 0, Math.PI * 2);
        drawInkPath(ctx, '#ffe278', INK_OUTLINE, 2.8);
      }
      // Terracotta storybook chimney
      ctx.beginPath();
      ctx.roundRect(cx + 28, cy - 64, 18, 34, 4);
      drawInkPath(ctx, '#b86c52', INK_OUTLINE, 3.4);
      // Lush domed terracotta shingle roof
      ctx.beginPath();
      ctx.moveTo(cx - 66, cy + 2);
      ctx.bezierCurveTo(cx - 64, -18 + cy, cx - 34, cy - 68, cx, cy - 68);
      ctx.bezierCurveTo(cx + 34, cy - 68, cx + 64, cy - 18, cx + 66, cy + 2);
      ctx.quadraticCurveTo(cx, cy + 16, cx - 66, cy + 2);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy - 32, 64, '#f79468', '#d4523b', '#872922'), INK_OUTLINE, 4.4);
      drawSpecularCrescent(ctx, cx - 24, cy - 36, 12, 6, -0.5, 0.55);
      break;
    }

    case 'prop_forge': {
      // Blacksmith stone hearth forge + glowing embers + iron anvil
      ctx.beginPath();
      ctx.roundRect(cx - 58, cy - 42, 64, 72, 10);
      drawInkPath(ctx, sunlitGradient(ctx, cx - 26, cy - 6, 48, '#a6a09c', '#6e6867', '#3f3a3d'), INK_OUTLINE, 4.0);
      // Glowing hearth opening
      ctx.beginPath();
      ctx.arc(cx - 26, cy + 8, 20, Math.PI, 0);
      ctx.lineTo(cx - 6, cy + 26);
      ctx.lineTo(cx - 46, cy + 26);
      ctx.closePath();
      drawInkPath(ctx, '#ff6e26', INK_OUTLINE, 3.2);
      drawGlowingCore(ctx, cx - 26, cy + 12, 11, '#ff591f', '#fff078', INK_OUTLINE);
      // Heavy blacksmith anvil on right
      ctx.beginPath();
      ctx.moveTo(cx + 2, cy + 2);
      ctx.lineTo(cx + 58, cy + 2);
      ctx.lineTo(cx + 42, cy + 16);
      ctx.lineTo(cx + 48, cy + 38);
      ctx.lineTo(cx + 8, cy + 38);
      ctx.lineTo(cx + 14, cy + 16);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx + 30, cy + 18, 28, '#8d96ab', '#51586b', '#272a38'), INK_OUTLINE, 3.8);
      break;
    }

    case 'prop_jar': {
      ctx.beginPath();
      ctx.ellipse(cx, cy + 6, 22, 26, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 6, 26, '#f0b884', '#c97848', '#7d3f26'), INK_OUTLINE, 3.4);
      ctx.beginPath();
      ctx.roundRect(cx - 14, cy - 28, 28, 12, 5);
      drawInkPath(ctx, '#e09963', INK_OUTLINE, 3.0);
      drawSpecularCrescent(ctx, cx - 8, cy - 2, 4, 9, -0.25, 0.58);
      break;
    }

    case 'prop_coconut': {
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 24, '#b87c4b', '#804c2c', '#452315'), INK_OUTLINE, 3.4);
      for (const [dx, dy] of [
        [-6, -6],
        [5, -7],
        [0, 3],
      ]) {
        ctx.fillStyle = INK_OUTLINE;
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      drawSpecularCrescent(ctx, cx - 9, cy - 10, 4.5, 3, -0.5, 0.45);
      break;
    }

    case 'prop_rock': {
      ctx.beginPath();
      ctx.moveTo(cx - 42, cy + 14);
      ctx.bezierCurveTo(cx - 44, cy - 24, cx - 14, cy - 36, cx + 10, cy - 32);
      ctx.bezierCurveTo(cx + 38, cy - 28, cx + 44, cy - 2, cx + 38, cy + 20);
      ctx.quadraticCurveTo(cx, cy + 34, cx - 42, cy + 14);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 42, '#cfc6b8', '#968b7e', '#59504a'), INK_OUTLINE, 3.8);
      drawSpecularCrescent(ctx, cx - 16, cy - 16, 10, 5, -0.4, 0.52);
      break;
    }
  }
}

// ============================================================================
// 9. NPC Sprites (Trapped Crystal + 6 Expressive Storybook Characters)
// ============================================================================

function drawNpcSprite(ctx: CanvasRenderingContext2D, w: number, h: number, key: string): void {
  const cx = w * 0.5;
  const cy = h * 0.54;

  if (key === 'npc_crystal') {
    // Trapped NPC glowing silhouette inside faceted cyan-amethyst prison crystal
    drawFacetedCrystalCluster(ctx, cx, cy, 1.05, '#dbffff', '#47c9e0', '#2c4f8f', '#8cf7ff', [
      { dx: -16, dy: 12, rot: -0.28, w: 20, h: 44 },
      { dx: 16, dy: 12, rot: 0.28, w: 20, h: 44 },
      { dx: 0, dy: -4, rot: 0, w: 46, h: 80 },
    ]);
    // Soft glowing trapped friend silhouette inside
    ctx.fillStyle = hexToRgbaCss('#fff7d6', 0.72);
    ctx.beginPath();
    ctx.arc(cx, cy - 10, 11, 0, Math.PI * 2);
    ctx.ellipse(cx, cy + 12, 13, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const roles: Record<
    string,
    { cloak: [string, string, string]; hat: string; accent: string; accessory: 'scarf' | 'hammer' | 'pack' | 'lute' | 'staff' | 'hat' }
  > = {
    npc_townsfolk: { cloak: ['#fff3d6', '#e6b873', '#a66d3c'], hat: '#52b89d', accent: '#ff8a5c', accessory: 'scarf' },
    npc_blacksmith: { cloak: ['#d6cfc9', '#8a7c78', '#473e3e'], hat: '#d9693b', accent: '#ffba42', accessory: 'hammer' },
    npc_merchant: { cloak: ['#ffe9b8', '#eb9c4d', '#9e4c26'], hat: '#2c99a6', accent: '#ffe159', accessory: 'pack' },
    npc_bard: { cloak: ['#f2d6ff', '#9c63c9', '#522c7a'], hat: '#47b87a', accent: '#ffdf66', accessory: 'lute' },
    npc_healer: { cloak: ['#ffffff', '#c7ebe2', '#6ea89c'], hat: '#3eb889', accent: '#ff637d', accessory: 'staff' },
    npc_scarab_collector: { cloak: ['#f5e2ba', '#b89458', '#6b4d29'], hat: '#8f5d32', accent: '#42e0b3', accessory: 'hat' },
  };
  const r = roles[key] ?? roles.npc_townsfolk;

  // Rounded toy-ship / hooded storybook body
  ctx.beginPath();
  ctx.moveTo(cx, cy - 36);
  ctx.bezierCurveTo(cx + 30, cy - 26, cx + 34, cy + 16, cx + 22, cy + 32);
  ctx.quadraticCurveTo(cx, cy + 40, cx - 22, cy + 32);
  ctx.bezierCurveTo(cx - 34, cy + 16, cx - 30, cy - 26, cx, cy - 36);
  ctx.closePath();
  drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 36, r.cloak[0], r.cloak[1], r.cloak[2]), INK_OUTLINE, 3.6);

  // Expressive friendly face visor
  ctx.beginPath();
  ctx.ellipse(cx, cy - 8, 17, 13, 0, 0, Math.PI * 2);
  drawInkPath(ctx, '#2b1817', INK_OUTLINE, 2.6);
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#fff9e6';
    ctx.beginPath();
    ctx.arc(cx + s * 6.5, cy - 9, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Scarf / collar trim
  ctx.beginPath();
  ctx.ellipse(cx, cy + 10, 22, 7.5, 0, 0, Math.PI * 2);
  drawInkPath(ctx, r.accent, INK_OUTLINE, 2.6);

  // Role-specific silhouette headgear / prop
  if (r.accessory === 'hat') {
    ctx.beginPath();
    ctx.ellipse(cx, cy - 28, 32, 10, 0, 0, Math.PI * 2);
    drawInkPath(ctx, r.hat, INK_OUTLINE, 3.2);
    ctx.beginPath();
    ctx.arc(cx, cy - 32, 16, Math.PI, 0);
    drawInkPath(ctx, r.hat, INK_OUTLINE, 3.2);
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy - 26, 17, Math.PI, 0);
    ctx.closePath();
    drawInkPath(ctx, r.hat, INK_OUTLINE, 3.2);
  }

  if (r.accessory === 'hammer') {
    ctx.beginPath();
    ctx.roundRect(cx + 22, cy - 18, 14, 10, 3);
    drawInkPath(ctx, '#6c7487', INK_OUTLINE, 2.4);
  } else if (r.accessory === 'staff') {
    drawGlowingCore(ctx, cx + 26, cy - 14, 6.2, '#ff4d6d', '#ffc2d1', INK_OUTLINE);
  } else if (r.accessory === 'lute') {
    ctx.beginPath();
    ctx.ellipse(cx + 24, cy + 8, 9, 12, 0.3, 0, Math.PI * 2);
    drawInkPath(ctx, '#e09648', INK_OUTLINE, 2.4);
  }
}

// ============================================================================
// 10. All 12 Pickups (Jeweled, Crisp, Immediately Readable at Speed)
// ============================================================================

function drawPickupSprite(ctx: CanvasRenderingContext2D, w: number, h: number, key: string): void {
  const cx = w * 0.5;
  const cy = h * 0.5;

  const halo = (color: string) => {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 36);
    g.addColorStop(0, hexToRgbaCss(color, 0.55));
    g.addColorStop(1, hexToRgbaCss(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    ctx.fill();
  };

  switch (key) {
    case 'pickup_hp': {
      halo('#ff5978');
      ctx.beginPath();
      ctx.moveTo(cx, cy + 25);
      ctx.bezierCurveTo(cx + 30, cy + 6, cx + 32, cy - 22, cx + 14, cy - 24);
      ctx.bezierCurveTo(cx + 4, cy - 25, cx, cy - 14, cx, cy - 10);
      ctx.bezierCurveTo(cx, cy - 14, cx - 4, cy - 25, cx - 14, cy - 24);
      ctx.bezierCurveTo(cx - 32, cy - 22, cx - 30, cy + 6, cx, cy + 25);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 28, '#ffb8c9', '#f23d5e', '#941230'), INK_OUTLINE, 3.4);
      drawSpecularCrescent(ctx, cx - 11, cy - 11, 4.5, 6.5, -0.5, 0.85);
      break;
    }

    case 'pickup_energy': {
      halo('#5cd8f1');
      ctx.beginPath();
      ctx.moveTo(cx, cy - 28);
      ctx.lineTo(cx + 22, cy);
      ctx.lineTo(cx, cy + 28);
      ctx.lineTo(cx - 22, cy);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 28, '#d4ffff', '#2cc4e8', '#116187'), INK_OUTLINE, 3.4);
      drawSpecularCrescent(ctx, cx - 6, cy - 10, 3.5, 8, 0.45, 0.85);
      break;
    }

    case 'pickup_xp': {
      halo('#ffcf4d');
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? 27 : 12;
        if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 26, '#fff8c7', '#ffba33', '#b86314'), INK_OUTLINE, 3.2);
      break;
    }

    case 'pickup_supercrystal': {
      drawFacetedCrystalCluster(ctx, cx, cy + 2, 0.78, '#ffd4ff', '#e847b8', '#75176e', '#ff8ae0', [
        { dx: -14, dy: 8, rot: -0.35, w: 20, h: 40 },
        { dx: 14, dy: 8, rot: 0.35, w: 20, h: 40 },
        { dx: 0, dy: -4, rot: 0, w: 30, h: 60 },
      ]);
      break;
    }

    case 'pickup_scarab': {
      halo('#ffe266');
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2, 20, 24, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 24, '#fff2ad', '#ebb236', '#8f5212'), INK_OUTLINE, 3.4);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 12);
      ctx.lineTo(cx, cy + 24);
      ctx.stroke();
      drawGlowingCore(ctx, cx, cy - 12, 6, '#14b89a', '#8fffe8', INK_OUTLINE);
      break;
    }

    case 'pickup_gun': {
      halo('#ffba42');
      ctx.beginPath();
      ctx.arc(cx, cy, 26, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 26, '#fff2c2', '#e8983c', '#8f4719'), INK_OUTLINE, 3.4);
      // Twin upward cannon barrels inside emblem
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(cx + s * 7 - 4, cy - 16, 8, 28, 3);
        drawInkPath(ctx, '#18b5a0', INK_OUTLINE, 2.4);
      }
      break;
    }

    case 'pickup_skill': {
      halo('#52e8c0');
      ctx.beginPath();
      ctx.arc(cx, cy, 26, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 26, '#d9fff2', '#2cc49b', '#126353'), INK_OUTLINE, 3.4);
      // Winged speed emblem
      ctx.beginPath();
      ctx.moveTo(cx, cy - 16);
      ctx.lineTo(cx + 15, cy + 8);
      ctx.lineTo(cx, cy + 2);
      ctx.lineTo(cx - 15, cy + 8);
      ctx.closePath();
      drawInkPath(ctx, '#fff6cc', INK_OUTLINE, 2.4);
      break;
    }

    case 'pickup_power': {
      halo('#ff9642');
      ctx.beginPath();
      ctx.arc(cx, cy, 25, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 25, '#ffe5a8', '#eb7b36', '#8a2b1c'), INK_OUTLINE, 3.4);
      drawGlowingCore(ctx, cx, cy, 10, '#fff278', '#ffffff', INK_OUTLINE);
      break;
    }

    case 'pickup_module': {
      halo('#78b5ff');
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        const x = cx + Math.cos(a) * 26;
        const y = cy + Math.sin(a) * 26;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 26, '#fff0c2', '#d99e46', '#7d4d1d'), INK_OUTLINE, 3.4);
      drawGlowingCore(ctx, cx, cy, 10, '#2e88eb', '#9ce6ff', INK_OUTLINE);
      break;
    }

    case 'pickup_key': {
      halo('#ffe166');
      ctx.beginPath();
      ctx.roundRect(cx - 5, cy - 2, 10, 28, 3);
      ctx.roundRect(cx + 3, cy + 12, 11, 6, 2);
      ctx.roundRect(cx + 3, cy + 20, 9, 5, 2);
      drawInkPath(ctx, '#f2b83d', INK_OUTLINE, 3.0);
      ctx.beginPath();
      ctx.arc(cx, cy - 12, 14, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy - 12, 14, '#fff6c2', '#f2b83d', '#995c1a'), INK_OUTLINE, 3.4);
      drawGlowingCore(ctx, cx, cy - 12, 5.2, '#10a090', '#85ffef', INK_OUTLINE);
      break;
    }

    case 'pickup_lore': {
      halo('#7df2ff');
      ctx.beginPath();
      ctx.roundRect(cx - 20, cy - 26, 40, 52, 7);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 28, '#cbd4de', '#7c8b9e', '#434d5e'), INK_OUTLINE, 3.4);
      ctx.strokeStyle = '#6ef5ff';
      ctx.lineWidth = 2.6;
      for (const ry of [-12, 0, 12]) {
        ctx.beginPath();
        ctx.moveTo(cx - 11, cy + ry);
        ctx.lineTo(cx + 11, cy + ry);
        ctx.stroke();
      }
      break;
    }

    case 'pickup_map': {
      halo('#f7dca1');
      ctx.beginPath();
      ctx.roundRect(cx - 24, cy - 18, 48, 36, 8);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 26, '#fff6de', '#e6c993', '#a68251'), INK_OUTLINE, 3.4);
      ctx.strokeStyle = '#d4423b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 17);
      ctx.lineTo(cx, cy + 17);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      drawInkPath(ctx, '#ffd452', INK_OUTLINE, 2.2);
      break;
    }
  }
}

// ============================================================================
// 11. FX Soft Radial Textures (Shadows, Lights, Shockwaves, Soft Particles)
// ============================================================================

function drawFxTexture(ctx: CanvasRenderingContext2D, w: number, h: number, key: string): void {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const r = Math.min(w, h) * 0.47;

  if (key === 'fx_shadow_soft') {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    grad.addColorStop(0, 'rgba(28, 11, 9, 0.92)');
    grad.addColorStop(0.55, 'rgba(28, 11, 9, 0.58)');
    grad.addColorStop(0.85, 'rgba(28, 11, 9, 0.18)');
    grad.addColorStop(1, 'rgba(28, 11, 9, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (key === 'fx_light_radial') {
    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.25, 'rgba(255, 252, 240, 0.72)');
    grad.addColorStop(0.58, 'rgba(255, 245, 224, 0.28)');
    grad.addColorStop(0.84, 'rgba(255, 240, 210, 0.07)');
    grad.addColorStop(1, 'rgba(255, 240, 210, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (key === 'fx_ring_shockwave') {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.42, cx, cy, r);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.25)');
    grad.addColorStop(0.76, 'rgba(255, 255, 255, 0.98)');
    grad.addColorStop(0.88, 'rgba(255, 255, 255, 0.55)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // fx_particle_soft: painterly soft gouache puff disc
  const grad = ctx.createRadialGradient(cx - r * 0.12, cy - r * 0.12, r * 0.08, cx, cy, r * 0.9);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.58, 'rgba(255, 252, 245, 0.88)');
  grad.addColorStop(0.84, 'rgba(255, 248, 236, 0.32)');
  grad.addColorStop(1, 'rgba(255, 248, 236, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.9, 0, Math.PI * 2);
  ctx.fill();
}

// ============================================================================
// 12. Master Sprite Dispatcher & Shelf-Packed 2048x2048 Atlas Builder
// ============================================================================

function renderSingleBuiltinSprite(
  ctx: CanvasRenderingContext2D,
  spec: BuiltinSpriteSpec,
  grainPattern: CanvasPattern | null,
  colorBlindMode: ColorBlindMode,
): void {
  const { key, width: w, height: h } = spec;
  ctx.clearRect(0, 0, w, h);

  let applyGrain = true;

  if (key.startsWith('ship_lean_')) {
    const lean = Number.parseInt(key.slice('ship_lean_'.length), 10);
    drawHeroShipLean(ctx, w, h, Number.isFinite(lean) ? lean : 0);
  } else if (key.startsWith('ship_dash_')) {
    const frame = Number.parseInt(key.slice('ship_dash_'.length), 10);
    drawHeroShipDash(ctx, w, h, Number.isFinite(frame) ? frame : 0);
  } else if (key === 'ship_spirit_aura') {
    drawSpiritAura(ctx, w, h);
    applyGrain = false;
  } else if (key === 'thruster_base') {
    drawThrusterFlame(ctx, w, h, false);
    applyGrain = false;
  } else if (key === 'thruster_boost') {
    drawThrusterFlame(ctx, w, h, true);
    applyGrain = false;
  } else if (key === 'ally_drone') {
    drawAllyDrone(ctx, w, h);
  } else if (key === 'enemy_Dungeon5BulletBlocker') {
    drawEnemyFamily(ctx, w, h, 'Dungeon5BulletBlocker', ENEMY_BLOCKER_PALETTE);
  } else if (key.startsWith('enemy_')) {
    const match = /^enemy_(.+)_t([123])$/.exec(key);
    if (match) {
      const family = match[1] as ActiveEnemyFamilyId;
      const tier = Number.parseInt(match[2], 10) as EnemyTier;
      drawEnemyFamily(ctx, w, h, family, getEnemyTierPalette(tier, colorBlindMode));
    }
  } else if (key.startsWith('boss_')) {
    drawBossSprite(ctx, w, h, key);
  } else if (key.startsWith('bullet_')) {
    if (key in BULLET_PALETTES) {
      drawGlowingBullet(ctx, w, h, key as BulletSpriteKey, colorBlindMode);
    }
    applyGrain = false;
  } else if (key.startsWith('prop_')) {
    drawPropSprite(ctx, w, h, key, colorBlindMode);
    if (key === 'prop_portal') applyGrain = false;
  } else if (key.startsWith('npc_')) {
    drawNpcSprite(ctx, w, h, key);
  } else if (key.startsWith('pickup_')) {
    drawPickupSprite(ctx, w, h, key);
  } else if (key.startsWith('fx_')) {
    drawFxTexture(ctx, w, h, key);
    applyGrain = false;
  }

  // Clipped warm matte gouache brush grain for hand-painted storybook feel
  if (applyGrain) {
    const alpha = key.startsWith('boss_') || key.startsWith('prop_') ? 0.9 : 0.78;
    // Slight deterministic offset per sprite so grain never repeats identically across neighbors
    const hVal = hashString(key);
    ctx.save();
    ctx.translate(-(hVal % 47), -((hVal >>> 6) % 47));
    applyClippedGouacheGrain(ctx, w + 48, h + 48, grainPattern, alpha);
    ctx.restore();
  }
}

export interface BuildAtlasOptions {
  readonly colorBlindMode?: ColorBlindMode;
  readonly pageSize?: number;
  readonly version?: number;
}

/**
 * Renders every built-in Krunked gouache diorama sprite onto a crisp single-page
 * 2048x2048 HTMLCanvasElement atlas with 4px gutter bleed protection and exact UV map.
 */
export function buildBuiltinGouacheAtlas(options: BuildAtlasOptions = {}): BuiltinAtlasResult {
  const colorBlindMode = options.colorBlindMode ?? 'none';
  const pageSize = options.pageSize ?? DEFAULT_ATLAS_PAGE_SIZE;
  const version = options.version ?? 1;

  // Shelf-pack sorted by height descending for dense, deterministic packing
  const sorted = [...BUILTIN_SPRITE_SPECS].sort(
    (a, b) => b.height - a.height || b.width - a.width || a.key.localeCompare(b.key),
  );

  const placements: Array<{ spec: BuiltinSpriteSpec; x: number; y: number }> = [];
  let cursorX = ATLAS_PACK_PADDING;
  let cursorY = ATLAS_PACK_PADDING;
  let shelfHeight = 0;

  for (const spec of sorted) {
    if (cursorX + spec.width + ATLAS_PACK_PADDING > pageSize) {
      cursorX = ATLAS_PACK_PADDING;
      cursorY += shelfHeight + ATLAS_PACK_PADDING;
      shelfHeight = 0;
    }
    placements.push({ spec, x: cursorX, y: cursorY });
    cursorX += spec.width + ATLAS_PACK_PADDING;
    if (spec.height > shelfHeight) shelfHeight = spec.height;
  }

  const requiredHeight = cursorY + shelfHeight + ATLAS_PACK_PADDING;
  const atlasWidth = pageSize;
  const atlasHeight = requiredHeight <= pageSize ? pageSize : Math.pow(2, Math.ceil(Math.log2(requiredHeight)));

  const atlasCanvas = createCanvasElement(atlasWidth, atlasHeight);
  const atlasCtx = atlasCanvas.getContext('2d');
  if (!atlasCtx) {
    throw new Error('Failed to acquire 2D context for built-in gouache atlas.');
  }
  atlasCtx.imageSmoothingEnabled = true;
  atlasCtx.imageSmoothingQuality = 'high';

  const grainPattern = createGouacheGrainPattern(atlasCtx);

  // Reusable isolated scratch canvas so `source-atop` gouache grain clips strictly to each sprite
  const maxW = Math.max(...sorted.map((s) => s.width));
  const maxH = Math.max(...sorted.map((s) => s.height));
  const scratchCanvas = createCanvasElement(maxW, maxH);
  const scratchCtx = scratchCanvas.getContext('2d');
  if (!scratchCtx) {
    throw new Error('Failed to acquire 2D context for sprite scratch canvas.');
  }
  scratchCtx.imageSmoothingEnabled = true;
  scratchCtx.imageSmoothingQuality = 'high';

  const regions: Record<string, AtlasSpriteRegion> = {};

  for (const { spec, x, y } of placements) {
    scratchCtx.clearRect(0, 0, spec.width, spec.height);
    scratchCtx.save();
    scratchCtx.beginPath();
    scratchCtx.rect(0, 0, spec.width, spec.height);
    scratchCtx.clip();
    renderSingleBuiltinSprite(scratchCtx, spec, grainPattern, colorBlindMode);
    scratchCtx.restore();

    atlasCtx.drawImage(scratchCanvas, 0, 0, spec.width, spec.height, x, y, spec.width, spec.height);

    regions[spec.key] = {
      key: spec.key,
      rect: { x, y, w: spec.width, h: spec.height },
      u0: x / atlasWidth,
      v0: y / atlasHeight,
      u1: (x + spec.width) / atlasWidth,
      v1: (y + spec.height) / atlasHeight,
      width: spec.width,
      height: spec.height,
      pivot: spec.pivot,
      ppu: spec.ppu,
      worldWidth: spec.width / spec.ppu,
      worldHeight: spec.height / spec.ppu,
      pageIndex: 0,
    };
  }

  return {
    atlasCanvas,
    regions,
    width: atlasWidth,
    height: atlasHeight,
    isCustomPack: false,
    version,
    spriteCount: placements.length,
    colorBlindMode,
    ppu: SPRITE_PPU,
  };
}
