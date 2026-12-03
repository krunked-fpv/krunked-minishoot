/**
 * Krunked Minishoot Adventures — Storybook Toy-Diorama Gouache Palettes
 *
 * Pure TypeScript color tokens (100% Node/headless-safe, zero DOM dependencies).
 * Implements warm espresso-mahogany ink outlines (#270804 / #240d0b), sunlit
 * cream-gold hero tones, T1/T2/T3 enemy tier ramps, 3-layer glowing bullet
 * palettes, 5 canonical water reflection palettes, 26 biome ground & 4-band
 * cliff ramps, and accessible ColorBlind / High-Contrast overrides.
 */

import {
  BG_DARK_HEX,
  INK_OUTLINE_HEX,
  WATER_REFLECTION_COLORS,
  type ColorBlindMode,
  type EnemyTier,
  type HexColor,
  type PostFxBiomeId,
  type RgbaColor,
  type WaterReflectionColorSpec,
  type WaterTypeId,
} from '../contracts';

// ============================================================================
// 1. Core Storybook Ink & Diorama Surface Tokens
// ============================================================================

export const INK_OUTLINE: HexColor = INK_OUTLINE_HEX; // '#270804'
export const PLAYER_INK: HexColor = '#240d0b';
export const BG_DARK: HexColor = BG_DARK_HEX; // '#140806'

export const GOUACHE_PAPER_WARM: HexColor = '#f7eed9';
export const GOUACHE_SPECULAR: HexColor = '#fffdf4';
export const DIORAMA_SHADOW_SHIP: HexColor = '#1c0b09';
export const DIORAMA_SHADOW_TILE_OVERWORLD: HexColor = '#651a0c';
export const DIORAMA_SHADOW_TILE_DUNGEON: HexColor = '#1f0619';

// ============================================================================
// 2. Hero Ship, SpiritDash, Thrusters & Ally Palettes
// ============================================================================

export interface HeroShipPalette {
  readonly ink: HexColor;
  readonly highlight: HexColor;
  readonly hullLight: HexColor;
  readonly hullMid: HexColor;
  readonly hullShade: HexColor;
  readonly hullDeep: HexColor;
  readonly wingTrim: HexColor;
  readonly wingTrimShade: HexColor;
  readonly gemCore: HexColor;
  readonly gemHighlight: HexColor;
  readonly gemDeep: HexColor;
  readonly specular: HexColor;
  readonly spiritAuraOuter: HexColor;
  readonly spiritAuraCore: HexColor;
  readonly spiritAuraHighlight: HexColor;
  readonly thrusterBaseCore: HexColor;
  readonly thrusterBaseMid: HexColor;
  readonly thrusterBaseOuter: HexColor;
  readonly thrusterBoostCore: HexColor;
  readonly thrusterBoostMid: HexColor;
  readonly thrusterBoostOuter: HexColor;
}

export const HERO_PALETTE: HeroShipPalette = {
  ink: PLAYER_INK,
  highlight: '#fff9e4',
  hullLight: '#f0e0b0',
  hullMid: '#f0a050',
  hullShade: '#c66f32',
  hullDeep: '#7f3a18',
  wingTrim: '#e58842',
  wingTrimShade: '#a44820',
  gemCore: '#10a090',
  gemHighlight: '#72f5e4',
  gemDeep: '#095c54',
  specular: '#ffffff',
  spiritAuraOuter: '#2198c9',
  spiritAuraCore: '#5cd8f1',
  spiritAuraHighlight: '#d2f8ff',
  thrusterBaseCore: '#fffce2',
  thrusterBaseMid: '#ffad3d',
  thrusterBaseOuter: '#e34d22',
  thrusterBoostCore: '#ecffff',
  thrusterBoostMid: '#5cd8f1',
  thrusterBoostOuter: '#2272df',
} as const;

export const ALLY_DRONE_PALETTE = {
  ink: PLAYER_INK,
  hullLight: '#f5ebd0',
  hullMid: '#72d8c5',
  hullShade: '#1d8a7c',
  core: '#90fff0',
  specular: '#ffffff',
} as const;

// ============================================================================
// 3. Enemy Tier Palettes (T1 Cream/Peach, T2 Burnt Crimson, T3 Royal Violet-Slate)
// ============================================================================

export interface EnemyTierPalette {
  readonly tier: EnemyTier | 'blocker';
  readonly ink: HexColor;
  readonly highlight: HexColor;
  readonly bodyLight: HexColor;
  readonly bodyMid: HexColor;
  readonly bodyShade: HexColor;
  readonly accent: HexColor;
  readonly eyeCore: HexColor;
  readonly eyeGlow: HexColor;
}

export const ENEMY_TIER_PALETTES: Record<EnemyTier, EnemyTierPalette> = {
  1: {
    tier: 1,
    ink: INK_OUTLINE,
    highlight: '#fff4de',
    bodyLight: '#f4d3a6',
    bodyMid: '#e89966',
    bodyShade: '#b55734',
    accent: '#d96941',
    eyeCore: '#ff4f33',
    eyeGlow: '#ffbc57',
  },
  2: {
    tier: 2,
    ink: INK_OUTLINE,
    highlight: '#ffc7b3',
    bodyLight: '#e35542',
    bodyMid: '#b5282e',
    bodyShade: '#6e141f',
    accent: '#f07846',
    eyeCore: '#ffe259',
    eyeGlow: '#ff902b',
  },
  3: {
    tier: 3,
    ink: INK_OUTLINE,
    highlight: '#dfd0ff',
    bodyLight: '#826cb5',
    bodyMid: '#514180',
    bodyShade: '#2a1f4c',
    accent: '#a97ee0',
    eyeCore: '#ff66e3',
    eyeGlow: '#78f5ff',
  },
} as const;

export const ENEMY_BLOCKER_PALETTE: EnemyTierPalette = {
  tier: 'blocker',
  ink: INK_OUTLINE,
  highlight: '#b4bed1',
  bodyLight: '#687187',
  bodyMid: '#41475c',
  bodyShade: '#222433',
  accent: '#8f99b3',
  eyeCore: '#ff3b5c',
  eyeGlow: '#ffa3b5',
} as const;

// ============================================================================
// 4. 3-Layer Glowing Bullet Palettes
// ============================================================================

export type BulletSpriteKey =
  | 'bullet_player'
  | 'bullet_rage'
  | 'bullet_supershot'
  | 'bullet_primordial'
  | 'bullet_burst'
  | 'bullet_ally'
  | 'bullet_enemy_std'
  | 'bullet_enemy_aimed'
  | 'bullet_enemy_dark'
  | 'bullet_enemy_death';

export interface BulletGlowPalette {
  readonly key: BulletSpriteKey;
  /** Layer 1: Wide soft luminous outer bloom halo */
  readonly outerHalo: HexColor;
  /** Layer 2: Vibrant saturated mid ring */
  readonly midRing: HexColor;
  /** Layer 3: Crisp luminous hot center */
  readonly hotCore: HexColor;
  /** Optional subtle contrast rim for dense bullet-hell legibility */
  readonly inkRim: HexColor;
  /** Shape style hint for procedural gouache atlas rendering */
  readonly shape: 'orb' | 'teardrop' | 'solar' | 'petal' | 'void_skull';
}

export const BULLET_PALETTES: Record<BulletSpriteKey, BulletGlowPalette> = {
  bullet_player: {
    key: 'bullet_player',
    outerHalo: '#ff9a2e',
    midRing: '#ffdd57',
    hotCore: '#fffef5',
    inkRim: '#7a2e0c',
    shape: 'teardrop',
  },
  bullet_rage: {
    key: 'bullet_rage',
    outerHalo: '#ff2b2b',
    midRing: '#ff6c30',
    hotCore: '#fff6d8',
    inkRim: '#690d0d',
    shape: 'teardrop',
  },
  bullet_supershot: {
    key: 'bullet_supershot',
    outerHalo: '#1fd2f5',
    midRing: '#7ff4ff',
    hotCore: '#ffffff',
    inkRim: '#0a5273',
    shape: 'teardrop',
  },
  bullet_primordial: {
    key: 'bullet_primordial',
    outerHalo: '#ffad00',
    midRing: '#ffe566',
    hotCore: '#ffffff',
    inkRim: '#733d00',
    shape: 'solar',
  },
  bullet_burst: {
    key: 'bullet_burst',
    outerHalo: '#ff5278',
    midRing: '#ffae66',
    hotCore: '#fffced',
    inkRim: '#6b192d',
    shape: 'petal',
  },
  bullet_ally: {
    key: 'bullet_ally',
    outerHalo: '#20d494',
    midRing: '#82ffd6',
    hotCore: '#f5fffb',
    inkRim: '#0b543c',
    shape: 'orb',
  },
  bullet_enemy_std: {
    key: 'bullet_enemy_std',
    outerHalo: '#ff3636',
    midRing: '#ff7045',
    hotCore: '#fff6ed',
    inkRim: '#4a0b0b',
    shape: 'orb',
  },
  bullet_enemy_aimed: {
    key: 'bullet_enemy_aimed',
    outerHalo: '#eb26a6',
    midRing: '#ff6ee0',
    hotCore: '#fff2fc',
    inkRim: '#4d0837',
    shape: 'orb',
  },
  bullet_enemy_dark: {
    key: 'bullet_enemy_dark',
    outerHalo: '#6d22bd',
    midRing: '#b861ff',
    hotCore: '#f5e8ff',
    inkRim: '#21073b',
    shape: 'orb',
  },
  bullet_enemy_death: {
    key: 'bullet_enemy_death',
    outerHalo: '#c2003a',
    midRing: '#3b0a33',
    hotCore: '#ff5280',
    inkRim: '#170412',
    shape: 'void_skull',
  },
} as const;

// ============================================================================
// 5. Checkpoint Obelisk Palettes (Blue-Teal Off -> Warm Orange On)
// ============================================================================

export interface CheckpointPalette {
  readonly lit: HexColor;
  readonly shaded: HexColor;
  readonly glow: HexColor;
  readonly core: HexColor;
  readonly stoneLight: HexColor;
  readonly stoneShade: HexColor;
  readonly ink: HexColor;
}

export const CHECKPOINT_PALETTES = {
  off: {
    lit: '#30c7a3',
    shaded: '#22735f',
    glow: '#88f7dc',
    core: '#d9fff6',
    stoneLight: '#8ea8a6',
    stoneShade: '#4a5f63',
    ink: INK_OUTLINE,
  },
  on: {
    lit: '#ffad51',
    shaded: '#b26a3e',
    glow: '#ffe699',
    core: '#fffdf0',
    stoneLight: '#c4ab8f',
    stoneShade: '#6e5240',
    ink: INK_OUTLINE,
  },
} as const satisfies Record<'off' | 'on', CheckpointPalette>;

// ============================================================================
// 6. 5 Canonical Water Reflection Palettes
// ============================================================================

export interface WaterGouachePalette extends WaterReflectionColorSpec {
  readonly causticHighlight: HexColor;
  readonly shoreEdge: HexColor;
}

export const WATER_PALETTES: Record<WaterTypeId, WaterGouachePalette> = {
  Normal: {
    ...WATER_REFLECTION_COLORS.Normal,
    causticHighlight: '#8ff0e4',
    shoreEdge: '#b8f4f8',
  },
  Blue: {
    ...WATER_REFLECTION_COLORS.Blue,
    causticHighlight: '#67d4c0',
    shoreEdge: '#a2d9f7',
  },
  Soiled: {
    ...WATER_REFLECTION_COLORS.Soiled,
    causticHighlight: '#a5c47a',
    shoreEdge: '#b5cf9d',
  },
  Dungeon: {
    ...WATER_REFLECTION_COLORS.Dungeon,
    causticHighlight: '#9b8ce0',
    shoreEdge: '#8e98d1',
  },
  Gold: {
    ...WATER_REFLECTION_COLORS.Gold,
    causticHighlight: '#ffe896',
    shoreEdge: '#fff1ba',
  },
} as const;

// ============================================================================
// 7. 26 Biome Ground & 4-Band Terraced Cliff Ramps
// ============================================================================

export interface BiomeTerrainPalette {
  readonly biome: PostFxBiomeId;
  /** 4 ground gouache tones: [sunlitTop, baseMid, warmDapple, deepAccent] */
  readonly ground: readonly [HexColor, HexColor, HexColor, HexColor];
  /** 4-band terraced cliff ramp: [sunlitRim, upperSlope, shadowedRock, deepSkirt] */
  readonly cliffBands: readonly [HexColor, HexColor, HexColor, HexColor];
  /** Foliage / prop tint ramp: [highlight, base, shade] */
  readonly foliage: readonly [HexColor, HexColor, HexColor];
  readonly waterType: WaterTypeId;
  readonly tileShadowColor: HexColor;
  readonly tileShadowAlpha: number;
  readonly outlineColor: HexColor;
}

export const BIOME_TERRAIN_PALETTES: Record<PostFxBiomeId, BiomeTerrainPalette> = {
  Overworld: {
    biome: 'Overworld',
    ground: ['#a8d672', '#7ebd58', '#63a149', '#4a7f3a'],
    cliffBands: ['#e6c48a', '#c9935b', '#8d5736', INK_OUTLINE],
    foliage: ['#9be068', '#52a846', '#2c6b31'],
    waterType: 'Normal',
    tileShadowColor: DIORAMA_SHADOW_TILE_OVERWORLD,
    tileShadowAlpha: 0.1,
    outlineColor: INK_OUTLINE,
  },
  Town: {
    biome: 'Town',
    ground: ['#b8db7d', '#8ec462', '#d9c496', '#b89b6e'],
    cliffBands: ['#ebd09e', '#cc9964', '#8f5d3b', INK_OUTLINE],
    foliage: ['#a9e670', '#5eb34d', '#347335'],
    waterType: 'Normal',
    tileShadowColor: DIORAMA_SHADOW_TILE_OVERWORLD,
    tileShadowAlpha: 0.1,
    outlineColor: INK_OUTLINE,
  },
  Forest: {
    biome: 'Forest',
    ground: ['#77b865', '#4f914c', '#3c753f', '#295432'],
    cliffBands: ['#b5a074', '#8a6d49', '#594230', INK_OUTLINE],
    foliage: ['#79cc5c', '#3c8c3e', '#1f522a'],
    waterType: 'Normal',
    tileShadowColor: DIORAMA_SHADOW_TILE_OVERWORLD,
    tileShadowAlpha: 0.12,
    outlineColor: INK_OUTLINE,
  },
  Desert: {
    biome: 'Desert',
    ground: ['#f5d793', '#e3b86b', '#cf984e', '#b0783c'],
    cliffBands: ['#f7cb8b', '#d98c4c', '#9c522d', INK_OUTLINE],
    foliage: ['#9ac767', '#679948', '#426b32'],
    waterType: 'Gold',
    tileShadowColor: DIORAMA_SHADOW_TILE_OVERWORLD,
    tileShadowAlpha: 0.11,
    outlineColor: INK_OUTLINE,
  },
  Swamp: {
    biome: 'Swamp',
    ground: ['#9bb865', '#76914c', '#58703b', '#3f522c'],
    cliffBands: ['#a8a674', '#7a754b', '#4d4a31', INK_OUTLINE],
    foliage: ['#8db854', '#567a36', '#324d23'],
    waterType: 'Soiled',
    tileShadowColor: DIORAMA_SHADOW_TILE_OVERWORLD,
    tileShadowAlpha: 0.12,
    outlineColor: INK_OUTLINE,
  },
  SunkenCity: {
    biome: 'SunkenCity',
    ground: ['#98ccb8', '#6da89a', '#4f857e', '#386161'],
    cliffBands: ['#c7ded2', '#8db3a8', '#527875', INK_OUTLINE],
    foliage: ['#7ad6b0', '#429e83', '#246657'],
    waterType: 'Blue',
    tileShadowColor: DIORAMA_SHADOW_TILE_OVERWORLD,
    tileShadowAlpha: 0.11,
    outlineColor: INK_OUTLINE,
  },
  Junkyard: {
    biome: 'Junkyard',
    ground: ['#cfa97e', '#ab815c', '#855f45', '#5e4132'],
    cliffBands: ['#d69c6d', '#a66441', '#6b3b29', INK_OUTLINE],
    foliage: ['#b8a862', '#82733e', '#524627'],
    waterType: 'Soiled',
    tileShadowColor: DIORAMA_SHADOW_TILE_OVERWORLD,
    tileShadowAlpha: 0.12,
    outlineColor: INK_OUTLINE,
  },
  Snow: {
    biome: 'Snow',
    ground: ['#edf5fc', '#cde0f2', '#a8c3de', '#7fa1c4'],
    cliffBands: ['#d8e8f5', '#9ab8d4', '#5d7c9e', INK_OUTLINE],
    foliage: ['#a9d9d4', '#5e9ea3', '#366370'],
    waterType: 'Blue',
    tileShadowColor: '#25395e',
    tileShadowAlpha: 0.12,
    outlineColor: INK_OUTLINE,
  },
  Cave: {
    biome: 'Cave',
    ground: ['#687899', '#4c5a78', '#38435e', '#262e45'],
    cliffBands: ['#8a9ab8', '#5e6d8f', '#394361', INK_OUTLINE],
    foliage: ['#78c2c7', '#488594', '#2a5263'],
    waterType: 'Dungeon',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.14,
    outlineColor: INK_OUTLINE,
  },
  Dungeon: {
    biome: 'Dungeon',
    ground: ['#6a618f', '#4e4670', '#393257', '#26203d'],
    cliffBands: ['#958ab8', '#685c8c', '#41375e', INK_OUTLINE],
    foliage: ['#8f7cd4', '#5b4b99', '#372b66'],
    waterType: 'Dungeon',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.14,
    outlineColor: INK_OUTLINE,
  },
  Tower: {
    biome: 'Tower',
    ground: ['#b5a5c4', '#8d7c9e', '#695a7a', '#4a3e59'],
    cliffBands: ['#d4c7e0', '#9f8eb3', '#67587a', INK_OUTLINE],
    foliage: ['#a396d4', '#6e60a3', '#463a70'],
    waterType: 'Dungeon',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.14,
    outlineColor: INK_OUTLINE,
  },
  TowerSpirit: {
    biome: 'TowerSpirit',
    ground: ['#8fc9d6', '#619fb5', '#427791', '#2c536b'],
    cliffBands: ['#bde8f0', '#7bb3c7', '#46748a', INK_OUTLINE],
    foliage: ['#94f0e8', '#4cb8ba', '#287580'],
    waterType: 'Blue',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.14,
    outlineColor: INK_OUTLINE,
  },
  Temple: {
    biome: 'Temple',
    ground: ['#f2dfba', '#d9be8d', '#b89967', '#8f7248'],
    cliffBands: ['#fff0cc', '#dbba7d', '#9e7a46', INK_OUTLINE],
    foliage: ['#9ce094', '#5da662', '#397042'],
    waterType: 'Gold',
    tileShadowColor: DIORAMA_SHADOW_TILE_OVERWORLD,
    tileShadowAlpha: 0.1,
    outlineColor: INK_OUTLINE,
  },
  Sanctuary: {
    biome: 'Sanctuary',
    ground: ['#f7ecd0', '#e3cfa1', '#c7ae79', '#9c8354'],
    cliffBands: ['#fff6db', '#e6c88a', '#ab8a52', INK_OUTLINE],
    foliage: ['#b8eb9b', '#73ba68', '#458044'],
    waterType: 'Gold',
    tileShadowColor: DIORAMA_SHADOW_TILE_OVERWORLD,
    tileShadowAlpha: 0.09,
    outlineColor: INK_OUTLINE,
  },
  Primordial: {
    biome: 'Primordial',
    ground: ['#f2d18c', '#d6a558', '#b07a37', '#7d5022'],
    cliffBands: ['#ffe6a8', '#d99e48', '#945e22', INK_OUTLINE],
    foliage: ['#ffe27a', '#d9a438', '#8f5f1a'],
    waterType: 'Gold',
    tileShadowColor: DIORAMA_SHADOW_TILE_OVERWORLD,
    tileShadowAlpha: 0.11,
    outlineColor: INK_OUTLINE,
  },
  Abyss: {
    biome: 'Abyss',
    ground: ['#574375', '#3e2d59', '#2b1e42', '#1c122e'],
    cliffBands: ['#7d62a3', '#523b75', '#301f4a', INK_OUTLINE],
    foliage: ['#b561db', '#79349e', '#471a63'],
    waterType: 'Dungeon',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.16,
    outlineColor: INK_OUTLINE,
  },
  Void: {
    biome: 'Void',
    ground: ['#42345e', '#2d2145', '#1f1633', '#130c21'],
    cliffBands: ['#6b5491', '#453366', '#281c40', INK_OUTLINE],
    foliage: ['#cf5ef0', '#872ea8', '#4c1763'],
    waterType: 'Dungeon',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.16,
    outlineColor: INK_OUTLINE,
  },
  Sewer: {
    biome: 'Sewer',
    ground: ['#6d7d63', '#51614a', '#3b4736', '#283024'],
    cliffBands: ['#8a997c', '#616e56', '#3d4736', INK_OUTLINE],
    foliage: ['#87b058', '#567838', '#334d22'],
    waterType: 'Soiled',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.14,
    outlineColor: INK_OUTLINE,
  },
  DeadVillage: {
    biome: 'DeadVillage',
    ground: ['#918782', '#6e6561', '#524a48', '#383232'],
    cliffBands: ['#aba09a', '#7d726d', '#4f4644', INK_OUTLINE],
    foliage: ['#8c8273', '#5e564c', '#3d3732'],
    waterType: 'Soiled',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.14,
    outlineColor: INK_OUTLINE,
  },
  Cemetery: {
    biome: 'Cemetery',
    ground: ['#687875', '#4c5c5c', '#374547', '#253033'],
    cliffBands: ['#8b9e9b', '#5e7070', '#3a474a', INK_OUTLINE],
    foliage: ['#719e8e', '#466e64', '#294542'],
    waterType: 'Dungeon',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.15,
    outlineColor: INK_OUTLINE,
  },
  Shop: {
    biome: 'Shop',
    ground: ['#cfa97a', '#b3895b', '#916a43', '#6e4d2e'],
    cliffBands: ['#e6c597', '#ba8f5f', '#805a37', INK_OUTLINE],
    foliage: ['#a8d672', '#6da34b', '#446e30'],
    waterType: 'Gold',
    tileShadowColor: DIORAMA_SHADOW_TILE_OVERWORLD,
    tileShadowAlpha: 0.1,
    outlineColor: INK_OUTLINE,
  },
  JunkyardCave: {
    biome: 'JunkyardCave',
    ground: ['#806658', '#614a40', '#47342e', '#30221e'],
    cliffBands: ['#a6816d', '#755445', '#4a332a', INK_OUTLINE],
    foliage: ['#b8965c', '#82643b', '#523c23'],
    waterType: 'Soiled',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.14,
    outlineColor: INK_OUTLINE,
  },
  BeachCave: {
    biome: 'BeachCave',
    ground: ['#7a9ca6', '#567885', '#3d5a69', '#293f4d'],
    cliffBands: ['#a8c7cf', '#7094a1', '#45616e', INK_OUTLINE],
    foliage: ['#7ad6c4', '#429c91', '#256663'],
    waterType: 'Blue',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.14,
    outlineColor: INK_OUTLINE,
  },
  CaveRace: {
    biome: 'CaveRace',
    ground: ['#6882ad', '#4b638c', '#35496e', '#23324f'],
    cliffBands: ['#94b0d9', '#627eab', '#3c5178', INK_OUTLINE],
    foliage: ['#7de0d0', '#45a69d', '#276b6b'],
    waterType: 'Blue',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.14,
    outlineColor: INK_OUTLINE,
  },
  SwampCave: {
    biome: 'SwampCave',
    ground: ['#5f7556', '#45593f', '#31422e', '#212e20'],
    cliffBands: ['#7d946f', '#55694b', '#354530', INK_OUTLINE],
    foliage: ['#82b058', '#4f7536', '#2e4a21'],
    waterType: 'Soiled',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.14,
    outlineColor: INK_OUTLINE,
  },
  Arena: {
    biome: 'Arena',
    ground: ['#947a6e', '#735b52', '#57423d', '#3b2c2a'],
    cliffBands: ['#bfa293', '#8f6f62', '#5c423b', INK_OUTLINE],
    foliage: ['#d98c57', '#a65734', '#6b311f'],
    waterType: 'Dungeon',
    tileShadowColor: DIORAMA_SHADOW_TILE_DUNGEON,
    tileShadowAlpha: 0.15,
    outlineColor: INK_OUTLINE,
  },
} as const;

// ============================================================================
// 8. ColorBlind & High-Contrast Accessible Palette Overrides
// ============================================================================

export interface ColorBlindPaletteOverride {
  readonly mode: ColorBlindMode;
  readonly label: string;
  readonly bulletOverrides: Partial<Record<BulletSpriteKey, Pick<BulletGlowPalette, 'outerHalo' | 'midRing' | 'hotCore'>>>;
  readonly enemyTierAccents: Partial<Record<EnemyTier, { bodyLight: HexColor; bodyMid: HexColor; eyeCore: HexColor }>>;
  readonly checkpointOffLit?: HexColor;
  readonly checkpointOnLit?: HexColor;
  readonly terrainDesaturation: number; // 0..0.45 to boost foreground bullet pop
}

export const COLORBLIND_OVERRIDES: Record<ColorBlindMode, ColorBlindPaletteOverride> = {
  none: {
    mode: 'none',
    label: 'Default Storybook',
    bulletOverrides: {},
    enemyTierAccents: {},
    terrainDesaturation: 0,
  },
  protanopia: {
    mode: 'protanopia',
    label: 'Protanopia Safe',
    bulletOverrides: {
      bullet_player: { outerHalo: '#2b8cff', midRing: '#7dc2ff', hotCore: '#ffffff' },
      bullet_rage: { outerHalo: '#00b4d8', midRing: '#80e5ff', hotCore: '#ffffff' },
      bullet_enemy_std: { outerHalo: '#ffb000', midRing: '#ffd94a', hotCore: '#fffef0' },
      bullet_enemy_aimed: { outerHalo: '#f5793a', midRing: '#ffb380', hotCore: '#fff8f0' },
      bullet_enemy_dark: { outerHalo: '#648fff', midRing: '#a9bfff', hotCore: '#ffffff' },
      bullet_enemy_death: { outerHalo: '#ffb000', midRing: '#1b1d36', hotCore: '#ffe66d' },
    },
    enemyTierAccents: {
      1: { bodyLight: '#f5dc93', bodyMid: '#d9b44a', eyeCore: '#1e6bff' },
      2: { bodyLight: '#85a9ff', bodyMid: '#3a66cc', eyeCore: '#ffcf33' },
      3: { bodyLight: '#d9c2ff', bodyMid: '#7c62b8', eyeCore: '#ffffff' },
    },
    checkpointOffLit: '#4da6ff',
    checkpointOnLit: '#ffcc33',
    terrainDesaturation: 0.15,
  },
  deuteranopia: {
    mode: 'deuteranopia',
    label: 'Deuteranopia Safe',
    bulletOverrides: {
      bullet_player: { outerHalo: '#1f9cff', midRing: '#7fd0ff', hotCore: '#ffffff' },
      bullet_rage: { outerHalo: '#00c4d4', midRing: '#87f4ff', hotCore: '#ffffff' },
      bullet_enemy_std: { outerHalo: '#ffaa00', midRing: '#ffd65c', hotCore: '#fffff2' },
      bullet_enemy_aimed: { outerHalo: '#e66100', midRing: '#ffa259', hotCore: '#fff8f0' },
      bullet_enemy_dark: { outerHalo: '#785ef0', midRing: '#b8a8ff', hotCore: '#ffffff' },
      bullet_enemy_death: { outerHalo: '#ffaa00', midRing: '#1d1438', hotCore: '#ffe066' },
    },
    enemyTierAccents: {
      1: { bodyLight: '#f2d98c', bodyMid: '#d6ac42', eyeCore: '#0072b2' },
      2: { bodyLight: '#73b3ff', bodyMid: '#2c72c9', eyeCore: '#ffcf33' },
      3: { bodyLight: '#c7b8ff', bodyMid: '#6b52b8', eyeCore: '#ffffff' },
    },
    checkpointOffLit: '#3898ff',
    checkpointOnLit: '#ffc629',
    terrainDesaturation: 0.15,
  },
  tritanopia: {
    mode: 'tritanopia',
    label: 'Tritanopia Safe',
    bulletOverrides: {
      bullet_player: { outerHalo: '#00c2a8', midRing: '#7ef5e3', hotCore: '#ffffff' },
      bullet_supershot: { outerHalo: '#00d9c0', midRing: '#a6fff4', hotCore: '#ffffff' },
      bullet_enemy_std: { outerHalo: '#ff3355', midRing: '#ff7a90', hotCore: '#fff5f7' },
      bullet_enemy_aimed: { outerHalo: '#ff6600', midRing: '#ffab66', hotCore: '#fff8f2' },
      bullet_enemy_dark: { outerHalo: '#d91c5c', midRing: '#ff6e9c', hotCore: '#fff2f7' },
      bullet_enemy_death: { outerHalo: '#ff1f4c', midRing: '#260814', hotCore: '#ff859d' },
    },
    enemyTierAccents: {
      1: { bodyLight: '#ffd0c4', bodyMid: '#e87d6b', eyeCore: '#00bfa5' },
      2: { bodyLight: '#ff6680', bodyMid: '#cc2244', eyeCore: '#80fff0' },
      3: { bodyLight: '#73c7c7', bodyMid: '#2e7a80', eyeCore: '#ff5278' },
    },
    checkpointOffLit: '#00bfa5',
    checkpointOnLit: '#ff4d6d',
    terrainDesaturation: 0.15,
  },
  high_contrast: {
    mode: 'high_contrast',
    label: 'High Contrast',
    bulletOverrides: {
      bullet_player: { outerHalo: '#00e5ff', midRing: '#8cf4ff', hotCore: '#ffffff' },
      bullet_rage: { outerHalo: '#00ffaa', midRing: '#99ffdd', hotCore: '#ffffff' },
      bullet_supershot: { outerHalo: '#33c9ff', midRing: '#b8ecff', hotCore: '#ffffff' },
      bullet_primordial: { outerHalo: '#ffe600', midRing: '#fff580', hotCore: '#ffffff' },
      bullet_enemy_std: { outerHalo: '#ff0040', midRing: '#ff5c85', hotCore: '#ffffff' },
      bullet_enemy_aimed: { outerHalo: '#ff00e6', midRing: '#ff80f2', hotCore: '#ffffff' },
      bullet_enemy_dark: { outerHalo: '#ff6a00', midRing: '#ffb366', hotCore: '#ffffff' },
      bullet_enemy_death: { outerHalo: '#ff0033', midRing: '#0a0005', hotCore: '#ffffff' },
    },
    enemyTierAccents: {
      1: { bodyLight: '#ffe45e', bodyMid: '#ff9f1c', eyeCore: '#000000' },
      2: { bodyLight: '#ff4d6d', bodyMid: '#c9184a', eyeCore: '#ffffff' },
      3: { bodyLight: '#c77dff', bodyMid: '#7b2cbf', eyeCore: '#ffff00' },
    },
    checkpointOffLit: '#00e5ff',
    checkpointOnLit: '#ffdd00',
    terrainDesaturation: 0.38,
  },
} as const;

// ============================================================================
// 9. Palette Lookup & Color Utilities
// ============================================================================

export function getBulletPalette(
  key: BulletSpriteKey,
  mode: ColorBlindMode = 'none',
): BulletGlowPalette {
  const base = BULLET_PALETTES[key];
  if (mode === 'none') return base;
  const patch = COLORBLIND_OVERRIDES[mode].bulletOverrides[key];
  if (!patch) return base;
  return { ...base, ...patch };
}

export function getEnemyTierPalette(
  tier: EnemyTier,
  mode: ColorBlindMode = 'none',
): EnemyTierPalette {
  const base = ENEMY_TIER_PALETTES[tier];
  if (mode === 'none') return base;
  const patch = COLORBLIND_OVERRIDES[mode].enemyTierAccents[tier];
  if (!patch) return base;
  return { ...base, ...patch };
}

export function getCheckpointPalette(
  active: boolean,
  mode: ColorBlindMode = 'none',
): CheckpointPalette {
  const base = active ? CHECKPOINT_PALETTES.on : CHECKPOINT_PALETTES.off;
  if (mode === 'none') return base;
  const ov = COLORBLIND_OVERRIDES[mode];
  const lit = active ? ov.checkpointOnLit : ov.checkpointOffLit;
  return lit ? { ...base, lit } : base;
}

export function hexToRgba(hex: HexColor, alpha = 1): RgbaColor {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean;
  const num = Number.parseInt(full.slice(0, 6), 16);
  return {
    r: ((num >> 16) & 0xff) / 255,
    g: ((num >> 8) & 0xff) / 255,
    b: (num & 0xff) / 255,
    a: alpha,
  };
}

export function hexToRgbaCss(hex: HexColor, alpha = 1): string {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean;
  const num = Number.parseInt(full.slice(0, 6), 16);
  const r = (num >> 16) & 0xff;
  const g = (num >> 8) & 0xff;
  const b = num & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
