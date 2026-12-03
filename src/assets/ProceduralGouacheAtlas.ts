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
// 2. Complete Node-Safe Built-In Sprite Catalog (167 High-Craft Sprites)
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
  // Wave 2 biome diorama landmarks, races, Arena & shrine props
  'prop_snow_pine',
  'prop_ice_crystal',
  'prop_desert_obelisk',
  'prop_cactus',
  'prop_coral_pillar',
  'prop_scrap_gear',
  'prop_swamp_lantern',
  'prop_obsidian_monolith',
  'prop_void_rift',
  'prop_race_gate',
  'prop_race_torch',
  'prop_arena_pedestal',
  'prop_medal_hitless',
  'prop_tombstone',
  'prop_ancient_tree',
  'prop_turtle_shell',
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
    // Wave 2 biome diorama landmarks, races, Arena & shrine props
    prop_snow_pine: [128, 156],
    prop_ice_crystal: [104, 128],
    prop_desert_obelisk: [104, 156],
    prop_cactus: [104, 136],
    prop_coral_pillar: [112, 148],
    prop_scrap_gear: [124, 124],
    prop_swamp_lantern: [104, 144],
    prop_obsidian_monolith: [116, 160],
    prop_void_rift: [148, 148],
    prop_race_gate: [168, 136],
    prop_race_torch: [96, 136],
    prop_arena_pedestal: [128, 136],
    prop_medal_hitless: [104, 104],
    prop_tombstone: [104, 128],
    prop_ancient_tree: [184, 184],
    prop_turtle_shell: [184, 168],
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
    // Dungeon 4 atmospheric mossy fallen guardian monument with broken wing, memorial blossoms & fractured core
    // Sunken moss-rimmed stone sanctuary dais
    ctx.beginPath();
    ctx.ellipse(0, 26, 76, 46, 0, 0, Math.PI * 2);
    drawInkPath(ctx, sunlitGradient(ctx, 0, 24, 72, '#8b968a', '#59645f', '#2f383a'), INK_OUTLINE, 4.0);
    // Scattered broken dais stones
    for (const [sx, sy, rx, ry, rot] of [
      [-58, 34, 14, 9, -0.35],
      [56, 30, 15, 10, 0.28],
      [-42, 54, 12, 7, 0.15],
      [38, 52, 13, 8, -0.22],
    ]) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, 0, 0, rx, '#aeb8ac', '#75807a', '#424b4b'), INK_OUTLINE, 2.8);
      ctx.restore();
    }

    // Broken drooping left stone wing half-buried in moss
    ctx.beginPath();
    ctx.moveTo(-24, -14);
    ctx.bezierCurveTo(-66, -24, -78, 12, -62, 42);
    ctx.quadraticCurveTo(-40, 36, -26, 22);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, -50, 8, 44, '#aeb5aa', '#717a75', '#3e4749'), INK_OUTLINE, 3.8);
    // Stump of sheared right wing
    ctx.beginPath();
    ctx.moveTo(26, -16);
    ctx.lineTo(54, -26);
    ctx.lineTo(62, -6);
    ctx.lineTo(48, 8);
    ctx.lineTo(28, 14);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 44, -6, 28, '#9fa89d', '#68736e', '#3a4245'), INK_OUTLINE, 3.6);

    // Leaning weathered fallen guardian chassis & horned crown
    ctx.save();
    ctx.rotate(-0.07);
    ctx.beginPath();
    ctx.moveTo(-46, 30);
    ctx.bezierCurveTo(-52, -10, -44, -44, -20, -64);
    ctx.lineTo(-10, -54);
    ctx.lineTo(0, -68);
    ctx.lineTo(10, -54);
    ctx.lineTo(22, -64);
    ctx.bezierCurveTo(44, -44, 52, -10, 46, 30);
    ctx.quadraticCurveTo(0, 48, -46, 30);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, -6, -12, 60, '#c6ccc0', '#858f87', '#4a5354'), INK_OUTLINE, 4.2);

    // Sunlit bevel brow ridge
    ctx.beginPath();
    ctx.moveTo(-34, -28);
    ctx.quadraticCurveTo(0, -44, 34, -28);
    ctx.strokeStyle = hexToRgbaCss('#eef2e6', 0.55);
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Hollow dormant eye recess with faint lingering teal-mist ember
    ctx.beginPath();
    ctx.arc(0, -10, 19, 0, Math.PI * 2);
    drawInkPath(ctx, '#23282e', INK_OUTLINE, 3.6);
    const ghostGlow = ctx.createRadialGradient(0, -10, 2, 0, -10, 16);
    ghostGlow.addColorStop(0, 'rgba(130, 215, 196, 0.36)');
    ghostGlow.addColorStop(1, 'rgba(130, 215, 196, 0)');
    ctx.fillStyle = ghostGlow;
    ctx.beginPath();
    ctx.arc(0, -10, 16, 0, Math.PI * 2);
    ctx.fill();

    // Deep jagged diagonal fracture across statue & socket
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 3.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-28, -48);
    ctx.lineTo(-12, -26);
    ctx.lineTo(-4, -12);
    ctx.lineTo(9, 4);
    ctx.lineTo(18, 28);
    ctx.moveTo(-4, -12);
    ctx.lineTo(-22, 8);
    ctx.stroke();

    // Lush velvety draping moss blankets & ivy tendrils
    for (const [mx, my, rx, ry, rot] of [
      [-30, -28, 19, 11, -0.3],
      [-46, 12, 18, 12, 0.25],
      [26, 6, 20, 12, 0.2],
      [14, -42, 14, 9, 0.35],
      [-10, 28, 22, 10, -0.1],
    ]) {
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, 0, 0, rx, '#96cf6e', '#58944c', '#2c5933'), INK_OUTLINE, 2.4);
      ctx.restore();
    }

    // Pale memorial blossoms growing along the moss
    for (const [fx, fy, col] of [
      [-24, -30, '#d8e8ff'],
      [-48, 14, '#ffe89c'],
      [30, 4, '#d8e8ff'],
      [-4, 30, '#ffd4e6'],
    ] as const) {
      ctx.beginPath();
      ctx.arc(fx, fy, 4.4, 0, Math.PI * 2);
      drawInkPath(ctx, col, INK_OUTLINE, 1.8);
    }
    ctx.restore();

    // Two tiny warm candle-wisp offerings at the foot of the fallen guardian
    drawGlowingCore(ctx, -22, 46, 4.2, '#ff9d3b', '#fff0a6', INK_OUTLINE);
    drawGlowingCore(ctx, 24, 44, 4.2, '#ff9d3b', '#fff0a6', INK_OUTLINE);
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

  if (key === 'boss_Boss2') {
    // Dungeon 2: Twin-Core Solar Construct — sweeping twin-nacelle solar dreadnought with dual golden reactor cores
    // Forward twin plasma lance emitters
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.roundRect(s * 26 - 6, -74, 12, 34, 4);
      drawInkPath(ctx, sunlitGradient(ctx, s * 26, -56, 18, '#ffd4a3', '#c94a38', '#6b1922'), INK_OUTLINE, 3.2);
    }
    // Wide armored crimson-gold solar-sail wings + twin reactor nacelles
    for (const s of [-1, 1]) {
      // Swept outer solar sail blade
      ctx.beginPath();
      ctx.moveTo(s * 18, -44);
      ctx.bezierCurveTo(s * 52, -48, s * 80, -20, s * 78, 18);
      ctx.bezierCurveTo(s * 72, 46, s * 46, 56, s * 22, 36);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 46, 4, 54, '#ffe1b5', '#df573d', '#781d25'), INK_OUTLINE, 4.2);

      // Sunlit golden solar-sail chevron trim
      ctx.beginPath();
      ctx.moveTo(s * 28, -28);
      ctx.quadraticCurveTo(s * 62, -20, s * 66, 14);
      ctx.quadraticCurveTo(s * 54, 34, s * 28, 24);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 46, 0, 32, '#fff5cc', '#f0a642', '#9e4722'), INK_OUTLINE, 2.6);

      // Wingtip solar reactor nacelle housing & glowing twin core
      ctx.beginPath();
      ctx.ellipse(s * 46, 2, 18, 24, s * 0.14, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, s * 46, 2, 22, '#f5c28e', '#992d2c', '#4a111a'), INK_OUTLINE, 3.4);
      drawGlowingCore(ctx, s * 46, 2, 11.5, '#ff9021', '#fff28a', INK_OUTLINE);
    }

    // Central armored conduit yoke & spearhead chassis
    ctx.beginPath();
    ctx.moveTo(0, -72);
    ctx.bezierCurveTo(24, -46, 30, -8, 24, 38);
    ctx.lineTo(14, 62);
    ctx.lineTo(0, 48);
    ctx.lineTo(-14, 62);
    ctx.lineTo(-24, 38);
    ctx.bezierCurveTo(-30, -8, -24, -46, 0, -72);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, -4, 58, '#fff2cf', '#e88246', '#8a2727'), INK_OUTLINE, 4.2);

    // Golden energy bridge conduit connecting left and right solar cores
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(-32, 2);
    ctx.lineTo(32, 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffdf78';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    drawSpecularCrescent(ctx, -9, -34, 5.5, 15, -0.18, 0.72);
    drawGlowingCore(ctx, 0, -14, 10.5, '#ff4824', '#ffe978', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_Boss3') {
    // Dungeon 3: Tempest Leviathan — massive armored dune/storm dreadnought with mandibles, tentacles & furnace core
    // Segmented armored dorsal tail keel
    for (let i = 2; i >= 0; i--) {
      const ty = 32 + i * 16;
      const rw = 36 - i * 8;
      ctx.beginPath();
      ctx.ellipse(0, ty, rw, 15, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, 0, ty, rw, '#e8c488', '#a6633b', '#4d2520'), INK_OUTLINE, 3.6);
    }

    // Lateral storm-leviathan articulated tentacle fins & twin shoulder turrets
    for (const s of [-1, 1]) {
      // Swept storm-fin wing
      ctx.beginPath();
      ctx.moveTo(s * 28, -24);
      ctx.bezierCurveTo(s * 68, -42, s * 82, 4, s * 66, 38);
      ctx.bezierCurveTo(s * 54, 48, s * 42, 34, s * 34, 18);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 52, 0, 44, '#e0c7f5', '#785199', '#321c4d'), INK_OUTLINE, 3.8);

      // Shoulder weapon pod
      ctx.beginPath();
      ctx.roundRect(s * 46 - 13, -34, 26, 30, 8);
      drawInkPath(ctx, sunlitGradient(ctx, s * 46, -18, 22, '#f5d493', '#bf7a3e', '#63331b'), INK_OUTLINE, 3.4);
      drawGlowingCore(ctx, s * 46, -20, 6.2, '#ff5c26', '#ffe478', INK_OUTLINE);

      // Massive curved dune-leviathan frontal storm mandibles
      ctx.beginPath();
      ctx.moveTo(s * 18, -38);
      ctx.bezierCurveTo(s * 48, -56, s * 42, -78, s * 10, -76);
      ctx.quadraticCurveTo(s * 24, -62, s * 10, -44);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 24, -60, 26, '#fff4cf', '#e8aa54', '#8f4c1e'), INK_OUTLINE, 3.8);
    }

    // Heavy armored hexagonal Leviathan hull carapace
    ctx.beginPath();
    ctx.moveTo(0, -56);
    ctx.lineTo(44, -32);
    ctx.lineTo(52, 12);
    ctx.lineTo(30, 46);
    ctx.lineTo(-30, 46);
    ctx.lineTo(-52, 12);
    ctx.lineTo(-44, -32);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, -4, 58, '#f7ddb0', '#c97e42', '#5c2d23'), INK_OUTLINE, 4.4);

    // Royal-violet armored inner dorsal mantle
    ctx.beginPath();
    ctx.moveTo(0, -42);
    ctx.lineTo(30, -18);
    ctx.lineTo(26, 26);
    ctx.lineTo(0, 36);
    ctx.lineTo(-26, 26);
    ctx.lineTo(-30, -18);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, -4, 38, '#ab8bd9', '#5a3d85', '#281745'), INK_OUTLINE, 3.2);

    // Rivet accents & sunlit top bevel
    drawSpecularCrescent(ctx, -18, -28, 7, 14, -0.45, 0.58);
    // Tempest furnace cyclone core
    drawGlowingCore(ctx, 0, -4, 16.5, '#ff4d26', '#ffe675', INK_OUTLINE);
    drawGlowingCore(ctx, -18, -28, 4.8, '#ff8c26', '#fff29e', INK_OUTLINE);
    drawGlowingCore(ctx, 18, -28, 4.8, '#ff8c26', '#fff29e', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_Boss4') {
    // Dungeon 5 Final Boss Form 1: Obsidian Citadel Fortress — imposing 4-bastion royal obsidian dread-fortress
    // 4 fortified hexagonal corner citadel bastion towers
    for (const [bx, by] of [
      [-54, -38],
      [54, -38],
      [-52, 36],
      [52, 36],
    ]) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        const px = bx + Math.cos(a) * 19;
        const py = by + Math.sin(a) * 19;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, bx, by, 20, '#9279bd', '#47306e', '#1a0e30'), INK_OUTLINE, 3.6);
      drawGlowingCore(ctx, bx, by, 5.2, '#d93dff', '#ffc4ff', INK_OUTLINE);
    }

    // Sweeping obsidian fortress mantle wings with gold-violet rune inlays
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 24, -48);
      ctx.lineTo(s * 76, -16);
      ctx.lineTo(s * 72, 26);
      ctx.lineTo(s * 42, 56);
      ctx.lineTo(s * 20, 32);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 46, 4, 52, '#8b6eb8', '#42296b', '#190c2e'), INK_OUTLINE, 4.2);

      // Etched golden citadel rune bar
      ctx.strokeStyle = '#f2c86b';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s * 36, -18);
      ctx.lineTo(s * 60, 0);
      ctx.lineTo(s * 48, 28);
      ctx.stroke();
    }

    // Central crenellated obsidian citadel chassis & sovereign crown horns
    ctx.beginPath();
    ctx.moveTo(-34, -46);
    ctx.lineTo(-42, -74);
    ctx.lineTo(-18, -58);
    ctx.lineTo(0, -78);
    ctx.lineTo(18, -58);
    ctx.lineTo(42, -74);
    ctx.lineTo(34, -46);
    ctx.lineTo(46, 2);
    ctx.lineTo(34, 48);
    ctx.lineTo(0, 68);
    ctx.lineTo(-34, 48);
    ctx.lineTo(-46, 2);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, -4, 66, '#b99ce8', '#563987', '#1e1038'), INK_OUTLINE, 4.4);

    // Armored inner shield breastplate
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(28, -14);
    ctx.lineTo(22, 34);
    ctx.lineTo(0, 48);
    ctx.lineTo(-22, 34);
    ctx.lineTo(-28, -14);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 2, 38, '#7354a6', '#331e57', '#140926'), INK_OUTLINE, 3.0);

    drawSpecularCrescent(ctx, -16, -26, 6, 16, -0.3, 0.55);
    // Sealed Sovereign Dread Eye & twin sentinel visor lenses
    drawGlowingCore(ctx, 0, -2, 16.5, '#ff2a78', '#ffb8dc', INK_OUTLINE);
    drawGlowingCore(ctx, -20, -28, 5.5, '#ff3b7c', '#ffd1e6', INK_OUTLINE);
    drawGlowingCore(ctx, 20, -28, 5.5, '#ff3b7c', '#ffd1e6', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_Boss4_form2') {
    // Dungeon 5 Final Boss Form 2: Unchained Dread Core — shattered floating obsidian plates + blazing rift wings!
    // Intense hyper-luminous dread aura behind shattered shell
    const aura = ctx.createRadialGradient(0, 0, 12, 0, 0, 78);
    aura.addColorStop(0, 'rgba(255, 82, 172, 0.72)');
    aura.addColorStop(0.5, 'rgba(143, 39, 214, 0.36)');
    aura.addColorStop(1, 'rgba(41, 9, 59, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 78, 0, Math.PI * 2);
    ctx.fill();

    // Jagged crackling crimson-cyan energy wings bursting outward
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 14, -22);
      ctx.lineTo(s * 54, -64);
      ctx.lineTo(s * 48, -24);
      ctx.lineTo(s * 80, -18);
      ctx.lineTo(s * 56, 12);
      ctx.lineTo(s * 74, 48);
      ctx.lineTo(s * 34, 34);
      ctx.lineTo(s * 16, 52);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 44, 0, 56, '#b8fcff', '#ff3b9a', '#630e5c'), INK_OUTLINE, 3.6);
    }

    // 4 fractured floating obsidian armor chunks blown outward from the core
    const shards: readonly [number, number, number][] = [
      [-46, -42, -0.45],
      [46, -42, 0.45],
      [-44, 44, -2.5],
      [44, 44, 2.5],
    ];
    for (const [sx, sy, rot] of shards) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(18, 4);
      ctx.lineTo(6, 18);
      ctx.lineTo(-16, 10);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 18, '#a675db', '#451d6e', '#1a072e'), INK_OUTLINE, 3.2);
      ctx.restore();
    }

    // Jagged unchained crown spikes & fractured core cradle
    ctx.beginPath();
    ctx.moveTo(0, -76);
    ctx.lineTo(14, -44);
    ctx.lineTo(36, -54);
    ctx.lineTo(28, -16);
    ctx.lineTo(42, 16);
    ctx.lineTo(16, 42);
    ctx.lineTo(0, 70);
    ctx.lineTo(-16, 42);
    ctx.lineTo(-42, 16);
    ctx.lineTo(-28, -16);
    ctx.lineTo(-36, -54);
    ctx.lineTo(-14, -44);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 62, '#ffbdf4', '#9e26b8', '#260738'), INK_OUTLINE, 4.2);

    // Crackling cyan energy rift veins radiating from core
    ctx.strokeStyle = '#8cf8ff';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
      ctx.lineTo(Math.cos(a + 0.14) * 34, Math.sin(a + 0.14) * 34);
      ctx.lineTo(Math.cos(a - 0.08) * 48, Math.sin(a - 0.08) * 48);
      ctx.stroke();
    }

    // Exposed hyper-luminous Unchained Dread Core
    drawGlowingCore(ctx, 0, 0, 21, '#ff175c', '#99fbff', INK_OUTLINE);
    drawGlowingCore(ctx, -18, -26, 5.2, '#7ef5ff', '#ffffff', INK_OUTLINE);
    drawGlowingCore(ctx, 18, -26, 5.2, '#7ef5ff', '#ffffff', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_BossTrueLast') {
    // Snow Peak True Final Boss: Primordial Astral Sovereign — transcendent celestial astrolabe & 8 crystal seraph blades
    // Soft celestial snow-gold radiance
    const halo = ctx.createRadialGradient(0, 0, 14, 0, 0, 80);
    halo.addColorStop(0, 'rgba(255, 246, 196, 0.72)');
    halo.addColorStop(0.55, 'rgba(130, 208, 255, 0.34)');
    halo.addColorStop(1, 'rgba(72, 128, 214, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 80, 0, Math.PI * 2);
    ctx.fill();

    // Outer golden astral astrolabe halo ring with crisp ink rim & star ticks
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.arc(0, 0, 64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffe57d';
    ctx.lineWidth = 4.6;
    ctx.stroke();

    // 8 sculpted pearlescent-ice & royal-azure seraph wing blades
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const major = i % 2 === 0;
      const tipR = major ? 78 : 66;
      const midW = major ? 15 : 11;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(midW, -tipR * 0.66);
      ctx.lineTo(0, -tipR);
      ctx.lineTo(-midW, -tipR * 0.66);
      ctx.closePath();
      drawInkPath(
        ctx,
        sunlitGradient(
          ctx,
          0,
          -tipR * 0.6,
          28,
          '#ffffff',
          major ? '#9ce0ff' : '#c9b3ff',
          major ? '#3a6db3' : '#58449c',
        ),
        INK_OUTLINE,
        3.2,
      );
      // Crisp sunlit left facet
      ctx.beginPath();
      ctx.moveTo(0, -tipR * 0.94);
      ctx.lineTo(-midW * 0.72, -tipR * 0.65);
      ctx.lineTo(0, -tipR * 0.42);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.fill();
      ctx.restore();
    }

    // Inner filigree golden ring
    ctx.strokeStyle = '#ffdf73';
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.stroke();

    // Luminous alabaster-white celestial sanctum chassis
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.bezierCurveTo(32, -30, 38, 12, 22, 34);
    ctx.quadraticCurveTo(0, 46, -22, 34);
    ctx.bezierCurveTo(-38, 12, -32, -30, 0, -40);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 42, '#ffffff', '#daf4ff', '#6da1d4'), INK_OUTLINE, 4.2);

    // 4 orbiting golden astral star glyphs
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const gx = Math.cos(a) * 51;
      const gy = Math.sin(a) * 51;
      ctx.beginPath();
      ctx.moveTo(gx, gy - 7);
      ctx.lineTo(gx + 5, gy);
      ctx.lineTo(gx, gy + 7);
      ctx.lineTo(gx - 5, gy);
      ctx.closePath();
      drawInkPath(ctx, '#fff39e', INK_OUTLINE, 2.2);
    }

    drawSpecularCrescent(ctx, -12, -16, 6, 12, -0.45, 0.8);
    // Radiant Primordial Golden-White Astral Core
    drawGlowingCore(ctx, 0, -2, 17, '#ffcf38', '#ffffff', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_MinibossScarabA') {
    // Temple 1: Solar Scarab Guardian (sun-gold elytra + emerald solar gem)
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 14, -44);
      ctx.bezierCurveTo(s * 42, -58, s * 36, -78, s * 10, -74);
      ctx.quadraticCurveTo(s * 22, -62, s * 8, -48);
      ctx.closePath();
      drawInkPath(ctx, '#fff0c2', INK_OUTLINE, 3.6);
      ctx.beginPath();
      ctx.moveTo(s * 6, -34);
      ctx.bezierCurveTo(s * 62, -26, s * 74, 24, s * 46, 56);
      ctx.quadraticCurveTo(s * 20, 62, s * 6, 44);
      ctx.closePath();
      drawInkPath(
        ctx,
        sunlitGradient(ctx, s * 32, 10, 50, '#fff4cc', '#f2b84b', '#995c1e'),
        INK_OUTLINE,
        4.0,
      );
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(s * 14, -12);
      ctx.quadraticCurveTo(s * 42, 0, s * 48, 30);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(0, -30, 32, 20, 0, 0, Math.PI * 2);
    drawInkPath(ctx, sunlitGradient(ctx, 0, -30, 28, '#fff7dc', '#f0ba59', '#9e5d1f'), INK_OUTLINE, 3.8);
    drawGlowingCore(ctx, 0, 8, 16, '#16b592', '#85ffdf', INK_OUTLINE);
    drawGlowingCore(ctx, -14, -36, 5.2, '#16b592', '#85ffdf', INK_OUTLINE);
    drawGlowingCore(ctx, 14, -36, 5.2, '#16b592', '#85ffdf', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_MinibossScarabB') {
    // Temple 2: Chrono Scarab Guardian — sleek turquoise & burnished-gold sundial scarab with crescent pincers
    // Sweeping crescent-moon pincers & golden chrono-ring halo behind thorax
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 7.2;
    ctx.beginPath();
    ctx.arc(0, 6, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#f2d072';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    for (const s of [-1, 1]) {
      // Elegant curved crescent-blade pincers
      ctx.beginPath();
      ctx.moveTo(s * 12, -40);
      ctx.bezierCurveTo(s * 46, -48, s * 54, -74, s * 18, -76);
      ctx.bezierCurveTo(s * 34, -66, s * 28, -52, s * 6, -46);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 28, -60, 24, '#e6fcff', '#6bc9d6', '#216780'), INK_OUTLINE, 3.4);

      // Swept elongated sundial wing elytra (teal-cerulean with gold clockwork rib)
      ctx.beginPath();
      ctx.moveTo(s * 8, -28);
      ctx.bezierCurveTo(s * 56, -34, s * 76, 4, s * 64, 48);
      ctx.bezierCurveTo(s * 44, 66, s * 18, 56, s * 8, 36);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 36, 10, 48, '#d4fbff', '#4cb0c9', '#1c5373'), INK_OUTLINE, 4.0);

      // Golden sundial arc inlay on wing
      ctx.strokeStyle = '#ffe58f';
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.arc(s * 10, 10, 36, s > 0 ? -0.75 : Math.PI - 0.9, s > 0 ? 0.9 : Math.PI + 0.75);
      ctx.stroke();
    }

    // Burnished gold hourglass thoracic collar
    ctx.beginPath();
    ctx.moveTo(-34, -34);
    ctx.lineTo(34, -34);
    ctx.lineTo(22, -12);
    ctx.lineTo(-22, -12);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, -24, 30, '#fff4cc', '#e8b351', '#8f551e'), INK_OUTLINE, 3.8);

    // Central sapphire-aqua Chrono Core + hourglass bezel
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(22, 10);
    ctx.lineTo(0, 44);
    ctx.lineTo(-22, 10);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 12, 28, '#fff4cc', '#d99e42', '#7a451a'), INK_OUTLINE, 3.2);
    drawGlowingCore(ctx, 0, 10, 14.5, '#1c8ce8', '#9cf5ff', INK_OUTLINE);
    drawGlowingCore(ctx, -16, -28, 4.8, '#26a8f5', '#b8f7ff', INK_OUTLINE);
    drawGlowingCore(ctx, 16, -28, 4.8, '#26a8f5', '#b8f7ff', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_MinibossScarabC') {
    // Temple 3: Aegis Scarab Guardian — broad imperial shield-plated scarab with triple horned crest & amethyst core
    // Triple-pronged imperial horned crown
    ctx.beginPath();
    ctx.moveTo(-24, -44);
    ctx.lineTo(-34, -74);
    ctx.lineTo(-12, -54);
    ctx.lineTo(0, -78);
    ctx.lineTo(12, -54);
    ctx.lineTo(34, -74);
    ctx.lineTo(24, -44);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, -60, 28, '#fff4cf', '#f0b248', '#8f4d1a'), INK_OUTLINE, 3.6);

    // Broad overlapping double-layered Aegis shield wing plates
    for (const s of [-1, 1]) {
      // Lower wide shield skirt
      ctx.beginPath();
      ctx.moveTo(s * 10, -26);
      ctx.lineTo(s * 72, -16);
      ctx.bezierCurveTo(s * 78, 22, s * 56, 58, s * 14, 62);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 42, 18, 52, '#f5d6ff', '#8f52ba', '#3b1963'), INK_OUTLINE, 4.2);

      // Upper golden armored Aegis shoulder buckler
      ctx.beginPath();
      ctx.moveTo(s * 8, -32);
      ctx.lineTo(s * 58, -22);
      ctx.lineTo(s * 52, 22);
      ctx.lineTo(s * 12, 30);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 34, 0, 38, '#fff4cc', '#e8a642', '#8f4d19'), INK_OUTLINE, 3.4);

      // Glowing emerald-teal guardian ward bar on shield plate
      drawGlowingCore(ctx, s * 36, 0, 6.2, '#22d1a8', '#a3ffeb', INK_OUTLINE);
    }

    // Armored imperial head & central amethyst shield-core
    ctx.beginPath();
    ctx.ellipse(0, -32, 34, 20, 0, 0, Math.PI * 2);
    drawInkPath(ctx, sunlitGradient(ctx, 0, -32, 32, '#fff5d6', '#eba846', '#944e1c'), INK_OUTLINE, 4.0);
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(26, 4);
    ctx.lineTo(18, 44);
    ctx.lineTo(0, 56);
    ctx.lineTo(-18, 44);
    ctx.lineTo(-26, 4);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 18, 34, '#e8c4ff', '#7d3eb0', '#311457'), INK_OUTLINE, 3.6);

    drawSpecularCrescent(ctx, -14, -36, 6, 4, -0.3, 0.7);
    drawGlowingCore(ctx, 0, 12, 16, '#a642ff', '#f0b8ff', INK_OUTLINE);
    drawGlowingCore(ctx, -15, -34, 5.2, '#22d1a8', '#a3ffeb', INK_OUTLINE);
    drawGlowingCore(ctx, 15, -34, 5.2, '#22d1a8', '#a3ffeb', INK_OUTLINE);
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

  if (key === 'boss_MinibossSheller') {
    // Beach Miniboss: Tide Sheller — giant armored coral-nautilus hermit king with serrated pincers & sea-pearl studs
    // Armored crab walking legs poking beneath shell
    for (const s of [-1, 1]) {
      for (const ly of [-8, 14, 34]) {
        ctx.beginPath();
        ctx.moveTo(s * 42, ly);
        ctx.quadraticCurveTo(s * 68, ly - 4, s * 74, ly + 12);
        ctx.strokeStyle = INK_OUTLINE;
        ctx.lineWidth = 8.5;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.strokeStyle = '#cf654c';
        ctx.lineWidth = 3.8;
        ctx.stroke();
      }
      // Giant serrated coral-and-cream pincer claws sweeping forward
      ctx.beginPath();
      ctx.moveTo(s * 24, -36);
      ctx.bezierCurveTo(s * 66, -42, s * 64, -74, s * 32, -76);
      ctx.lineTo(s * 34, -56);
      ctx.lineTo(s * 20, -68);
      ctx.quadraticCurveTo(s * 14, -50, s * 24, -36);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 40, -56, 28, '#ffead4', '#e37759', '#822e2b'), INK_OUTLINE, 3.8);
    }

    // Recessed dark armored face brow peeking out from front of shell
    ctx.beginPath();
    ctx.ellipse(0, -34, 34, 20, 0, 0, Math.PI * 2);
    drawInkPath(ctx, '#381d3d', INK_OUTLINE, 3.8);

    // Massive whorled spiral terracotta-and-violet nautilus shell dome
    ctx.beginPath();
    ctx.ellipse(0, 12, 62, 56, 0, 0, Math.PI * 2);
    drawInkPath(ctx, sunlitGradient(ctx, -8, 6, 62, '#fae2c3', '#c96f53', '#52243b'), INK_OUTLINE, 4.4);

    // Sculpted spiral rib bands
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.arc(0, 14, 44, 0.15, Math.PI * 1.55);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(2, 14, 26, 0.45, Math.PI * 1.82);
    ctx.stroke();

    // Seafoam barnacle & glowing tide-pearl studs along ridge
    for (const [px, py] of [
      [-34, 2],
      [34, 6],
      [-20, 42],
      [22, 40],
      [0, 14],
    ]) {
      drawGlowingCore(ctx, px, py, px === 0 ? 9.5 : 5.0, '#26d4b8', '#b8fff3', INK_OUTLINE);
    }
    drawSpecularCrescent(ctx, -24, -10, 10, 18, -0.5, 0.55);
    // Twin luminous aqua tide-eyes under brow
    drawGlowingCore(ctx, -15, -38, 6.8, '#3bf0d8', '#d9fff9', INK_OUTLINE);
    drawGlowingCore(ctx, 15, -38, 6.8, '#3bf0d8', '#d9fff9', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_MinibossBlober') {
    // Cave Miniboss: Cavern Blober — enormous glossy translucent amethyst-periwinkle jelly sovereign with suspended crystals
    // Undulating glossy slime aura & trailing gel droplets
    for (const [dx, dy, dr] of [
      [-64, 34, 10],
      [66, 26, 11],
      [-46, 58, 9],
      [48, 56, 8.5],
      [0, 68, 9.5],
    ]) {
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, dx, dy, dr, '#e6f5ff', '#7d7ee6', '#382a7a'), INK_OUTLINE, 3.0);
    }

    // Lush multi-lobed organic gelatinous slime silhouette
    ctx.beginPath();
    ctx.moveTo(0, -68);
    ctx.bezierCurveTo(38, -70, 64, -40, 70, -4);
    ctx.bezierCurveTo(76, 32, 56, 62, 26, 62);
    ctx.bezierCurveTo(10, 68, -10, 68, -26, 62);
    ctx.bezierCurveTo(-56, 62, -76, 32, -70, -4);
    ctx.bezierCurveTo(-64, -40, -38, -70, 0, -68);
    ctx.closePath();

    const slimeGrad = ctx.createRadialGradient(-18, -26, 10, 0, 4, 76);
    slimeGrad.addColorStop(0, '#eefaff');
    slimeGrad.addColorStop(0.32, '#99b8ff');
    slimeGrad.addColorStop(0.72, '#695cd4');
    slimeGrad.addColorStop(1, '#2f1e6b');
    drawInkPath(ctx, slimeGrad, INK_OUTLINE, 4.4);

    // Suspended glowing cavern crystal shards & translucent bubbles inside the jelly
    drawFacetedCrystalCluster(ctx, -34, 20, 0.36, '#ffd6ff', '#c95ce6', '#541a82', '#f2a6ff', [
      { dx: 0, dy: 0, rot: -0.45, w: 30, h: 52 },
    ]);
    drawFacetedCrystalCluster(ctx, 36, 16, 0.34, '#d9ffff', '#4cd6f0', '#1c5d99', '#9ef7ff', [
      { dx: 0, dy: 0, rot: 0.42, w: 28, h: 48 },
    ]);
    for (const [bx, by, br] of [
      [-18, -42, 8.5],
      [28, -32, 6.5],
      [12, 42, 7.5],
      [-28, 40, 5.5],
    ]) {
      ctx.fillStyle = 'rgba(232, 250, 255, 0.48)';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bold wet glossy specular crescents
    drawSpecularCrescent(ctx, -28, -32, 13, 21, -0.52, 0.84);
    drawSpecularCrescent(ctx, 22, -40, 6, 10, 0.4, 0.58);

    // 3 expressive wide luminous cavern-slime eyes
    drawGlowingCore(ctx, -24, -10, 10.5, '#ff47d4', '#b8fbff', INK_OUTLINE);
    drawGlowingCore(ctx, 24, -10, 10.5, '#ff47d4', '#b8fbff', INK_OUTLINE);
    drawGlowingCore(ctx, 0, 16, 12.0, '#ff47d4', '#fff0ff', INK_OUTLINE);
    ctx.restore();
    return;
  }

  if (key === 'boss_MinibossDarkerA') {
    // Dungeon 5 Miniboss A: Umbral Sentinel Alpha — cloaked twin-scythe abyssal wraith guardian
    // Swirling dark plum mist halo
    const mist = ctx.createRadialGradient(0, 0, 14, 0, 0, 74);
    mist.addColorStop(0, 'rgba(180, 66, 219, 0.42)');
    mist.addColorStop(1, 'rgba(32, 19, 56, 0)');
    ctx.fillStyle = mist;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.fill();

    // Sweeping jagged shadow-cloak cape wings & forward crescent scythes
    for (const s of [-1, 1]) {
      // Tattered shadow cape wing
      ctx.beginPath();
      ctx.moveTo(s * 16, -34);
      ctx.bezierCurveTo(s * 68, -42, s * 80, 12, s * 62, 58);
      ctx.lineTo(s * 42, 40);
      ctx.lineTo(s * 30, 64);
      ctx.lineTo(s * 14, 24);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 44, 10, 56, '#876cb8', '#3c2566', '#160a29'), INK_OUTLINE, 4.0);

      // Curved obsidian crimson-edged scythe arm reaching forward
      ctx.beginPath();
      ctx.moveTo(s * 24, -22);
      ctx.bezierCurveTo(s * 66, -42, s * 58, -74, s * 16, -74);
      ctx.quadraticCurveTo(s * 38, -58, s * 16, -34);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, s * 36, -50, 30, '#ffb8d0', '#a63368', '#360d2b'), INK_OUTLINE, 3.6);
    }

    // Pointed horned abyssal cowl & tapered phantom robe torso
    ctx.beginPath();
    ctx.moveTo(0, -68);
    ctx.lineTo(30, -24);
    ctx.lineTo(24, 44);
    ctx.lineTo(0, 70);
    ctx.lineTo(-24, 44);
    ctx.lineTo(-30, -24);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 60, '#b59ee6', '#4d337d', '#1c0f33'), INK_OUTLINE, 4.2);

    // Shadowed hood visor cavern & piercing crimson cyclops eye
    ctx.beginPath();
    ctx.ellipse(0, -16, 20, 18, 0, 0, Math.PI * 2);
    drawInkPath(ctx, '#140821', INK_OUTLINE, 2.8);
    drawGlowingCore(ctx, 0, -16, 13.5, '#ff265e', '#ffc2d6', INK_OUTLINE);
    drawSpecularCrescent(ctx, -12, -38, 4.5, 10, -0.35, 0.55);
    ctx.restore();
    return;
  }

  // boss_MinibossDarkerB (and safe default): Umbral Sentinel Beta — split-crown indigo void-prism wraith with twin orbiting lanterns
  const betaAura = ctx.createRadialGradient(0, 0, 12, 0, 0, 74);
  betaAura.addColorStop(0, 'rgba(116, 186, 255, 0.42)');
  betaAura.addColorStop(1, 'rgba(24, 26, 61, 0)');
  ctx.fillStyle = betaAura;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.fill();

  for (const s of [-1, 1]) {
    // Forked twin astral-lance wingblades
    ctx.beginPath();
    ctx.moveTo(s * 18, -32);
    ctx.lineTo(s * 76, -46);
    ctx.lineTo(s * 62, 6);
    ctx.lineTo(s * 74, 46);
    ctx.lineTo(s * 30, 32);
    ctx.lineTo(s * 16, 14);
    ctx.closePath();
    drawInkPath(ctx, sunlitGradient(ctx, s * 46, 0, 56, '#9ec0f2', '#3f478f', '#151738'), INK_OUTLINE, 4.0);

    // Floating orbiting void lantern orb flanking shoulder
    ctx.beginPath();
    ctx.arc(s * 56, -16, 12, 0, Math.PI * 2);
    drawInkPath(ctx, '#201e4a', INK_OUTLINE, 3.0);
    drawGlowingCore(ctx, s * 56, -16, 7.2, '#b04cff', '#99f5ff', INK_OUTLINE);
  }

  // Split twin-spire indigo obsidian prism chassis
  ctx.beginPath();
  ctx.moveTo(-26, -48);
  ctx.lineTo(-16, -76);
  ctx.lineTo(-4, -44);
  ctx.lineTo(4, -44);
  ctx.lineTo(16, -76);
  ctx.lineTo(26, -48);
  ctx.lineTo(34, 4);
  ctx.lineTo(18, 54);
  ctx.lineTo(0, 70);
  ctx.lineTo(-18, 54);
  ctx.lineTo(-34, 4);
  ctx.closePath();
  drawInkPath(ctx, sunlitGradient(ctx, 0, 0, 62, '#c7ddff', '#4b55a1', '#181a40'), INK_OUTLINE, 4.2);

  // Split-diamond electric violet-cyan prism core
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(19, -4);
  ctx.lineTo(0, 32);
  ctx.lineTo(-19, -4);
  ctx.closePath();
  drawInkPath(ctx, sunlitGradient(ctx, 0, -2, 26, '#d9ffff', '#a65cff', '#3d1c7a'), INK_OUTLINE, 3.0);
  drawGlowingCore(ctx, 0, -4, 12.5, '#b84dff', '#a3f8ff', INK_OUTLINE);
  drawSpecularCrescent(ctx, -14, -22, 4.5, 11, -0.3, 0.62);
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

    case 'prop_snow_pine': {
      // Alpine storybook snow-laden evergreen pine with 3 scalloped frosted tiers
      ctx.beginPath();
      ctx.roundRect(cx - 12, cy + 38, 24, 30, 5);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 52, 22, '#a67652', '#704731', '#3b2017'), INK_OUTLINE, 3.4);

      const tiers: readonly { y: number; halfW: number; h: number }[] = [
        { y: cy + 36, halfW: 52, h: 48 },
        { y: cy + 6, halfW: 43, h: 44 },
        { y: cy - 22, halfW: 32, h: 46 },
      ];
      for (const tier of tiers) {
        // Evergreen bough tier
        ctx.beginPath();
        ctx.moveTo(cx, tier.y - tier.h);
        ctx.bezierCurveTo(cx + tier.halfW * 0.58, tier.y - tier.h * 0.45, cx + tier.halfW, tier.y - 8, cx + tier.halfW, tier.y);
        ctx.quadraticCurveTo(cx + tier.halfW * 0.48, tier.y + 12, cx, tier.y + 6);
        ctx.quadraticCurveTo(cx - tier.halfW * 0.48, tier.y + 12, cx - tier.halfW, tier.y);
        ctx.bezierCurveTo(cx - tier.halfW, tier.y - 8, cx - tier.halfW * 0.58, tier.y - tier.h * 0.45, cx, tier.y - tier.h);
        ctx.closePath();
        drawInkPath(ctx, sunlitGradient(ctx, cx, tier.y - tier.h * 0.4, tier.halfW, '#8fd1c8', '#488d94', '#244d5c'), INK_OUTLINE, 3.8);

        // Thick sunlit cream-white snow cap draped over upper boughs
        ctx.beginPath();
        ctx.moveTo(cx, tier.y - tier.h + 1);
        ctx.bezierCurveTo(cx + tier.halfW * 0.45, tier.y - tier.h * 0.55, cx + tier.halfW * 0.82, tier.y - 16, cx + tier.halfW * 0.82, tier.y - 10);
        ctx.quadraticCurveTo(cx + tier.halfW * 0.35, tier.y - 2, cx, tier.y - 10);
        ctx.quadraticCurveTo(cx - tier.halfW * 0.35, tier.y - 2, cx - tier.halfW * 0.82, tier.y - 10);
        ctx.bezierCurveTo(cx - tier.halfW * 0.82, tier.y - 16, cx - tier.halfW * 0.45, tier.y - tier.h * 0.55, cx, tier.y - tier.h + 1);
        ctx.closePath();
        drawInkPath(ctx, sunlitGradient(ctx, cx, tier.y - tier.h * 0.5, tier.halfW * 0.7, '#ffffff', '#e6f4fc', '#aecde6'), INK_OUTLINE, 2.4);
      }
      drawSpecularCrescent(ctx, cx - 10, cy - 42, 4.5, 9, -0.35, 0.78);
      break;
    }

    case 'prop_ice_crystal': {
      // Glacial frost spire cluster with arctic cyan-white specular facets & cold mist halo
      drawFacetedCrystalCluster(ctx, cx, cy + 6, 1.12, '#ffffff', '#8fe6ff', '#2c6fa8', '#c7f7ff', [
        { dx: -22, dy: 12, rot: -0.36, w: 24, h: 58 },
        { dx: 22, dy: 10, rot: 0.32, w: 22, h: 52 },
        { dx: -6, dy: -6, rot: -0.06, w: 34, h: 86 },
        { dx: 10, dy: 18, rot: 0.18, w: 18, h: 38 },
      ]);
      break;
    }

    case 'prop_desert_obelisk': {
      // Sun-baked carved sandstone obelisk with gilded sun-glyph inlay & stepped plinth
      ctx.beginPath();
      ctx.roundRect(cx - 34, cy + 44, 68, 22, 6);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 54, 36, '#f5d89e', '#c98c4d', '#7d4425'), INK_OUTLINE, 3.8);
      // Tapered sandstone obelisk shaft + pyramidion tip
      ctx.beginPath();
      ctx.moveTo(cx, cy - 68);
      ctx.lineTo(cx + 22, cy - 38);
      ctx.lineTo(cx + 27, cy + 46);
      ctx.lineTo(cx - 27, cy + 46);
      ctx.lineTo(cx - 22, cy - 38);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 56, '#fce6b3', '#d99852', '#8a4c28'), INK_OUTLINE, 4.0);
      // Sunlit pyramidion cap facet
      ctx.beginPath();
      ctx.moveTo(cx, cy - 68);
      ctx.lineTo(cx + 22, cy - 38);
      ctx.lineTo(cx, cy - 32);
      ctx.lineTo(cx - 22, cy - 38);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy - 50, 22, '#fff5cc', '#f0b848', '#a66220'), INK_OUTLINE, 2.8);
      // Center ridge & carved golden hieroglyph sun-dial bars
      ctx.strokeStyle = hexToRgbaCss(INK_OUTLINE, 0.45);
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 32);
      ctx.lineTo(cx, cy + 42);
      ctx.stroke();
      ctx.strokeStyle = '#ffdf78';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      for (const gy of [-14, 4, 22]) {
        ctx.beginPath();
        ctx.moveTo(cx - 12, cy + gy);
        ctx.lineTo(cx + 12, cy + gy);
        ctx.stroke();
      }
      drawGlowingCore(ctx, cx, cy - 22, 5.5, '#ffad26', '#fff299', INK_OUTLINE);
      break;
    }

    case 'prop_cactus': {
      // Plump storybook ribbed saguaro cactus with sunlit jade-lime highlights & coral desert blossom
      // Left and right curved arms
      ctx.beginPath();
      ctx.moveTo(cx - 14, cy + 6);
      ctx.quadraticCurveTo(cx - 38, cy + 6, cx - 36, cy - 22);
      ctx.arc(cx - 28, cy - 22, 8, Math.PI, 0);
      ctx.quadraticCurveTo(cx - 20, cy - 6, cx - 12, cy - 8);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx - 28, cy - 8, 22, '#a8e36d', '#5aa64b', '#2b6133'), INK_OUTLINE, 3.6);

      ctx.beginPath();
      ctx.moveTo(cx + 14, cy + 16);
      ctx.quadraticCurveTo(cx + 38, cy + 16, cx + 36, cy - 10);
      ctx.arc(cx + 28, cy - 10, 8, 0, Math.PI, true);
      ctx.quadraticCurveTo(cx + 20, cy + 4, cx + 12, cy + 2);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx + 28, cy + 4, 22, '#9cd966', '#4e9643', '#27592f'), INK_OUTLINE, 3.6);

      // Main ribbed vertical saguaro trunk
      ctx.beginPath();
      ctx.roundRect(cx - 17, cy - 48, 34, 102, 17);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 44, '#b5eb78', '#5eab4c', '#2b6333'), INK_OUTLINE, 3.8);
      // Soft vertical gouache ribs
      ctx.strokeStyle = hexToRgbaCss('#24542d', 0.55);
      ctx.lineWidth = 2.0;
      for (const rx of [-6, 6]) {
        ctx.beginPath();
        ctx.moveTo(cx + rx, cy - 38);
        ctx.lineTo(cx + rx, cy + 44);
        ctx.stroke();
      }
      drawSpecularCrescent(ctx, cx - 7, cy - 24, 3.5, 14, -0.1, 0.58);
      // Vibrant coral-pink desert crown blossom
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 7, cy - 50 + Math.sin(a) * 5.5, 5.5, 0, Math.PI * 2);
        drawInkPath(ctx, '#ff738f', INK_OUTLINE, 2.0);
      }
      ctx.beginPath();
      ctx.arc(cx, cy - 50, 4.5, 0, Math.PI * 2);
      drawInkPath(ctx, '#ffe266', INK_OUTLINE, 1.8);
      break;
    }

    case 'prop_coral_pillar': {
      // Sunken City sea-stone column encrusted with peach-pink branching coral fans & seafoam algae
      ctx.beginPath();
      ctx.roundRect(cx - 32, cy + 42, 64, 20, 7);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 52, 32, '#a8d9cc', '#609991', '#2e595c'), INK_OUTLINE, 3.6);
      ctx.beginPath();
      ctx.roundRect(cx - 22, cy - 42, 44, 88, 8);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 42, '#c2e6d9', '#6ca89e', '#326166'), INK_OUTLINE, 3.8);
      // Branching storybook coral fans clinging to the stone
      for (const [bx, by, s] of [
        [-22, -16, -1],
        [20, 8, 1],
        [-10, -48, -1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(cx + bx, cy + by + 10);
        ctx.quadraticCurveTo(cx + bx + s * 22, cy + by - 2, cx + bx + s * 20, cy + by - 20);
        ctx.quadraticCurveTo(cx + bx + s * 10, cy + by - 14, cx + bx + s * 6, cy + by - 24);
        ctx.quadraticCurveTo(cx + bx - s * 4, cy + by - 10, cx + bx, cy + by + 10);
        ctx.closePath();
        drawInkPath(ctx, sunlitGradient(ctx, cx + bx + s * 8, cy + by - 8, 18, '#ffc7c2', '#f2727d', '#9e3148'), INK_OUTLINE, 2.8);
      }
      drawGlowingCore(ctx, cx, cy - 12, 6.2, '#42ebd0', '#c7fff6', INK_OUTLINE);
      drawSpecularCrescent(ctx, cx - 10, cy - 22, 4, 12, -0.15, 0.55);
      break;
    }

    case 'prop_scrap_gear': {
      // Junkyard heavy rusted iron & burnished brass cogwheel with bolted spokes
      const teeth = 10;
      const rOuter = 54;
      const rInner = 42;
      ctx.beginPath();
      for (let i = 0; i < teeth; i++) {
        const a0 = (i / teeth) * Math.PI * 2;
        const a1 = ((i + 0.35) / teeth) * Math.PI * 2;
        const a2 = ((i + 0.5) / teeth) * Math.PI * 2;
        const a3 = ((i + 0.85) / teeth) * Math.PI * 2;
        if (i === 0) ctx.moveTo(cx + Math.cos(a0) * rInner, cy + Math.sin(a0) * rInner);
        ctx.lineTo(cx + Math.cos(a0) * rOuter, cy + Math.sin(a0) * rOuter);
        ctx.lineTo(cx + Math.cos(a1) * rOuter, cy + Math.sin(a1) * rOuter);
        ctx.lineTo(cx + Math.cos(a2) * rInner, cy + Math.sin(a2) * rInner);
        ctx.lineTo(cx + Math.cos(a3) * rInner, cy + Math.sin(a3) * rInner);
      }
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 54, '#e3b27d', '#a66544', '#522c23'), INK_OUTLINE, 3.8);

      // Recessed center ring & 4 heavy spokes
      ctx.beginPath();
      ctx.arc(cx, cy, 29, 0, Math.PI * 2);
      drawInkPath(ctx, '#422520', INK_OUTLINE, 3.0);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        ctx.strokeStyle = INK_OUTLINE;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * 29, cy + Math.sin(a) * 29);
        ctx.stroke();
        ctx.strokeStyle = '#c48354';
        ctx.lineWidth = 5;
        ctx.stroke();
      }
      // Brass center axle hub + bolts
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 14, '#f5d293', '#bf7c43', '#663822'), INK_OUTLINE, 3.2);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 36, cy + Math.sin(a) * 36, 3.4, 0, Math.PI * 2);
        drawInkPath(ctx, '#f7dca6', INK_OUTLINE, 1.6);
      }
      drawSpecularCrescent(ctx, cx - 18, cy - 22, 8, 4, -0.5, 0.55);
      break;
    }

    case 'prop_swamp_lantern': {
      // Mossy crooked swamp-wood post hanging a glowing willow-wisp glass lantern
      // Ambient swamp-firefly lantern glow
      const glow = ctx.createRadialGradient(cx + 14, cy - 6, 4, cx + 14, cy - 6, 42);
      glow.addColorStop(0, 'rgba(184, 255, 130, 0.65)');
      glow.addColorStop(0.5, 'rgba(104, 224, 128, 0.25)');
      glow.addColorStop(1, 'rgba(104, 224, 128, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx + 14, cy - 6, 42, 0, Math.PI * 2);
      ctx.fill();

      // Crooked gnarled wooden shepherd hook post
      ctx.beginPath();
      ctx.moveTo(cx - 14, cy + 62);
      ctx.bezierCurveTo(cx - 18, cy + 10, cx - 22, cy - 48, cx - 6, cy - 58);
      ctx.quadraticCurveTo(cx + 12, cy - 66, cx + 18, cy - 46);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = '#7d573c';
      ctx.lineWidth = 7.5;
      ctx.stroke();

      // Hanging chain & wrought-iron lantern cap
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cx + 14, cy - 44);
      ctx.lineTo(cx + 14, cy - 26);
      ctx.stroke();

      // Glowing glass lantern cage
      ctx.beginPath();
      ctx.roundRect(cx, cy - 22, 28, 34, 9);
      drawInkPath(ctx, sunlitGradient(ctx, cx + 14, cy - 5, 22, '#f7ffbd', '#94eb68', '#2c8556'), INK_OUTLINE, 3.4);
      drawGlowingCore(ctx, cx + 14, cy - 6, 7.5, '#c4ff59', '#ffffff', INK_OUTLINE);
      // Lantern iron hood & base
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy - 20);
      ctx.lineTo(cx + 14, cy - 32);
      ctx.lineTo(cx + 32, cy - 20);
      ctx.closePath();
      drawInkPath(ctx, '#474f52', INK_OUTLINE, 3.0);
      ctx.beginPath();
      ctx.roundRect(cx - 2, cy + 10, 32, 8, 3);
      drawInkPath(ctx, '#474f52', INK_OUTLINE, 2.8);
      // Moss tuft at base of post
      ctx.beginPath();
      ctx.ellipse(cx - 14, cy + 58, 20, 9, 0, 0, Math.PI * 2);
      drawInkPath(ctx, '#689e47', INK_OUTLINE, 2.8);
      break;
    }

    case 'prop_obsidian_monolith': {
      // Towering faceted Abyss/Dungeon5 volcanic obsidian monolith etched with pulsing magenta-violet runes
      const aura = ctx.createRadialGradient(cx, cy - 6, 8, cx, cy - 6, 56);
      aura.addColorStop(0, 'rgba(196, 82, 255, 0.42)');
      aura.addColorStop(1, 'rgba(72, 24, 112, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy - 6, 56, 0, Math.PI * 2);
      ctx.fill();

      // Stepped volcanic plinth
      ctx.beginPath();
      ctx.ellipse(cx, cy + 56, 38, 16, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 56, 36, '#69538c', '#372454', '#160b26'), INK_OUTLINE, 3.8);

      // Tall jagged faceted obsidian slab
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy - 72);
      ctx.lineTo(cx + 28, cy - 36);
      ctx.lineTo(cx + 32, cy + 52);
      ctx.lineTo(cx - 30, cy + 52);
      ctx.lineTo(cx - 34, cy - 24);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 62, '#8d6eb8', '#422a66', '#160a29'), INK_OUTLINE, 4.2);

      // Sunlit left bevel facet
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy - 68);
      ctx.lineTo(cx - 31, cy - 23);
      ctx.lineTo(cx - 28, cy + 48);
      ctx.lineTo(cx - 6, cy + 48);
      ctx.closePath();
      ctx.fillStyle = 'rgba(204, 179, 255, 0.22)';
      ctx.fill();

      // Glowing magenta-violet vertical abyssal rune sigil
      ctx.strokeStyle = '#e078ff';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 42);
      ctx.lineTo(cx + 12, cy - 22);
      ctx.lineTo(cx, cy - 2);
      ctx.lineTo(cx - 12, cy - 22);
      ctx.closePath();
      ctx.moveTo(cx, cy - 2);
      ctx.lineTo(cx, cy + 34);
      ctx.moveTo(cx - 11, cy + 16);
      ctx.lineTo(cx + 11, cy + 16);
      ctx.stroke();
      drawGlowingCore(ctx, cx, cy - 22, 6.2, '#d93dff', '#ffd1ff', INK_OUTLINE);
      break;
    }

    case 'prop_void_rift': {
      // Swirling dimensional Void fissure with dark plum abyss center, magenta arcs & floating shards
      const outer = ctx.createRadialGradient(cx, cy, 8, cx, cy, 68);
      outer.addColorStop(0, '#120624');
      outer.addColorStop(0.32, '#4a177a');
      outer.addColorStop(0.62, '#b83df2');
      outer.addColorStop(0.86, 'rgba(130, 62, 232, 0.25)');
      outer.addColorStop(1, 'rgba(42, 16, 82, 0)');
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.arc(cx, cy, 68, 0, Math.PI * 2);
      ctx.fill();

      // Jagged dimensional tear silhouette
      ctx.beginPath();
      ctx.moveTo(cx, cy - 58);
      ctx.bezierCurveTo(cx + 26, cy - 28, cx + 32, cy + 28, cx, cy + 58);
      ctx.bezierCurveTo(cx - 32, cy + 28, cx - 26, cy - 28, cx, cy - 58);
      ctx.closePath();
      drawInkPath(ctx, '#160729', '#e58cff', 3.4);

      // Swirling lavender-cyan rift arcs
      for (let i = 0; i < 4; i++) {
        const baseA = (i / 4) * Math.PI * 2;
        ctx.strokeStyle = i % 2 === 0 ? '#f0a6ff' : '#85e8ff';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        for (let t = 0; t <= 18; t++) {
          const f = t / 18;
          const a = baseA + f * Math.PI * 1.45;
          const r = 10 + f * 44;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (t === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      // Orbiting fractured void chips
      for (const [vx, vy] of [
        [-42, -26],
        [44, -18],
        [-38, 32],
        [36, 36],
      ]) {
        ctx.beginPath();
        ctx.moveTo(cx + vx, cy + vy - 7);
        ctx.lineTo(cx + vx + 7, cy + vy + 2);
        ctx.lineTo(cx + vx - 2, cy + vy + 8);
        ctx.lineTo(cx + vx - 7, cy + vy);
        ctx.closePath();
        drawInkPath(ctx, '#7b40b8', INK_OUTLINE, 2.2);
      }
      drawGlowingCore(ctx, cx, cy, 8.5, '#ff47d4', '#d4faff', INK_OUTLINE);
      break;
    }

    case 'prop_race_gate': {
      // Celebratory storybook Race checkpoint archway with twin brass-teal pylons, fluttering pennants & speed chevron
      // Glowing cyan-gold finish-line beam across threshold
      const beam = ctx.createLinearGradient(cx - 56, cy, cx + 56, cy);
      beam.addColorStop(0, 'rgba(92, 232, 241, 0.12)');
      beam.addColorStop(0.5, 'rgba(255, 224, 102, 0.55)');
      beam.addColorStop(1, 'rgba(92, 232, 241, 0.12)');
      ctx.fillStyle = beam;
      ctx.fillRect(cx - 54, cy - 18, 108, 42);

      // Overhead arched racing banner ribbon
      ctx.beginPath();
      ctx.moveTo(cx - 58, cy - 26);
      ctx.quadraticCurveTo(cx, cy - 64, cx + 58, cy - 26);
      ctx.lineTo(cx + 58, cy - 8);
      ctx.quadraticCurveTo(cx, cy - 44, cx - 58, cy - 8);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy - 36, 56, '#fff4bd', '#f5b83d', '#ba6620'), INK_OUTLINE, 3.6);

      // Crisp speed chevrons painted on banner
      ctx.strokeStyle = '#189e94';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const ox of [-18, 0, 18]) {
        ctx.beginPath();
        ctx.moveTo(cx + ox - 5, cy - 36);
        ctx.lineTo(cx + ox + 4, cy - 29);
        ctx.lineTo(cx + ox - 5, cy - 22);
        ctx.stroke();
      }

      // Twin side pylons + fluttering teal pennants
      for (const s of [-1, 1]) {
        const px = cx + s * 58;
        ctx.beginPath();
        ctx.roundRect(px - 14, cy - 32, 28, 86, 8);
        drawInkPath(ctx, sunlitGradient(ctx, px, cy + 10, 38, '#f5ebd0', '#d1b588', '#7d6245'), INK_OUTLINE, 3.8);
        // Fluttering pennant flag
        ctx.beginPath();
        ctx.moveTo(px, cy - 58);
        ctx.lineTo(px + s * 22, cy - 48);
        ctx.lineTo(px, cy - 36);
        ctx.closePath();
        drawInkPath(ctx, '#30c7a3', INK_OUTLINE, 2.6);
        drawGlowingCore(ctx, px, cy - 26, 7.2, '#2cd4c2', '#c7fff6', INK_OUTLINE);
      }
      break;
    }

    case 'prop_race_torch': {
      // Carved brass-and-stone race brazier torch crowned with vibrant sunlit orange-gold flame plume
      const halo = ctx.createRadialGradient(cx, cy - 26, 4, cx, cy - 26, 40);
      halo.addColorStop(0, 'rgba(255, 198, 72, 0.72)');
      halo.addColorStop(0.55, 'rgba(255, 108, 38, 0.25)');
      halo.addColorStop(1, 'rgba(255, 108, 38, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy - 26, 40, 0, Math.PI * 2);
      ctx.fill();

      // Stone pedestal & flared brass brazier bowl
      ctx.beginPath();
      ctx.roundRect(cx - 22, cy + 36, 44, 22, 6);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 46, 24, '#d9c7a8', '#9c866d', '#54463d'), INK_OUTLINE, 3.4);
      ctx.beginPath();
      ctx.roundRect(cx - 12, cy + 6, 24, 34, 4);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 22, 20, '#e6cc9e', '#ab8a5b', '#5e452e'), INK_OUTLINE, 3.4);
      ctx.beginPath();
      ctx.moveTo(cx - 28, cy - 8);
      ctx.lineTo(cx + 28, cy - 8);
      ctx.lineTo(cx + 18, cy + 12);
      ctx.lineTo(cx - 18, cy + 12);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 2, 24, '#fae09e', '#cf8638', '#753d1c'), INK_OUTLINE, 3.6);

      // Painterly sculpted flame tongue
      ctx.beginPath();
      ctx.moveTo(cx, cy - 60);
      ctx.bezierCurveTo(cx + 22, cy - 36, cx + 26, cy - 12, cx + 14, cy - 6);
      ctx.quadraticCurveTo(cx, cy + 2, cx - 14, cy - 6);
      ctx.bezierCurveTo(cx - 26, cy - 12, cx - 22, cy - 36, cx, cy - 60);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy - 30, 28, '#fff8bf', '#ff9b2e', '#d93a1e'), INK_OUTLINE, 3.2);
      ctx.beginPath();
      ctx.moveTo(cx, cy - 42);
      ctx.bezierCurveTo(cx + 10, cy - 26, cx + 10, cy - 12, cx, cy - 10);
      ctx.bezierCurveTo(cx - 10, cy - 12, cx - 10, cy - 26, cx, cy - 42);
      ctx.closePath();
      ctx.fillStyle = '#fffef0';
      ctx.fill();
      break;
    }

    case 'prop_arena_pedestal': {
      // CaveArena carved dark-basalt & gold gladiator trophy pedestal with laurel relief & battle crest
      ctx.beginPath();
      ctx.ellipse(cx, cy + 44, 48, 18, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 44, 46, '#9c867e', '#5e4c49', '#2b2022'), INK_OUTLINE, 4.0);
      // Tapered basalt altar body
      ctx.beginPath();
      ctx.moveTo(cx - 34, cy - 28);
      ctx.lineTo(cx + 34, cy - 28);
      ctx.lineTo(cx + 42, cy + 42);
      ctx.lineTo(cx - 42, cy + 42);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 8, 44, '#b39a8e', '#6e5752', '#362628'), INK_OUTLINE, 4.0);
      // Gilded top crown slab
      ctx.beginPath();
      ctx.roundRect(cx - 44, cy - 46, 88, 22, 8);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy - 35, 42, '#fff0b8', '#e3a642', '#8a4c1d'), INK_OUTLINE, 3.8);
      // Golden laurel ring & crimson arena emblem on front face
      ctx.strokeStyle = '#ffdb78';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(cx, cy + 8, 19, 0.25, Math.PI - 0.25);
      ctx.stroke();
      drawGlowingCore(ctx, cx, cy + 6, 9.5, '#ff4757', '#ffe285', INK_OUTLINE);
      drawSpecularCrescent(ctx, cx - 22, cy - 38, 12, 3.5, -0.1, 0.65);
      break;
    }

    case 'prop_medal_hitless': {
      // Radiant winged golden-rose Hitless Arena Medal (perfect clear trophy crest)
      const glow = ctx.createRadialGradient(cx, cy, 6, cx, cy, 46);
      glow.addColorStop(0, 'rgba(255, 232, 118, 0.72)');
      glow.addColorStop(0.6, 'rgba(255, 130, 165, 0.24)');
      glow.addColorStop(1, 'rgba(255, 130, 165, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 46, 0, Math.PI * 2);
      ctx.fill();

      // Twin sculpted golden wings flanking the medal
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + s * 14, cy - 8);
        ctx.bezierCurveTo(cx + s * 42, cy - 26, cx + s * 48, cy + 2, cx + s * 34, cy + 20);
        ctx.quadraticCurveTo(cx + s * 22, cy + 16, cx + s * 14, cy + 12);
        ctx.closePath();
        drawInkPath(ctx, sunlitGradient(ctx, cx + s * 28, cy, 22, '#fff9d6', '#f2bd46', '#9e5819'), INK_OUTLINE, 3.0);
      }

      // Octagonal jeweled medal medallion
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const rx = cx + Math.cos(a) * 28;
        const ry = cy + Math.sin(a) * 28;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 28, '#fff7cc', '#f0ae38', '#994f18'), INK_OUTLINE, 3.6);

      // Inner jeweled ruby-rose Hitless Heart emblem
      ctx.beginPath();
      ctx.moveTo(cx, cy + 15);
      ctx.bezierCurveTo(cx + 18, cy + 4, cx + 19, cy - 13, cx + 8, cy - 14);
      ctx.bezierCurveTo(cx + 2, cy - 15, cx, cy - 8, cx, cy - 5);
      ctx.bezierCurveTo(cx, cy - 8, cx - 2, cy - 15, cx - 8, cy - 14);
      ctx.bezierCurveTo(cx - 19, cy - 13, cx - 18, cy + 4, cx, cy + 15);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 16, '#ffd1de', '#f53b68', '#8f1234'), INK_OUTLINE, 2.6);
      drawSpecularCrescent(ctx, cx - 7, cy - 7, 3.2, 4.8, -0.45, 0.88);
      break;
    }

    case 'prop_tombstone': {
      // Cemetery weathered arched mossy slate headstone with carved sun-emblem & crack lines
      ctx.beginPath();
      ctx.roundRect(cx - 34, cy + 38, 68, 18, 6);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 46, 32, '#8b9996', '#556363', '#2c3638'), INK_OUTLINE, 3.6);
      // Arched weathered slate stone
      ctx.beginPath();
      ctx.moveTo(cx - 28, cy + 40);
      ctx.lineTo(cx - 26, cy - 16);
      ctx.arc(cx, cy - 16, 26, Math.PI, 0);
      ctx.lineTo(cx + 28, cy + 40);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 46, '#b0bfbc', '#6e7e7d', '#384447'), INK_OUTLINE, 3.8);
      // Carved worn cross/sun crest & diagonal crack
      ctx.strokeStyle = hexToRgbaCss(INK_OUTLINE, 0.65);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(cx, cy - 14, 10, 0, Math.PI * 2);
      ctx.moveTo(cx, cy - 4);
      ctx.lineTo(cx, cy + 20);
      ctx.moveTo(cx - 10, cy + 6);
      ctx.lineTo(cx + 10, cy + 6);
      ctx.moveTo(cx + 12, cy - 34);
      ctx.lineTo(cx + 20, cy - 22);
      ctx.lineTo(cx + 14, cy - 12);
      ctx.stroke();
      // Moss cap & grass tuft
      ctx.beginPath();
      ctx.ellipse(cx - 14, cy - 34, 13, 6.5, -0.35, 0, Math.PI * 2);
      drawInkPath(ctx, '#689c6a', INK_OUTLINE, 2.2);
      ctx.beginPath();
      ctx.ellipse(cx + 24, cy + 44, 12, 6, 0.15, 0, Math.PI * 2);
      drawInkPath(ctx, '#588c5c', INK_OUTLINE, 2.2);
      break;
    }

    case 'prop_ancient_tree': {
      // Forest WakeUpTree landmark: towering gnarled warm-bark guardian trunk, lush emerald canopy & sleepy eyes
      // Spreading root base & gnarled trunk
      ctx.beginPath();
      ctx.moveTo(cx - 46, cy + 76);
      ctx.bezierCurveTo(cx - 32, cy + 44, cx - 32, cy + 6, cx - 26, cy - 18);
      ctx.lineTo(cx + 26, cy - 18);
      ctx.bezierCurveTo(cx + 32, cy + 6, cx + 32, cy + 44, cx + 46, cy + 76);
      ctx.quadraticCurveTo(cx + 18, cy + 66, cx, cy + 74);
      ctx.quadraticCurveTo(cx - 18, cy + 66, cx - 46, cy + 76);
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 28, 52, '#d4a373', '#96623d', '#4d2b1c'), INK_OUTLINE, 4.2);

      // Gentle bark grain & sleepy carved guardian eyes on trunk
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(cx + s * 13, cy + 22, 7.5, 0.15, Math.PI - 0.15);
        ctx.stroke();
      }
      drawGlowingCore(ctx, cx - 13, cy + 22, 3.6, '#ffe066', '#ffffff', INK_OUTLINE);
      drawGlowingCore(ctx, cx + 13, cy + 22, 3.6, '#ffe066', '#ffffff', INK_OUTLINE);

      // Lush multi-puff emerald storybook canopy
      const puffs: readonly [number, number, number][] = [
        [-48, -14, 34],
        [48, -14, 34],
        [-34, -44, 34],
        [34, -44, 34],
        [0, -54, 38],
        [0, -18, 42],
      ];
      ctx.fillStyle = INK_OUTLINE;
      for (const [dx, dy, r] of puffs) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, r + 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const [dx, dy, r] of puffs) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
        ctx.fillStyle = sunlitGradient(ctx, cx + dx, cy + dy, r, '#a8e86b', '#4ea347', '#22592c');
        ctx.fill();
      }
      // Sunlit crown highlights & golden forest blossoms
      for (const [dx, dy, r] of [
        [-22, -52, 20],
        [14, -56, 18],
        [-42, -24, 16],
      ]) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(194, 245, 130, 0.48)';
        ctx.fill();
      }
      for (const [fx, fy] of [
        [-36, -34],
        [24, -42],
        [46, -12],
        [-10, -24],
      ]) {
        ctx.beginPath();
        ctx.arc(cx + fx, cy + fy, 5.2, 0, Math.PI * 2);
        drawInkPath(ctx, '#ffe278', INK_OUTLINE, 2.0);
      }
      break;
    }

    case 'prop_turtle_shell': {
      // Beach WakeUpTurtle landmark: giant ancient mossy emerald-gold sea turtle shell with cozy flippers & head
      // 4 sturdy sea-turtle flippers + cozy resting head
      for (const [fx, fy, rx, ry, rot] of [
        [-58, -28, 22, 13, -0.55],
        [58, -28, 22, 13, 0.55],
        [-54, 38, 19, 12, 0.45],
        [54, 38, 19, 12, -0.45],
      ]) {
        ctx.save();
        ctx.translate(cx + fx, cy + fy);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        drawInkPath(ctx, sunlitGradient(ctx, 0, 0, rx, '#a8d9a3', '#5a9978', '#2c594e'), INK_OUTLINE, 3.6);
        ctx.restore();
      }
      // Gentle peeking turtle head at top
      ctx.beginPath();
      ctx.ellipse(cx, cy - 58, 18, 20, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy - 58, 20, '#b5e3ad', '#62a380', '#316154'), INK_OUTLINE, 3.8);
      for (const s of [-1, 1]) {
        ctx.fillStyle = INK_OUTLINE;
        ctx.beginPath();
        ctx.arc(cx + s * 8, cy - 64, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Outer scalloped cream-gold shell rim
      ctx.beginPath();
      ctx.ellipse(cx, cy + 6, 68, 60, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 6, 66, '#f5e1ad', '#c49654', '#6e4926'), INK_OUTLINE, 4.4);

      // Inner domed mossy emerald-teal carapace
      ctx.beginPath();
      ctx.ellipse(cx, cy + 4, 56, 48, 0, 0, Math.PI * 2);
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy, 54, '#92db9e', '#3c8f6e', '#1d4d47'), INK_OUTLINE, 3.6);

      // Central hexagonal scute plate & radiating shell ribs
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        const hx = cx + Math.cos(a) * 26;
        const hy = cy + 4 + Math.sin(a) * 24;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      drawInkPath(ctx, sunlitGradient(ctx, cx, cy + 4, 26, '#c2f0b0', '#54ab7c', '#266152'), INK_OUTLINE, 3.0);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 26, cy + 4 + Math.sin(a) * 24);
        ctx.lineTo(cx + Math.cos(a) * 55, cy + 4 + Math.sin(a) * 47);
        ctx.stroke();
      }
      drawSpecularCrescent(ctx, cx - 22, cy - 14, 12, 7, -0.45, 0.58);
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
    if (key === 'prop_portal' || key === 'prop_void_rift') applyGrain = false;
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

export interface AtlasPlacement {
  readonly spec: BuiltinSpriteSpec;
  readonly x: number;
  readonly y: number;
}

export interface BuiltinAtlasLayout {
  readonly width: number;
  readonly height: number;
  readonly padding: number;
  readonly placements: readonly AtlasPlacement[];
}

export const MAX_WEBGL2_SAFE_ATLAS_HEIGHT = 4096 as const;

/**
 * Pure Node-safe deterministic shelf-packer for all `BUILTIN_SPRITE_SPECS`.
 * Preserves `4px` gutter bleed protection (`ATLAS_PACK_PADDING`) and expands
 * height cleanly (`2048x2048` -> `2048x4096`) within WebGL2 `MAX_TEXTURE_SIZE = 4096`.
 */
export function computeBuiltinAtlasLayout(
  pageWidth: number = DEFAULT_ATLAS_PAGE_SIZE,
): BuiltinAtlasLayout {
  const sorted = [...BUILTIN_SPRITE_SPECS].sort(
    (a, b) => b.height - a.height || b.width - a.width || a.key.localeCompare(b.key),
  );

  const placements: AtlasPlacement[] = [];
  let cursorX = ATLAS_PACK_PADDING;
  let cursorY = ATLAS_PACK_PADDING;
  let shelfHeight = 0;

  for (const spec of sorted) {
    if (cursorX + spec.width + ATLAS_PACK_PADDING > pageWidth) {
      cursorX = ATLAS_PACK_PADDING;
      cursorY += shelfHeight + ATLAS_PACK_PADDING;
      shelfHeight = 0;
    }
    placements.push({ spec, x: cursorX, y: cursorY });
    cursorX += spec.width + ATLAS_PACK_PADDING;
    if (spec.height > shelfHeight) shelfHeight = spec.height;
  }

  const requiredHeight = cursorY + shelfHeight + ATLAS_PACK_PADDING;
  const atlasHeight =
    requiredHeight <= pageWidth
      ? pageWidth
      : Math.pow(2, Math.ceil(Math.log2(requiredHeight)));

  return {
    width: pageWidth,
    height: atlasHeight,
    padding: ATLAS_PACK_PADDING,
    placements,
  };
}

/**
 * Renders every built-in Krunked gouache diorama sprite onto a crisp single-page
 * GPU-safe HTMLCanvasElement atlas (`2048x2048` or `2048x4096`) with 4px gutter
 * bleed protection and exact UV map.
 */
export function buildBuiltinGouacheAtlas(options: BuildAtlasOptions = {}): BuiltinAtlasResult {
  const colorBlindMode = options.colorBlindMode ?? 'none';
  const pageSize = options.pageSize ?? DEFAULT_ATLAS_PAGE_SIZE;
  const version = options.version ?? 1;

  const { width: atlasWidth, height: atlasHeight, placements } = computeBuiltinAtlasLayout(pageSize);

  const atlasCanvas = createCanvasElement(atlasWidth, atlasHeight);
  const atlasCtx = atlasCanvas.getContext('2d');
  if (!atlasCtx) {
    throw new Error('Failed to acquire 2D context for built-in gouache atlas.');
  }
  atlasCtx.imageSmoothingEnabled = true;
  atlasCtx.imageSmoothingQuality = 'high';

  const grainPattern = createGouacheGrainPattern(atlasCtx);

  // Reusable isolated scratch canvas so `source-atop` gouache grain clips strictly to each sprite
  const maxW = Math.max(...placements.map((p) => p.spec.width));
  const maxH = Math.max(...placements.map((p) => p.spec.height));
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
