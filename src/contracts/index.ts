/**
 * Krunked Minishoot Adventures — Shared Core Contracts (Single Source of Truth)
 *
 * Zero external or DOM runtime dependencies. Imported by:
 *   - src/world/   (@worldcraft)
 *   - src/sim/     (@simcore)
 *   - src/render/  (@renderer)
 *   - src/input/   (@controls)
 *   - src/audio/   (@audio)
 *   - tools/       (@extractor)
 *   - tests/ & scripts/verify/ (@playtester)
 */

// ============================================================================
// 1. Core Simulation Clock, World Grid & Scale Constants
// ============================================================================

export const SIM_HZ = 50 as const;
export const FIXED_DT = 0.02 as const; // 1 / 50 s
export const MAX_ALLOWED_TIMESTEP = 0.1 as const;
export const MAX_SUBSTEPS = 5 as const;

export const GRID_CELL_SIZE = 2.0 as const;
export const OVERWORLD_MACRO_TILE_SIZE = 4.0 as const;
export const SPRITE_PPU = 100 as const;

export const RACE_MUSIC_LOOP_SECONDS = 2.7247 as const;
export const TOTAL_SPENDABLE_SP = 136 as const;
export const TOTAL_PORTAL_COUNT = 255 as const;
export const TOTAL_HP_PICKUPS = 28 as const;
export const TOTAL_ENERGY_PICKUPS = 8 as const;
export const TOTAL_SHOP_SUPER_CRYSTALS = 370 as const;
export const TOTAL_SHOP_SCARABS = 18 as const;
export const ARENA_STAGE_COUNT = 10 as const;
export const ARENA_BOSS_STAGE_INDEXES = [2, 5, 8, 9] as const;
export const ARENA_MEDALS_PER_STAGE = 2 as const;

export const INK_OUTLINE_HEX = '#270804' as const;
export const BG_DARK_HEX = '#140806' as const;
export const LOCAL_PACK_MOUNT_PREFIX = '/__minishoot_pack__/' as const;
export const SAVE_STORAGE_KEY = 'krunked_minishoot_save_v1' as const;
export const SAVE_SCHEMA_VERSION = 1 as const;
export const SAVE_SLOT_COUNT = 3 as const;

// ============================================================================
// 2. Geometry & Color Primitives
// ============================================================================

export type HexColor = string;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

// ============================================================================
// 3. Physics Layers (SRLayers) & Dual Player Colliders
// ============================================================================

export const SR_LAYERS = {
  Water: 4,
  WaterDeep: 6,
  PlayerHitbox: 11,
  Block: 14,
  Hole: 16,
  SurfaceSensor: 18,
  PlayerPhysic: 21,
  PlayerOffBlock: 22,
  BlockAlways: 23,
  Bridge: 25,
  EnemyShield: 26,
  BlockNotBullet: 31,
} as const;

export type SRLayerName = keyof typeof SR_LAYERS;
export type SRLayerId = (typeof SR_LAYERS)[SRLayerName];

export interface CapsuleColliderSpec {
  readonly shape: 'capsule';
  readonly width: number;
  readonly height: number;
  readonly layer: SRLayerId;
}

export interface CircleColliderSpec {
  readonly shape: 'circle';
  readonly radius: number;
  readonly layer: SRLayerId;
}

export const PLAYER_COLLIDERS = {
  hitbox: {
    shape: 'capsule',
    width: 0.35,
    height: 0.2,
    layer: SR_LAYERS.PlayerHitbox,
  } satisfies CapsuleColliderSpec,
  physic: {
    shape: 'capsule',
    width: 0.92,
    height: 0.8,
    layer: SR_LAYERS.PlayerPhysic,
  } satisfies CapsuleColliderSpec,
  surfaceSensor: {
    shape: 'circle',
    radius: 0.5,
    layer: SR_LAYERS.SurfaceSensor,
  } satisfies CircleColliderSpec,
} as const;

// ============================================================================
// 4. Movement Profiles, Dash, Springboards & Ship Visual Polish
// ============================================================================

export type MovementProfileId = 'baseMove' | 'boostMove' | 'waterMove';

export interface MovementProfileSpec {
  readonly id: MovementProfileId;
  readonly speedMin: number;
  readonly speedMax: number;
  readonly accel: number;
  readonly dashForce: number;
  readonly drag: number;
}

export const MOVEMENT_PROFILES: Record<MovementProfileId, MovementProfileSpec> = {
  baseMove: {
    id: 'baseMove',
    speedMin: 8.0,
    speedMax: 10.0,
    accel: 9.0,
    dashForce: 30.0,
    drag: 1.0,
  },
  boostMove: {
    id: 'boostMove',
    speedMin: 18.0,
    speedMax: 22.0,
    accel: 2.2,
    dashForce: 28.0,
    drag: 0.8,
  },
  waterMove: {
    id: 'waterMove',
    speedMin: 14.0,
    speedMax: 14.0,
    accel: 1.5,
    dashForce: 7.0,
    drag: 0.0,
  },
} as const;

export const MOVEMENT_CONSTANTS = {
  dashDuration: 0.35,
  dashCooldown: 0.45,
  dashEnergyCost: 0,
  boostHoldTime: 0.1,
  boostHoldTimePreDash: 0.05,
  rotateSpeed: 20.0,
  slowMoveFactor: 0.5,
  springboardJumpForce: 4.5,
  springboardJumpForceBoost: 10.0,
  springboardJumpOffDuration: 0.3,
  springboardJumpOffBoostDuration: 1.0,
  springboardJumpLandDuration: 0.3,
} as const;

export const SHIP_VISUAL_CONSTANTS = {
  leanFrameCount: 7, // indices -3..+3 (center 0)
  deltaAngleStep: [1.5, 2.5, 5.0] as readonly [number, number, number],
  strafeMagnitudeStep: [2.0, 4.0, 9.0] as readonly [number, number, number],
  dashBarrelRollFrames: 5,
} as const;

// ============================================================================
// 5. Weapons, Emitters, Bullet Radii, Homing & Combat Constants
// ============================================================================

export interface GunBarrelOffset {
  readonly lateralOffset: number;
  readonly forwardOffset: number;
  readonly angleDeg: number;
}

/** mainGun[0..4] corresponding to BulletNumber Lv 1..5 */
export const MAIN_GUN_EMITTERS: readonly (readonly GunBarrelOffset[])[] = [
  // Lv 1 (1 barrel)
  [{ forwardOffset: 0.371, lateralOffset: 0.0, angleDeg: 0 }],
  // Lv 2 (2 barrels)
  [
    { forwardOffset: 0.276, lateralOffset: -0.1, angleDeg: -1 },
    { forwardOffset: 0.276, lateralOffset: 0.1, angleDeg: 1 },
  ],
  // Lv 3 (3 barrels)
  [
    { forwardOffset: 0.376, lateralOffset: 0.0, angleDeg: 0 },
    { forwardOffset: 0.188, lateralOffset: -0.15, angleDeg: -3 },
    { forwardOffset: 0.188, lateralOffset: 0.15, angleDeg: 3 },
  ],
  // Lv 4 (4 barrels)
  [
    { forwardOffset: 0.388, lateralOffset: -0.07, angleDeg: -1 },
    { forwardOffset: 0.388, lateralOffset: 0.07, angleDeg: 1 },
    { forwardOffset: 0.188, lateralOffset: -0.21, angleDeg: -4 },
    { forwardOffset: 0.188, lateralOffset: 0.21, angleDeg: 4 },
  ],
  // Lv 5 (5 barrels)
  [
    { forwardOffset: 0.368, lateralOffset: 0.0, angleDeg: 0 },
    { forwardOffset: 0.258, lateralOffset: -0.1, angleDeg: -3 },
    { forwardOffset: 0.258, lateralOffset: 0.1, angleDeg: 3 },
    { forwardOffset: 0.158, lateralOffset: -0.2, angleDeg: -6 },
    { forwardOffset: 0.158, lateralOffset: 0.2, angleDeg: 6 },
  ],
] as const;

/** supershotExtra[0..2] cumulative +2 / +4 / +6 streams (up to 11 total with Lv5 mainGun) */
export const SUPERSHOT_EXTRA_EMITTERS: readonly (readonly GunBarrelOffset[])[] = [
  // Extra 1 (+2 streams)
  [
    { forwardOffset: 0.088, lateralOffset: -0.4, angleDeg: -5 },
    { forwardOffset: 0.088, lateralOffset: 0.4, angleDeg: 5 },
  ],
  // Extra 2 (+4 streams)
  [
    { forwardOffset: 0.088, lateralOffset: -0.4, angleDeg: -5 },
    { forwardOffset: 0.088, lateralOffset: 0.4, angleDeg: 5 },
    { forwardOffset: 0.088, lateralOffset: -0.45, angleDeg: -8 },
    { forwardOffset: 0.088, lateralOffset: 0.45, angleDeg: 8 },
  ],
  // Extra 3 (+6 streams -> 5 + 6 = 11 total)
  [
    { forwardOffset: 0.088, lateralOffset: -0.4, angleDeg: -5 },
    { forwardOffset: 0.088, lateralOffset: 0.4, angleDeg: 5 },
    { forwardOffset: 0.088, lateralOffset: -0.45, angleDeg: -8 },
    { forwardOffset: 0.088, lateralOffset: 0.45, angleDeg: 8 },
    { forwardOffset: 0.088, lateralOffset: -0.45, angleDeg: -11 },
    { forwardOffset: 0.088, lateralOffset: 0.45, angleDeg: 11 },
  ],
] as const;

export const BURST_EMITTER_CONFIG = {
  streamCount: 14,
  damageMultiplier: 0.7,
  speed: 7.0,
  range: 12.0,
  radius: 0.6,
} as const;

export const BULLET_RADII = {
  playerBullet: 0.13,
  playerRage: 0.13,
  playerSupershot: 0.25,
  playerSupershotExtra: 0.25,
  playerAlly: 0.25,
  playerPrimordial: 0.5,
  playerBurst: 0.6,
  enemySmall: 0.155,
  enemyMedium: 0.26,
  enemyBig: 0.5,
  enemyHuge: 0.9,
  bulletDeath: 0.9,
} as const;

export const COMBAT_CONSTANTS = {
  homingExponent: 1.2,
  mainBulletHomingRadiusBonus: 5.0,
  mainBulletHomingMaxAngleDeg: 16,
  weaponTargetScanAngleDeg: 12,
  supershotHomingConeDeg: 45,
  homingPowerNormal: 0.1,
  homingPowerRage: 0.07,
  homingPowerSupershot: 0.09,
  homingPowerPrimordial: 0.08,
  supershotFirerateMod: 0.6,
  supershotRangeMod: 1.2,
  primordialDamageMultiplier: 19,
  primordialFireDelayMultiplier: 1.8,
  rageDamageMultiplier: 1.4,
  rageCritChanceMultiplier: 2.5,
  critDamageMultiplier: 5.0,
  blueBulletChancePerPoint: 4.3,
  blueBulletStunDuration: 1.2,
  playerInvulnDuration: 1.0,
  hearthCrystalNegateChance: 0.15,
  bulletDeathDamage: 999,
  bulletDeathBombImmune: true,
  enemyBulletLifespanMax: 20.0,
  bossPhaseRecoveryDuration: 1.4,
  bulletSizeScaleMin: 0.9,
  bulletSizeScaleMax: 1.25,
} as const;

export type PlayerEmissionKind =
  | 'PlayerEmission'
  | 'PlayerEmissionSuper'
  | 'PlayerPrimordial'
  | 'PlayerBurst'
  | 'PlayerAlly'
  | 'PlayerBomb';

export type BulletKind =
  | 'player_normal'
  | 'player_rage'
  | 'player_supershot'
  | 'player_supershot_extra'
  | 'player_primordial'
  | 'player_burst'
  | 'player_ally'
  | 'enemy_small'
  | 'enemy_medium'
  | 'enemy_big'
  | 'enemy_huge'
  | 'enemy_aimed'
  | 'enemy_dark'
  | 'enemy_death';

export type BulletSize = 'Small' | 'Medium' | 'Big' | 'Huge';

/** Canonical 50 Hz homing steering alpha: 1 - (1 - power)^1.2 */
export function computeHomingAlpha50Hz(homingPower: number): number {
  const clamped = Math.max(0, Math.min(1, homingPower));
  return 1 - Math.pow(1 - clamped, COMBAT_CONSTANTS.homingExponent);
}

/** Canonical Retaliation/Overcharge radial burst per-projectile damage */
export function computeBurstDamage(
  bulletNumber: number,
  bulletDamage: number,
  fireRate: number,
): number {
  return bulletNumber * bulletDamage * fireRate * BURST_EMITTER_CONFIG.damageMultiplier;
}

/** Canonical low-HP threshold for Rage module: hpHearts <= (hpMaxHearts > 5 ? 2 : 1) */
export function isLowHpForRage(hpQuarters: number, hpMaxQuarters: number): boolean {
  const hpMaxHearts = Math.floor(hpMaxQuarters / 4);
  const thresholdHearts = hpMaxHearts > 5 ? 2 : 1;
  return hpQuarters > 0 && hpQuarters <= thresholdHearts * 4;
}

/** Crit & BlueBullet ONLY proc on PlayerEmission and PlayerEmissionSuper */
export function canProcCritOrBlueBullet(emission: PlayerEmissionKind): boolean {
  return emission === 'PlayerEmission' || emission === 'PlayerEmissionSuper';
}

// ============================================================================
// 6. Energy, HP, 11 Spendable Stats (136 SP), XP, Skills, Powers & Modules
// ============================================================================

export const ENERGY_CONSTANTS = {
  minPool: 2.0,
  maxPool: 10.0,
  stepPerPickup: 1.0,
  reloadDelay: 1.0,
  reloadSpeed: 1.5,
  buffer: 1.0,
  boostCostPerSec: 0.8,
  boostCostModuleMultiplier: 0.7, // 0.8 * 0.7 = 0.56 / s
  supershotCostPerBurst: 0.25,
} as const;

export const HP_CONSTANTS = {
  quartersPerHeart: 4,
  minHearts: 3,
  maxHearts: 10,
  minQuarters: 12,
  maxQuarters: 40,
  pickupsTotal: 28,
} as const;

export const XP_CONSTANTS = {
  basePerLevel: 100,
  xpGainModulePerLevel: 90,
  spPerLevel: 1,
} as const;

export const SPENDABLE_STAT_IDS = [
  'BulletDamage',
  'FireRate',
  'FireRange',
  'Supershot',
  'MoveSpeed',
  'BoostSpeed',
  'BulletSpeed',
  'CriticChance',
  'PowerBombLevel',
  'PowerSlowLevel',
  'PowerAllyLevel',
] as const;

export type SpendableStatId = (typeof SPENDABLE_STAT_IDS)[number];

export type NonSpendableStatId = 'Hp' | 'Energy' | 'BulletNumber';
export type AllStatId = SpendableStatId | NonSpendableStatId;

export interface StatSpec {
  readonly id: SpendableStatId;
  readonly label: string;
  readonly floorLevel: 0 | 1;
  readonly maxLevel: number;
  readonly minValue: number;
  readonly maxValue: number;
  /** SP cost indexed by target upgrade step (length === maxLevel; Power* index 0 is 0 because floor is 1) */
  readonly costs: readonly number[];
  readonly totalSp: number;
}

/** Exact retail 11 spendable stats totaling 136 SP */
export const SPENDABLE_STAT_SPECS: Record<SpendableStatId, StatSpec> = {
  BulletDamage: {
    id: 'BulletDamage',
    label: 'Bullet Damage',
    floorLevel: 0,
    maxLevel: 6,
    minValue: 1.0,
    maxValue: 6.0,
    costs: [2, 3, 5, 6, 7, 10],
    totalSp: 33,
  },
  FireRate: {
    id: 'FireRate',
    label: 'Fire Rate',
    floorLevel: 0,
    maxLevel: 5,
    minValue: 5.0,
    maxValue: 13.0,
    costs: [1, 3, 5, 6, 7],
    totalSp: 22,
  },
  FireRange: {
    id: 'FireRange',
    label: 'Fire Range',
    floorLevel: 0,
    maxLevel: 5,
    minValue: 5.5,
    maxValue: 12.5,
    costs: [1, 2, 5, 6, 7],
    totalSp: 21,
  },
  Supershot: {
    id: 'Supershot',
    label: 'Supershot',
    floorLevel: 0,
    maxLevel: 3,
    minValue: 0.0,
    maxValue: 3.0,
    costs: [4, 5, 6],
    totalSp: 15,
  },
  MoveSpeed: {
    id: 'MoveSpeed',
    label: 'Move Speed',
    floorLevel: 0,
    maxLevel: 3,
    minValue: 8.0,
    maxValue: 10.0,
    costs: [1, 3, 4],
    totalSp: 8,
  },
  BoostSpeed: {
    id: 'BoostSpeed',
    label: 'Boost Speed',
    floorLevel: 0,
    maxLevel: 3,
    minValue: 18.0,
    maxValue: 22.0,
    costs: [1, 2, 4],
    totalSp: 7,
  },
  BulletSpeed: {
    id: 'BulletSpeed',
    label: 'Bullet Speed',
    floorLevel: 0,
    maxLevel: 3,
    minValue: 16.0,
    maxValue: 20.0,
    costs: [1, 2, 3],
    totalSp: 6,
  },
  CriticChance: {
    id: 'CriticChance',
    label: 'Critical Chance',
    floorLevel: 0,
    maxLevel: 3,
    minValue: 0.0,
    maxValue: 15.0,
    costs: [1, 2, 3],
    totalSp: 6,
  },
  PowerBombLevel: {
    id: 'PowerBombLevel',
    label: 'Bomb Power',
    floorLevel: 1,
    maxLevel: 3,
    minValue: 1.0,
    maxValue: 3.0,
    costs: [0, 2, 4],
    totalSp: 6,
  },
  PowerSlowLevel: {
    id: 'PowerSlowLevel',
    label: 'Slow Power',
    floorLevel: 1,
    maxLevel: 3,
    minValue: 1.0,
    maxValue: 3.0,
    costs: [0, 2, 4],
    totalSp: 6,
  },
  PowerAllyLevel: {
    id: 'PowerAllyLevel',
    label: 'Ally Power',
    floorLevel: 1,
    maxLevel: 3,
    minValue: 1.0,
    maxValue: 3.0,
    costs: [0, 2, 4],
    totalSp: 6,
  },
} as const;

/** Retail integer lookup table for FireRange levels 0..5 */
export const FIRE_RANGE_BY_LEVEL = [6, 7, 8, 10, 11, 12] as const;

/** Cost in SP to upgrade `stat` from `currentLevel` to `currentLevel + 1` (null if locked or maxed). */
export function getStatUpgradeCost(stat: SpendableStatId, currentLevel: number): number | null {
  const spec = SPENDABLE_STAT_SPECS[stat];
  if (currentLevel < spec.floorLevel || currentLevel >= spec.maxLevel) return null;
  return spec.costs[currentLevel] ?? null;
}

/**
 * Exact numeric value for `stat` at integer `level`:
 * - FireRange uses integer lookup [6, 7, 8, 10, 11, 12]
 * - BulletSpeed, Supershot, and Power*Level return rounded integers (Power* allows 0 before Temple unlock)
 */
export function getStatValueAtLevel(stat: SpendableStatId, level: number): number {
  const spec = SPENDABLE_STAT_SPECS[stat];
  if (stat === 'FireRange') {
    const idx = Math.max(0, Math.min(FIRE_RANGE_BY_LEVEL.length - 1, Math.floor(level)));
    return FIRE_RANGE_BY_LEVEL[idx];
  }
  if (stat === 'PowerBombLevel' || stat === 'PowerSlowLevel' || stat === 'PowerAllyLevel') {
    return Math.max(0, Math.min(spec.maxLevel, Math.round(level)));
  }
  const clamped = Math.max(spec.floorLevel, Math.min(spec.maxLevel, Math.floor(level)));
  const span = spec.maxLevel - spec.floorLevel;
  if (span <= 0) return spec.minValue;
  const t = (clamped - spec.floorLevel) / span;
  const raw = spec.minValue + (spec.maxValue - spec.minValue) * t;
  if (stat === 'BulletSpeed' || stat === 'Supershot') {
    return Math.round(raw);
  }
  return raw;
}

export const SKILL_IDS = ['Boost', 'Dash', 'Supershot', 'Hover'] as const;
export type SkillId = (typeof SKILL_IDS)[number];

export const POWER_IDS = ['Bomb', 'Slow', 'Ally'] as const;
export type PowerId = (typeof POWER_IDS)[number];

export const POWER_CONSTANTS = {
  powerReloadIntervalMin: 0.35,
  reloadRateBase: 0.023,
  reloadRateOvercharge: 0.03,
  powerUseCost: 1.0,
  freePowerChance: 0.15,
  reloadRateMod: {
    Bomb: 0.58,
    Slow: 0.38,
    Ally: 0.25,
  },
  bombRadiiByLevel: [7, 9, 11, 13] as readonly [number, number, number, number],
  bombColliderDuration: 0.5,
  idolBombStunDuration: 3.0,
  slowPowerBase: 0.5,
  slowPowerIdol: 0.25,
  slowDurationBase: 2.25,
  slowDurationPerLevel: 2.0,
  allyAmmoBase: 20,
  allyAmmoPerLevel: 18,
  idolSecondAllyDelay: 0.4,
} as const;

/** Bomb AoE radius for Lv 0..3 -> [7, 9, 11, 13] */
export function computeBombRadius(level: number): number {
  const idx = Math.max(0, Math.min(3, Math.round(level)));
  return POWER_CONSTANTS.bombRadiiByLevel[idx];
}

/** Slow power duration: 2.25 + 2.0 * level */
export function computeSlowDuration(level: number): number {
  const clamped = Math.max(0, Math.min(3, Math.round(level)));
  return POWER_CONSTANTS.slowDurationBase + POWER_CONSTANTS.slowDurationPerLevel * clamped;
}

/** Ally drone ammo count: 20 + 18 * level */
export function computeAllyAmmo(level: number): number {
  const clamped = Math.max(0, Math.min(3, Math.round(level)));
  return POWER_CONSTANTS.allyAmmoBase + POWER_CONSTANTS.allyAmmoPerLevel * clamped;
}

export interface PowerSpec {
  readonly id: PowerId;
  readonly statId: 'PowerBombLevel' | 'PowerSlowLevel' | 'PowerAllyLevel';
  readonly idolModule: 'IdolBomb' | 'IdolSlow' | 'IdolAlly';
  readonly reloadRateMod: number;
  readonly useCost: number;
  readonly energyCost: number;
  readonly radiusByLevel?: readonly [number, number, number, number];
  readonly bombColliderDuration?: number;
  readonly idolBombStunDuration?: number;
  readonly damageByLevel?: readonly [number, number, number, number];
  readonly slowPowerBase?: number;
  readonly slowPowerIdol?: number;
  readonly durationByLevel?: readonly [number, number, number, number];
  readonly ammoByLevel?: readonly [number, number, number, number];
  readonly idolSecondAllyDelay?: number;
}

export const POWER_SPECS: Record<PowerId, PowerSpec> = {
  Bomb: {
    id: 'Bomb',
    statId: 'PowerBombLevel',
    idolModule: 'IdolBomb',
    reloadRateMod: POWER_CONSTANTS.reloadRateMod.Bomb,
    useCost: POWER_CONSTANTS.powerUseCost,
    energyCost: 0,
    radiusByLevel: POWER_CONSTANTS.bombRadiiByLevel,
    bombColliderDuration: POWER_CONSTANTS.bombColliderDuration,
    idolBombStunDuration: POWER_CONSTANTS.idolBombStunDuration,
    damageByLevel: [18, 28, 44, 68],
  },
  Slow: {
    id: 'Slow',
    statId: 'PowerSlowLevel',
    idolModule: 'IdolSlow',
    reloadRateMod: POWER_CONSTANTS.reloadRateMod.Slow,
    useCost: POWER_CONSTANTS.powerUseCost,
    energyCost: 0,
    slowPowerBase: POWER_CONSTANTS.slowPowerBase,
    slowPowerIdol: POWER_CONSTANTS.slowPowerIdol,
    durationByLevel: [2.25, 4.25, 6.25, 8.25],
  },
  Ally: {
    id: 'Ally',
    statId: 'PowerAllyLevel',
    idolModule: 'IdolAlly',
    reloadRateMod: POWER_CONSTANTS.reloadRateMod.Ally,
    useCost: POWER_CONSTANTS.powerUseCost,
    energyCost: 0,
    ammoByLevel: [20, 38, 56, 74],
    idolSecondAllyDelay: POWER_CONSTANTS.idolSecondAllyDelay,
  },
} as const;

export const MODULE_IDS = [
  'IdolBomb',
  'IdolSlow',
  'IdolAlly',
  'BoostCost',
  'XpGain',
  'HpDrop',
  'PrimordialCrystal',
  'HearthCrystal',
  'SpiritDash',
  'BlueBullet',
  'Overcharge',
  'CollectableScan',
  'Rage',
  'Retaliation',
  'FreePower',
  'Compass',
  'Teleport',
] as const;

export type ModuleId = (typeof MODULE_IDS)[number];

// ============================================================================
// 7. Difficulty, Enemy Scaling, 20 Families & 21 Bosses
// ============================================================================

export const DIFFICULTY_IDS = ['Explorer', 'Original', 'Advanced'] as const;
export type DifficultyId = (typeof DIFFICULTY_IDS)[number];

export interface DifficultyModifiers {
  readonly id: DifficultyId;
  readonly label: string;
  readonly enemyHpMultiplier: number;
  readonly enemyBulletSpeedMultiplier: number;
  readonly enemyPatternSpeedMultiplier: number;
  /** Alias of enemyPatternSpeedMultiplier */
  readonly enemyFireRateMultiplier: number;
  readonly enemyMovingSpeedMultiplier: number;
  readonly playerDamageMultiplier: number;
  readonly enemyAnticipationFactor: number;
}

export const DIFFICULTY_MODIFIERS: Record<DifficultyId, DifficultyModifiers> = {
  Explorer: {
    id: 'Explorer',
    label: 'Explorer',
    enemyHpMultiplier: 0.75,
    enemyBulletSpeedMultiplier: 0.7,
    enemyPatternSpeedMultiplier: 0.7,
    enemyFireRateMultiplier: 0.7,
    enemyMovingSpeedMultiplier: 0.8,
    playerDamageMultiplier: 0.5,
    enemyAnticipationFactor: 0.4,
  },
  Original: {
    id: 'Original',
    label: 'Original',
    enemyHpMultiplier: 1.0,
    enemyBulletSpeedMultiplier: 1.0,
    enemyPatternSpeedMultiplier: 1.0,
    enemyFireRateMultiplier: 1.0,
    enemyMovingSpeedMultiplier: 1.0,
    playerDamageMultiplier: 1.0,
    enemyAnticipationFactor: 0.75,
  },
  Advanced: {
    id: 'Advanced',
    label: 'Advanced',
    enemyHpMultiplier: 1.3,
    enemyBulletSpeedMultiplier: 1.4,
    enemyPatternSpeedMultiplier: 1.2,
    enemyFireRateMultiplier: 1.2,
    enemyMovingSpeedMultiplier: 1.2,
    playerDamageMultiplier: 1.0,
    enemyAnticipationFactor: 1.0,
  },
} as const;

export const ENEMY_HP_CONSTANTS = {
  hpBaseFactor: 1.4,
  hpFactor: 1.5,
  hpPowFactor: 0.145,
  hpSize1Factor: 1.0,
  hpSize2Factor: 1.5,
  hpSize3Factor: 2.0,
} as const;

export type EnemyTier = 1 | 2 | 3;
export type EnemySize = 'Small' | 'Medium' | 'Big';

/**
 * Exact Enemy HP scaling formula:
 * round((baseHp * 1.4 + baseHp * (level - 1) * 1.5 * level^(level * 0.145)) * sizeFactor)
 */
export function computeEnemyRuntimeHp(
  baseHp: number,
  level: number,
  size: EnemySize | number,
  difficultyMultiplier = 1.0,
): number {
  const safeLevel = Math.max(1, level);
  const sizeFactor =
    typeof size === 'number'
      ? size
      : size === 'Small'
        ? ENEMY_HP_CONSTANTS.hpSize1Factor
        : size === 'Medium'
          ? ENEMY_HP_CONSTANTS.hpSize2Factor
          : ENEMY_HP_CONSTANTS.hpSize3Factor;
  const raw =
    (baseHp * ENEMY_HP_CONSTANTS.hpBaseFactor +
      baseHp *
        (safeLevel - 1) *
        ENEMY_HP_CONSTANTS.hpFactor *
        Math.pow(safeLevel, safeLevel * ENEMY_HP_CONSTANTS.hpPowFactor)) *
    sizeFactor *
    difficultyMultiplier;
  return Math.max(1, Math.round(raw));
}

/** All 20 active retail enemy combat families */
export const ACTIVE_ENEMY_FAMILY_IDS = [
  'Shooter',
  'Creeper',
  'Fighter',
  'Doubler',
  'Stroller',
  'Piercer',
  'Spitter',
  'Blober',
  'Busher',
  'Squider',
  'Jarrer',
  'Crosser',
  'Dodger',
  'Sneaker',
  'Slider',
  'Frogger',
  'Bouncer',
  'Fisher',
  'Junker',
  'Timber',
] as const;

export type ActiveEnemyFamilyId = (typeof ACTIVE_ENEMY_FAMILY_IDS)[number];
export type EnemyFamilyId = ActiveEnemyFamilyId | 'Dungeon5BulletBlocker';

export type EnemyAiBehaviorKind =
  | 'follow_shoot'
  | 'grid_bounce'
  | 'strafe_dodge'
  | 'charge_ram'
  | 'sneak_teleport'
  | 'bush_ambush'
  | 'hopper_jump'
  | 'shield_front'
  | 'sniper_laser'
  | 'radial_turret'
  | 'blob_split'
  | 'bullet_blocker';

export interface EnemyArchetypeDef {
  readonly family: EnemyFamilyId;
  readonly displayName: string;
  readonly aiKind: EnemyAiBehaviorKind;
  readonly baseHp: number;
  readonly moveSpeed: number;
  readonly radiusBySize: readonly [number, number, number];
  readonly bulletKind: BulletKind;
  readonly bulletSpeed: number;
  readonly fireInterval: number;
  readonly burstCount: number;
  readonly spreadDeg: number;
  readonly xpReward: number;
  readonly crystalDropChance: number;
  readonly hasShield?: boolean;
  readonly invincibleBlocker?: boolean;
  readonly primaryColor: HexColor;
  readonly accentColor: HexColor;
}

export type BossCategory = 'miniboss' | 'dungeon_boss' | 'temple_boss' | 'final_boss' | 'true_last_boss' | 'hardcore_arena';

export type BossPatternKind =
  | 'spiral_barrage'
  | 'aimed_fan'
  | 'ring_pulse'
  | 'charge_dash'
  | 'summon_adds'
  | 'cross_beams'
  | 'death_orb_sweep'
  | 'shell_ricochet'
  | 'split_slime';

export interface BossPhaseDef {
  readonly phaseIndex: number;
  readonly hpThresholdRatio: number;
  readonly pattern: BossPatternKind;
  readonly secondaryPattern?: BossPatternKind;
  readonly fireRateMultiplier: number;
  readonly bulletSpeedMultiplier: number;
  readonly cleanBulletsOnEnter: boolean;
  readonly partToDestroy?: string;
}

export interface BossDef {
  readonly id: string;
  readonly displayName: string;
  readonly sceneId: SceneId;
  readonly category: BossCategory;
  readonly tier: EnemyTier;
  readonly size: EnemySize;
  readonly level: number;
  readonly baseHp: number;
  readonly runtimeHp: number;
  readonly radius: number;
  readonly isMiniBoss: boolean;
  readonly isFinalBoss: boolean;
  readonly isTrueLastBoss: boolean;
  readonly isHardcore: boolean;
  /** Boss4 sets fakeDeathAt: 3 and transitions from Form 1 -> Form 2 */
  readonly fakeDeathAt?: number;
  readonly hasSecondForm?: boolean;
  readonly phases: readonly BossPhaseDef[];
  readonly spawnPos: Vec2;
  readonly arenaStageIndex?: number;
  readonly achievementOnDefeat?: AchievementId;
  readonly primaryColor: HexColor;
  readonly accentColor: HexColor;
}

// ============================================================================
// 8. World Topology: 16 Scenes, 8 MapRegions, 20 NPCs, 22 Shop Items,
//    5 Races, 10 Arena Stages, 34 Achievements
// ============================================================================

export const SCENE_IDS = [
  '-Main',
  '-GlobalObjects',
  'Overworld',
  'Cave',
  'CaveExtra',
  'CaveArena',
  'Tower',
  'Dungeon1',
  'Dungeon2',
  'Dungeon3',
  'Dungeon4',
  'Dungeon5',
  'Temple1',
  'Temple2',
  'Temple3',
  'Snow',
] as const;

export type SceneId = (typeof SCENE_IDS)[number];

export const MAP_REGION_IDS = [
  'Green',
  'Beach',
  'Abyss',
  'Forest',
  'Desert',
  'Swamp',
  'SunkenCity',
  'Junkyard',
] as const;

export type MapRegionId = (typeof MAP_REGION_IDS)[number];
export type MapRegionOrNone = MapRegionId | 'None';
export type MapRegionState = 'Locked' | 'Unlocked' | 'Scanned';

export const NPC_IDS = [
  'Familly1',
  'Familly2',
  'Familly3',
  'Blacksmith',
  'Academician',
  'Explorer',
  'MercantHub',
  'UnchosenPurple',
  'UnchosenBlue',
  'UnchosenPurpleSnow',
  'MercantFrogger',
  '_Ermit',
  'PrimordialScarab',
  'Tiny',
  'Healer',
  'MercantBush',
  'MercantJar',
  'Turtle',
  'ScarabCollector',
  'Bard',
] as const;

export type NpcId = (typeof NPC_IDS)[number];

export const ACHIEVEMENT_IDS = [
  'BeatBoss1',
  'BeatBoss2',
  'BeatBoss3',
  'BeatBossBeach',
  'BeatBossFinal',
  'BeatBossSnaker',
  'BeatBossTrueLast',
  'CompleteGameEasy',
  'CompleteGameNormal',
  'CompleteGameHard',
  'CompleteArena',
  'DestroyBigEnemies',
  'DestroyCoconuts',
  'DestroyHouseJars',
  'DowngradeOnce',
  'FallInWater',
  'FallFrom5thFloor',
  'Find3Scarab',
  'FreeAllNpc',
  'FindAllScarabs',
  'FindAllModules',
  'FindModuleRage',
  'FindEnergyMaxInDoubleSecret',
  'ListenBard',
  'MeetPrimordialScarab',
  'ReadAllLore',
  'ReuniteFamilly',
  'UseGun',
  'WakeUpTree',
  'WakeUpTurtle',
  'WinRace',
  'WinAllRaces',
  'TheEnd',
  'AllArenaMedals',
] as const;

export type AchievementId = (typeof ACHIEVEMENT_IDS)[number];

export interface AchievementDef {
  readonly id: AchievementId;
  readonly title: string;
  readonly description: string;
  readonly hidden?: boolean;
}

export type CurrencyId = 'None' | 'SuperCrystal' | 'Scarab' | 'Lore';

export type PickupKind =
  | 'HpShard'
  | 'EnergyCore'
  | 'BulletNumber'
  | 'Skill'
  | 'Power'
  | 'Module'
  | 'MapFragment'
  | 'LoreTablet'
  | 'DungeonKey'
  | 'BossKey'
  | 'CrystalBoss'
  | 'Scarab'
  | 'SuperCrystal'
  | 'XpCrystal'
  | 'HpDrop'
  | 'EnergyDrop';

export interface ShopItemDef {
  readonly id: string;
  readonly merchantNpc: NpcId;
  readonly sceneId: SceneId;
  readonly displayName: string;
  readonly description: string;
  readonly currency: 'SuperCrystal' | 'Scarab';
  readonly price: number;
  readonly rewardKind: PickupKind;
  readonly rewardId?: string;
  readonly rewardAmount?: number;
  readonly pos: Vec2;
}

export interface RaceCheckpointDef {
  readonly index: number;
  readonly pos: Vec2;
  readonly radius: number;
}

export interface RaceCourseDef {
  readonly id: string;
  readonly displayName: string;
  readonly sceneId: SceneId;
  readonly regionId: MapRegionId;
  readonly musicLoopCount: number;
  /** Quantized exact duration: Number((musicLoopCount * 2.7247).toFixed(2)) */
  readonly durationSeconds: number;
  readonly checkpointCount: number;
  readonly checkpoints: readonly RaceCheckpointDef[];
  readonly rewardKind: PickupKind;
  readonly rewardId?: string;
}

export interface ArenaWaveDef {
  readonly waveIndex: number;
  readonly spawns: readonly EncounterSpawnDef[];
  readonly bossId?: string;
}

export interface ArenaStageDef {
  readonly stageIndex: number; // 0..9
  readonly displayName: string;
  readonly isBossStage: boolean; // true for indexes [2, 5, 8, 9]
  readonly hardcoreBossIds: readonly string[];
  readonly waves: readonly ArenaWaveDef[];
  readonly medalSlots: 2; // Standard Clear + Hitless Perfect
}

// ============================================================================
// 9. Biomes (26 Post-FX Profiles), Water Reflections (5) & Camera/Juice
// ============================================================================

export const WATER_TYPE_IDS = ['Normal', 'Blue', 'Soiled', 'Dungeon', 'Gold'] as const;
export type WaterTypeId = (typeof WATER_TYPE_IDS)[number];

export interface WaterReflectionColorSpec {
  readonly id: WaterTypeId;
  readonly baseColor: HexColor;
  readonly deepColor: HexColor;
  readonly reflectionColor: HexColor;
  readonly foamColor: HexColor;
  readonly reflectionAlpha: number;
}

export const WATER_REFLECTION_COLORS: Record<WaterTypeId, WaterReflectionColorSpec> = {
  Normal: {
    id: 'Normal',
    baseColor: '#3ba9d6',
    deepColor: '#2177a8',
    reflectionColor: '#1baa99',
    foamColor: '#dff8ff',
    reflectionAlpha: 0.502,
  },
  Blue: {
    id: 'Blue',
    baseColor: '#246eb9',
    deepColor: '#16457d',
    reflectionColor: '#008970',
    foamColor: '#c9e8ff',
    reflectionAlpha: 0.502,
  },
  Soiled: {
    id: 'Soiled',
    baseColor: '#4f7a52',
    deepColor: '#314f35',
    reflectionColor: '#60844e',
    foamColor: '#c7ddb8',
    reflectionAlpha: 0.502,
  },
  Dungeon: {
    id: 'Dungeon',
    baseColor: '#2f355c',
    deepColor: '#1b1f3a',
    reflectionColor: '#5e4d9c',
    foamColor: '#a6b0e0',
    reflectionAlpha: 0.502,
  },
  Gold: {
    id: 'Gold',
    baseColor: '#c99636',
    deepColor: '#8c611b',
    reflectionColor: '#e0b04a',
    foamColor: '#fff0bd',
    reflectionAlpha: 0.502,
  },
} as const;

/** All 26 active Biome Post-FX profiles */
export const POSTFX_BIOME_IDS = [
  'Overworld',
  'Cave',
  'Dungeon',
  'Desert',
  'Tower',
  'Temple',
  'Forest',
  'Town',
  'SunkenCity',
  'Junkyard',
  'Void',
  'Sewer',
  'Abyss',
  'Sanctuary',
  'Swamp',
  'Snow',
  'DeadVillage',
  'Primordial',
  'Shop',
  'JunkyardCave',
  'BeachCave',
  'TowerSpirit',
  'CaveRace',
  'Cemetery',
  'SwampCave',
  'Arena',
] as const;

export type PostFxBiomeId = (typeof POSTFX_BIOME_IDS)[number];
export type BiomeId = PostFxBiomeId | 'TownCave' | 'None';

export interface BiomePostFxProfile {
  readonly biome: PostFxBiomeId;
  readonly tint: HexColor;
  readonly ambientLight: HexColor;
  readonly ambientIntensity: number; // 0..1 (lower = darker cave/abyss relying on 2D radial lighting)
  readonly bloomThreshold: number;
  readonly bloomIntensity: number;
  readonly saturation: number;
  readonly contrast: number;
  readonly vignette: number;
  readonly fogDensity: number;
  readonly waterType: WaterTypeId;
  readonly groundPalette: readonly [HexColor, HexColor, HexColor, HexColor];
  /** 4-band terraced cliff palette (top sunlit rim -> deep #270804 base skirt) */
  readonly cliffBands: readonly [HexColor, HexColor, HexColor, HexColor];
  readonly outlineColor: HexColor;
  readonly musicClip: MusicClipId;
}

export const CAMERA_JUICE_CONSTANTS = {
  orthoMin: 9.0,
  orthoDefault: 10.5,
  orthoMax: 13.5,
  offsetForwards: 2.4,
  smoothFollow: 0.1,
  smoothForwards: 2.0,
  smoothZoom: 1.8,
  velOnTime: 0.5,
  smoothDampTimeFollow: 0.1,
  smoothDampTimeForwards: 2.0,
  smoothDampTimeZoom: 1.8,
  velocityOnTimeInfluence: 0.5,
  zoomPunches: {
    Bomb: { deltaOrtho: 1.5, duration: 0.6 },
    Dash: { deltaOrtho: -0.15, duration: 0.4 },
    Slow: { deltaOrtho: -2.0, duration: 10.05 },
    Supershot: { deltaOrtho: -0.1, duration: 0.065 },
    PreventDeath: { deltaOrtho: -3.0, duration: 1.0 },
  },
  shipShadowOffset: { x: 0.08, y: -0.15 },
  shadowOffsetX: 0.08,
  shadowOffsetY: -0.15,
  bulletShadowOffset: { x: 0.1, y: -0.1 },
  bulletShadowColor: '#1c0b09',
  bulletShadowAlpha: 0.718,
  tileShadowColor: '#651a0c',
  tileShadowAlpha: 0.1,
  tileDungeonShadowColor: '#1f0619',
  tileDungeonShadowAlpha: 0.14,
  hitstopScale: 0.05,
  hitstopDuration: 0.5,
  enemyShake: { strength: 0.2, duration: 0.5, vibrato: 10 },
  playerShake: { strength: 0.5, duration: 0.45, vibrato: 25 },
  slowMotionBloom: 1.0,
  slowMotionSaturation: -15.0,
} as const;

// ============================================================================
// 10. World Scene Schema Interfaces (@worldcraft -> @simcore & @renderer)
// ============================================================================

export type TileKind =
  | 'Empty'
  | 'Ground'
  | 'Cliff1'
  | 'Cliff2'
  | 'Cliff3'
  | 'Cliff4'
  | 'Wall'
  | 'WallLow'
  | 'Water'
  | 'WaterDeep'
  | 'Hole'
  | 'Bridge'
  | 'Springboard'
  | 'Hazard'
  | 'Portal'
  | 'BossDoor'
  | 'CrystalWall';

export interface PortalDef {
  readonly id: string;
  readonly fromScene: SceneId;
  readonly toScene: SceneId;
  readonly pos: Vec2;
  readonly targetPos: Vec2;
  readonly radius: number;
  readonly label?: string;
  readonly requiredSkill?: SkillId;
  readonly requiredKeyKind?: 'Normal' | 'Boss' | 'CrystalBoss' | 'Darker';
  readonly requiredKeyCount?: number;
  readonly oneWay?: boolean;
}

export interface CheckpointDef {
  readonly id: string;
  readonly sceneId: SceneId;
  readonly regionId: MapRegionOrNone;
  readonly pos: Vec2;
  readonly isTeleportBeacon: boolean;
  readonly displayName: string;
}

export interface SpringboardDef {
  readonly id: string;
  readonly pos: Vec2;
  readonly dir: Vec2;
  readonly requiresBoost?: boolean;
}

export interface WorldPickupDef {
  readonly id: string;
  readonly sceneId: SceneId;
  readonly pos: Vec2;
  readonly kind: PickupKind;
  readonly itemId?: string;
  readonly amount?: number;
  readonly hidden?: boolean;
  readonly secretGroup?: string;
}

export interface EncounterSpawnDef {
  readonly id: string;
  readonly family: EnemyFamilyId;
  readonly tier: EnemyTier;
  readonly size: EnemySize;
  readonly level: number;
  readonly pos: Vec2;
  readonly patrolRadius?: number;
  readonly arenaGroup?: string;
}

export interface NpcPlacementDef {
  readonly id: NpcId;
  readonly sceneId: SceneId;
  readonly pos: Vec2;
  readonly startsCrystalized: boolean;
  readonly rescueSceneId?: SceneId;
  readonly rescuePos?: Vec2;
  readonly displayName: string;
  readonly role: 'townsfolk' | 'merchant' | 'healer' | 'blacksmith' | 'explorer' | 'bard' | 'shrine' | 'special';
  readonly dialogLines: readonly string[];
}

export interface BiomeZoneDef {
  readonly id: string;
  readonly biome: PostFxBiomeId;
  readonly regionId: MapRegionOrNone;
  readonly bounds: Rect;
}

export interface SceneObstacleDef {
  readonly id: string;
  readonly bounds: Rect;
  readonly layer: SRLayerId;
  readonly tileKind: TileKind;
  readonly destructible?: boolean;
  readonly hp?: number;
  readonly cliffElevation?: 1 | 2 | 3 | 4;
}

export interface WorldSceneDef {
  readonly id: SceneId;
  readonly buildIndex: number;
  readonly displayName: string;
  readonly playable: boolean;
  readonly defaultBiome: PostFxBiomeId;
  readonly defaultRegion: MapRegionOrNone;
  readonly cellSize: number; // 2.0 (or 4.0 overworld macro grid)
  readonly bounds: Rect;
  readonly defaultSpawn: Vec2;
  readonly biomeZones: readonly BiomeZoneDef[];
  readonly obstacles: readonly SceneObstacleDef[];
  readonly springboards: readonly SpringboardDef[];
  readonly portals: readonly PortalDef[];
  readonly checkpoints: readonly CheckpointDef[];
  readonly pickups: readonly WorldPickupDef[];
  readonly enemies: readonly EncounterSpawnDef[];
  readonly bossIds: readonly string[];
  /** Dungeon4 contains BossDead4 shrine and ZERO live bosses */
  readonly hasDeadBossShrine?: boolean;
  readonly deadBossShrinePos?: Vec2;
  readonly npcs: readonly NpcPlacementDef[];
}

// ============================================================================
// 11. Input & Controls Contracts (@controls -> @simcore & @renderer)
// ============================================================================

export type InputDeviceKind =
  | 'keyboard_mouse'
  | 'xbox'
  | 'playstation'
  | 'switch'
  | 'gamepad_generic'
  | 'touch';

export type ControlModeType = 'Manual' | 'AimAssist' | 'AutoFire';

export type MenuNavAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'confirm'
  | 'cancel'
  | 'tabLeft'
  | 'tabRight';

export type ControlGlyphId =
  | 'move'
  | 'aim'
  | 'fire'
  | 'supershot'
  | 'dash'
  | 'boost'
  | 'power_bomb'
  | 'power_slow'
  | 'power_ally'
  | 'interact'
  | 'map'
  | 'upgrades'
  | 'pause'
  | 'confirm'
  | 'cancel';

export interface InputFrame {
  /** Normalized movement vector, magnitude in [0, 1] */
  moveX: number;
  moveY: number;
  /** Aim direction unit vector (or 0,0 if no explicit aim active) */
  aimX: number;
  aimY: number;
  /** True when aiming via mouse cursor in world space */
  aimUsingPointer: boolean;
  /** World-space cursor position when aimUsingPointer is true */
  pointerWorldX: number;
  pointerWorldY: number;
  fireHeld: boolean;
  supershotHeld: boolean;
  dashPressed: boolean;
  boostHeld: boolean;
  slowMoveHeld: boolean;
  powerBombPressed: boolean;
  powerSlowPressed: boolean;
  powerAllyPressed: boolean;
  teleportHold: boolean;
  interactPressed: boolean;
  pausePressed: boolean;
  mapPressed: boolean;
  upgradesPressed: boolean;
  menuNav: MenuNavAction | null;
  activeDevice: InputDeviceKind;
  touchActive: boolean;
}

export interface AxisBaselineState {
  readonly axisIndex: number;
  readonly restValue: number;
  readonly isTriggerAxis: boolean;
  readonly calibrated: boolean;
  readonly sampleCount: number;
}

export interface GamepadCalibrationReport {
  readonly gamepadId: string;
  readonly deviceKind: InputDeviceKind;
  readonly calibrated: boolean;
  readonly axes: readonly AxisBaselineState[];
}

export interface RumbleSpec {
  readonly durationMs: number;
  readonly strongMagnitude: number;
  readonly weakMagnitude: number;
}

export interface TouchStickVisual {
  readonly active: boolean;
  readonly originX: number;
  readonly originY: number;
  readonly knobX: number;
  readonly knobY: number;
  readonly radius: number;
}

export interface TouchOverlayState {
  /** Strictly false at boot; true ONLY after real touch input; resets to false on KB/Mouse/Gamepad */
  readonly touchActive: boolean;
  readonly moveStick: TouchStickVisual;
  readonly aimStick: TouchStickVisual;
  readonly supershotPressed: boolean;
  readonly dashPressed: boolean;
  readonly boostHeld: boolean;
}

// ============================================================================
// 12. Audio Identifiers (@audio & @simcore)
// ============================================================================

export type MusicClipId =
  | 'TitleScreen'
  | 'Overworld'
  | 'Town'
  | 'Shop'
  | 'Cave'
  | 'Dungeon'
  | 'Desert'
  | 'Forest'
  | 'Swamp'
  | 'SunkenCity'
  | 'Junkyard'
  | 'Sewer'
  | 'Abyss'
  | 'Sanctuary'
  | 'Tower'
  | 'TowerSpirit'
  | 'Temple'
  | 'Snow'
  | 'Void'
  | 'Cemetery'
  | 'DeadVillage'
  | 'Primordial'
  | 'Arena'
  | 'Race'
  | 'Battle'
  | 'BossMini'
  | 'Boss'
  | 'BossDarker'
  | 'BossTemple'
  | 'BossFinalA'
  | 'BossFinalB'
  | 'BossTrueLast'
  | 'Ending'
  | 'EndingTrue'
  | 'Credits';

export type SfxId =
  | 'PlayerGunA'
  | 'PlayerGunB'
  | 'PlayerGunSupershot'
  | 'PlayerGunPrimordial'
  | 'PlayerDashRoll'
  | 'PlayerDashSwoosh'
  | 'PlayerDashSpirit'
  | 'BoostStart'
  | 'BoostLoop'
  | 'HoverLoop'
  | 'JumpOff'
  | 'JumpLand'
  | 'WaterSplash'
  | 'PlayerGetHit'
  | 'PlayerDie'
  | 'PlayerSpawn'
  | 'PlayerBomb'
  | 'SlowMotionIn'
  | 'SlowMotionOut'
  | 'EnergyEmpty'
  | 'EnergyRecharged'
  | 'ImpactDamageEnemy'
  | 'ImpactCritic'
  | 'ImpactSupershot'
  | 'ImpactPrimordial'
  | 'BulletBlocked'
  | 'Stun'
  | 'ModuleProc'
  | 'Rage'
  | 'ExplosionEnemy'
  | 'ExplosionBoss'
  | 'ExplosionCrystal'
  | 'DropXpCollect'
  | 'DropSuperCrystalCollect'
  | 'DropHPCollect'
  | 'DropEnergyCollect'
  | 'PickupCollect'
  | 'PickupBuy'
  | 'PickupMajor'
  | 'ScarabCaught'
  | 'LevelUp'
  | 'StatsUp'
  | 'StatsDown'
  | 'StatsMaxed'
  | 'CheckpointActivation'
  | 'NpcFreeJingle'
  | 'NpcGreet'
  | 'BossDoorOpen'
  | 'BossAppear'
  | 'BossTransformB'
  | 'RaceTimerStart'
  | 'RaceTime'
  | 'RaceTimeVictory'
  | 'RaceTimeDefeat'
  | 'ArenaComplete'
  | 'ArenaPerfect'
  | 'Teleport'
  | 'Secret'
  | 'MenuNavigation'
  | 'MenuSubmit'
  | 'MenuCancel'
  | 'Failure';

// ============================================================================
// 13. Simulation Events (SimEvent)
// ============================================================================

export type SimEvent =
  | { type: 'sfx'; sfx: SfxId; pos?: Vec2; pitch?: number; volume?: number }
  | { type: 'music_change'; clip: MusicClipId; crossfadeSeconds?: number }
  | { type: 'rumble'; spec: RumbleSpec }
  | { type: 'camera_shake'; strength: number; duration: number; angleStrength?: number }
  | { type: 'camera_zoom_punch'; deltaOrtho: number; duration: number }
  | { type: 'hitstop'; duration: number }
  | { type: 'player_fired'; emission: PlayerEmissionKind; pos: Vec2; angle: number; bulletCount: number }
  | { type: 'player_dashed'; pos: Vec2; spiritDash: boolean }
  | { type: 'player_damaged'; amount: number; remainingQuarters: number; lethal: boolean }
  | { type: 'module_proc'; module: ModuleId; pos: Vec2 }
  | { type: 'enemy_hit'; enemyId: string; damage: number; crit: boolean; stunned: boolean; pos: Vec2 }
  | { type: 'enemy_killed'; enemyId: string; family: EnemyFamilyId; size: EnemySize; pos: Vec2; xp: number }
  | { type: 'boss_started'; bossId: string; displayName: string }
  | { type: 'boss_phase_changed'; bossId: string; phaseIndex: number; fakeDeath?: boolean }
  | { type: 'boss_defeated'; bossId: string; pos: Vec2 }
  | { type: 'pickup_collected'; kind: PickupKind; id: string; amount: number; pos: Vec2 }
  | { type: 'level_up'; newLevel: number; statsPoints: number }
  | { type: 'scene_transition'; fromScene: SceneId; toScene: SceneId; portalId: string }
  | { type: 'npc_freed'; npcId: NpcId; pos: Vec2 }
  | { type: 'shop_purchased'; itemId: string; merchantNpc: NpcId }
  | { type: 'race_started'; raceId: string; durationSeconds: number }
  | { type: 'race_checkpoint'; raceId: string; index: number; total: number }
  | { type: 'race_finished'; raceId: string; won: boolean; timeRemaining: number }
  | { type: 'arena_stage_started'; stageIndex: number }
  | { type: 'arena_stage_cleared'; stageIndex: number; hitless: boolean }
  | { type: 'achievement_unlocked'; achievementId: AchievementId }
  | { type: 'dialog_opened'; npcId: NpcId; lines: readonly string[] }
  | { type: 'toast'; text: string; tone?: 'info' | 'reward' | 'warning' | 'boss' };

// ============================================================================
// 14. Runtime Simulation State & Interpolation Snapshots
// ============================================================================

export type GameMode =
  | 'Title'
  | 'Intro'
  | 'Playing'
  | 'Paused'
  | 'Upgrades'
  | 'Map'
  | 'Shop'
  | 'Dialog'
  | 'ArenaSelect'
  | 'Victory'
  | 'Credits'
  | 'GameOver';

export interface PlayerSimState {
  pos: Vec2;
  prevPos: Vec2;
  vel: Vec2;
  angle: number; // radians
  prevAngle: number;
  aimAngle: number;
  leanFrame: number; // -3..+3 (7-frame ship lean)
  dashRollFrame: number; // 0..4 (5-frame barrel roll)
  activeProfile: MovementProfileId;

  // Health (quarter-hearts: 12..40) & Energy (2.0..10.0)
  hpQuarters: number;
  hpMaxQuarters: number;
  energy: number;
  energyMax: number;
  energyReloadDelayTimer: number;
  ranOutSupershoting: boolean;

  // Timers & state flags
  fireCooldown: number;
  dashTimer: number;
  dashCooldownTimer: number;
  boostHoldTimer: number;
  isBoosting: boolean;
  isHoveringWater: boolean;
  isSlowMoving: boolean;
  invulnTimer: number;
  hitFlashTimer: number;
  springboardTimer: number;
  springboardLandTimer: number;
  springboardBoosted: boolean;
  lastSafePos: Vec2;

  // Progression & inventory
  xpTotal: number;
  level: number;
  statsPoints: number;
  /** 0 before Cave weapon pickup; 1..5 maps to mainGun[0..4] */
  bulletNumberLevel: number;
  statsLevels: Record<SpendableStatId, number>;
  skills: Record<SkillId, boolean>;
  powersUnlocked: Record<PowerId, boolean>;
  modulesOwned: Record<ModuleId, boolean>;
  modulesEquipped: Record<ModuleId, boolean>;
  powerCharge: Record<PowerId, number>; // 0..1
  powerReloadCooldown: number;
  teleportHoldTimer: number;
  slowMoTimer: number;
  superCrystals: number;
  scarabs: number;
  loreTablets: number;
  dungeonKeys: Record<string, number>;
  bossKeys: Record<string, boolean>;
  crystalBossKeys: number;
}

export interface BulletEntity {
  id: number;
  kind: BulletKind;
  emission?: PlayerEmissionKind;
  fromPlayer: boolean;
  pos: Vec2;
  prevPos: Vec2;
  vel: Vec2;
  angle: number;
  radius: number;
  damage: number;
  age: number;
  maxAge: number;
  maxRange: number;
  distanceTraveled: number;
  homingPower: number;
  bombImmune: boolean;
  piercing: boolean;
  crit?: boolean;
  blueBullet?: boolean;
  color: HexColor;
}

export interface EnemyEntity {
  id: string;
  family: EnemyFamilyId;
  tier: EnemyTier;
  size: EnemySize;
  level: number;
  pos: Vec2;
  prevPos: Vec2;
  vel: Vec2;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  stunTimer: number;
  hitFlashTimer: number;
  fireCooldown: number;
  aiTimer: number;
  aiPhase: number;
  hidden: boolean;
  shieldAngle?: number;
  invincibleBlocker: boolean;
  spawnPos: Vec2;
  arenaGroup?: string;
}

export interface BossPartState {
  id: string;
  localOffset: Vec2;
  radius: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export interface BossRuntimeState {
  bossId: string;
  displayName: string;
  pos: Vec2;
  prevPos: Vec2;
  vel: Vec2;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  form: 1 | 2;
  phaseIndex: number;
  totalPhases?: number;
  fakeDeathTriggered: boolean;
  invincibleBetweenPhases: boolean;
  phaseRecoveryTimer: number;
  patternTimer: number;
  fireCooldown: number;
  hitFlashTimer: number;
  stunTimer: number;
  parts: BossPartState[];
  defeated: boolean;
}

export interface AllyDroneEntity {
  id: number;
  slotIndex: number; // 0..2
  pos: Vec2;
  prevPos: Vec2;
  angle: number;
  orbitAngle: number;
  fireCooldown: number;
  remainingSeconds: number;
}

export interface PickupDropEntity {
  id: string;
  kind: PickupKind;
  itemId?: string;
  amount: number;
  pos: Vec2;
  vel: Vec2;
  magnetized: boolean;
  age: number;
  persistentWorldId?: string;
}

export interface NpcEntity {
  id: NpcId;
  displayName: string;
  pos: Vec2;
  crystalized: boolean;
  role: NpcPlacementDef['role'];
  greetTimer: number;
  wobblePhase: number;
}

export interface DestructibleEntity {
  id: string;
  kind: 'crystal' | 'rock' | 'jar' | 'coconut' | 'bush' | 'crystal_wall';
  pos: Vec2;
  radius: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlashTimer: number;
  dropKind?: PickupKind;
}

export interface ActiveBombEntity {
  id: number;
  pos: Vec2;
  radius: number;
  maxRadius: number;
  elapsed: number;
  duration: number;
  damage: number;
  stunDuration: number;
  hitEnemyIds: string[];
}

export interface RaceRuntimeState {
  active: boolean;
  raceId: string | null;
  timeRemaining: number;
  durationSeconds: number;
  nextCheckpointIndex: number;
  totalCheckpoints: number;
  completedRaces: Record<string, boolean>;
}

export interface ArenaRuntimeState {
  active: boolean;
  stageIndex: number;
  waveIndex: number;
  tookDamageThisStage: boolean;
  stageCleared: boolean[]; // length 10
  stageHitless: boolean[]; // length 10
}

export interface CameraRuntimeState {
  pos: Vec2;
  prevPos: Vec2;
  orthoSize: number;
  prevOrthoSize: number;
  forwardOffset: Vec2;
  shakeOffset: Vec2;
  shakeAngle: number;
  shakeTimer: number;
  shakeDuration: number;
  shakeStrength: number;
  shakeAngleStrength: number;
  zoomPunchOffset: number;
  zoomPunchTimer: number;
}

export interface GameStatsRecord {
  playerDeaths: number;
  playtimeSeconds: number;
  scarabsCaught: number;
  coconutsDestroyed: number;
  enemiesDestroyed: number;
  size3Destroyed: number;
}

export interface DialogRuntimeState {
  npcId: NpcId;
  speakerName: string;
  lines: readonly string[];
  lineIndex: number;
}

export interface SimState {
  tick: number;
  simTime: number;
  rngState: number;
  mode: GameMode;
  slotIndex: number;
  difficulty: DifficultyId;
  difficultyLowestChosen: DifficultyId;
  hitstopTimer: number;
  slowMoTimeScale: number;

  sceneId: SceneId;
  biome: PostFxBiomeId;
  regionId: MapRegionOrNone;
  activeCheckpointId: string;

  player: PlayerSimState;
  bullets: BulletEntity[];
  enemies: EnemyEntity[];
  activeBoss: BossRuntimeState | null;
  allies: AllyDroneEntity[];
  pickups: PickupDropEntity[];
  npcs: NpcEntity[];
  destructibles: DestructibleEntity[];
  activeBombs: ActiveBombEntity[];
  events: SimEvent[];
  camera: CameraRuntimeState;
  race: RaceRuntimeState;
  arena: ArenaRuntimeState;
  dialog: DialogRuntimeState | null;
  activeMerchantNpc: NpcId | null;

  // Persistent world progression flags
  collectedWorldPickups: Record<string, boolean>;
  purchasedShopItems: Record<string, boolean>;
  defeatedBosses: Record<string, boolean>;
  freedNpcs: Record<NpcId, boolean>;
  unlockedRegions: Record<MapRegionId, MapRegionState>;
  discoveredCheckpoints: Record<string, boolean>;
  openedDoors: Record<string, boolean>;
  achievements: Record<AchievementId, boolean>;
  gameStats: GameStatsRecord;

  nextEntityUid: number;
  activeMusicClip: MusicClipId;
}

/** Lightweight pose snapshot used for decoupled 30/60/120 FPS interpolation */
export interface RenderEntityPose {
  readonly id: string | number;
  readonly x: number;
  readonly y: number;
  readonly angle: number;
}

export interface RenderSnapshot {
  readonly tick: number;
  readonly playerX: number;
  readonly playerY: number;
  readonly playerAngle: number;
  readonly cameraX: number;
  readonly cameraY: number;
  readonly cameraOrtho: number;
  readonly bullets: ReadonlyMap<number, RenderEntityPose>;
  readonly enemies: ReadonlyMap<string, RenderEntityPose>;
  readonly allies: ReadonlyMap<number, RenderEntityPose>;
  readonly boss: RenderEntityPose | null;
}

// ============================================================================
// 15. Render Settings, Game Options & Save Persistence Schemas
// ============================================================================

export type RenderFpsCap = 30 | 60 | 120 | 'uncapped';
export type RenderInterpolationMode = 'interpolated' | 'classic_50hz_snap';
export type ArtPackMode = 'builtin' | 'custom';
export type ColorBlindMode =
  | 'none'
  | 'protanopia'
  | 'deuteranopia'
  | 'tritanopia'
  | 'high_contrast';

export interface RenderSettings {
  fpsCap: RenderFpsCap;
  interpolationMode: RenderInterpolationMode;
  artPackMode: ArtPackMode;
  colorBlindMode: ColorBlindMode;
  screenShake: number; // 0..1
  screenFlash: boolean;
  lensDistortion: boolean;
  bloomEnabled: boolean;
  radialLightingEnabled: boolean;
  cursorSize: 'small' | 'medium' | 'large';
  showFpsOverlay: boolean;
}

export interface GameOptions {
  controlMode: ControlModeType;
  masterVolume: number; // 0..1
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  rumble: boolean;
  gameSpeed: number; // 0.5..1.0 accessibility speed multiplier
  invincibility: boolean;
  infiniteEnergy: boolean;
  keybinds: Record<string, string>;
  render: RenderSettings;
}

export interface PlayerSaveState {
  hpMaxQuarters: number;
  energyMax: number;
  xpTotal: number;
  level: number;
  statsPoints: number;
  bulletNumberLevel: number;
  statsLevels: Record<SpendableStatId, number>;
  skills: Record<SkillId, boolean>;
  powersUnlocked: Record<PowerId, boolean>;
  modulesOwned: Record<ModuleId, boolean>;
  modulesEquipped: Record<ModuleId, boolean>;
  superCrystals: number;
  scarabs: number;
  loreTablets: number;
  dungeonKeys: Record<string, number>;
  bossKeys: Record<string, boolean>;
  crystalBossKeys: number;
}

export interface WorldSaveState {
  currentScene: SceneId;
  currentCheckpoint: string;
  collectedWorldPickups: Record<string, boolean>;
  purchasedShopItems: Record<string, boolean>;
  defeatedBosses: Record<string, boolean>;
  freedNpcs: Record<NpcId, boolean>;
  unlockedRegions: Record<MapRegionId, MapRegionState>;
  discoveredCheckpoints: Record<string, boolean>;
  openedDoors: Record<string, boolean>;
  completedRaces: Record<string, boolean>;
  arenaStageCleared: boolean[];
  arenaStageHitless: boolean[];
  finalBossBeaten: boolean;
  trueLastBossBeaten: boolean;
  dungeon5Destroyed: boolean;
  creditsSeen: boolean;
}

export interface SaveSlotData {
  slotIndex: number;
  empty: boolean;
  updatedAtIso: string | null;
  difficulty: DifficultyId;
  difficultyLowestChosen: DifficultyId;
  accessibilityChanged: boolean;
  player: PlayerSaveState;
  world: WorldSaveState;
  gameStats: GameStatsRecord;
}

export interface SaveRootData {
  schemaVersion: number;
  lastSlotIndex: number;
  options: GameOptions;
  achievements: Record<AchievementId, boolean>;
  slots: [SaveSlotData, SaveSlotData, SaveSlotData];
}

// ============================================================================
// 16. Asset Manifest & Quantitative Oracle Contracts (@extractor -> runtime/CI)
// ============================================================================

export interface AssetTextureEntry {
  readonly name: string;
  readonly pathId: number;
  readonly sourceFile: string;
  readonly width: number;
  readonly height: number;
  readonly format: number;
  readonly formatName: string;
  readonly decoded: boolean;
  readonly relativePath?: string;
}

export interface AssetSpriteEntry {
  readonly name: string;
  readonly pathId: number;
  readonly sourceFile: string;
  readonly rect: Rect;
  readonly pivot: Vec2;
  readonly pixelsToUnits: number;
  readonly texturePathId?: number;
}

export interface AssetAudioEntry {
  readonly name: string;
  readonly pathId: number;
  readonly sourceFile: string;
  readonly channels: number;
  readonly frequency: number;
  readonly duration: number;
  readonly streamSource?: string;
  readonly audioFallback: 'procedural' | 'decoded';
  readonly decodedPath?: string;
}

export interface AssetManifest {
  readonly schemaVersion: number;
  readonly generatedAtIso: string;
  readonly gameVersion: string;
  readonly textureCount: number;
  readonly decodedTextureCount: number;
  readonly spriteCount: number;
  readonly audioCount: number;
  readonly audioFallbackCount: number;
  readonly textures: readonly AssetTextureEntry[];
  readonly sprites: readonly AssetSpriteEntry[];
  readonly audio: readonly AssetAudioEntry[];
}

export interface OracleRetailReceipts {
  readonly engineVersion: string;
  readonly sceneCount: number;
  readonly assemblyCSharpBytes: number;
  readonly assemblyCSharpSha256: string;
  readonly verifiedPathIds: Record<string, boolean>;
  readonly texture2dCount: number;
  readonly spriteCount: number;
  readonly audioClipCount: number;
}

export interface OracleReport {
  readonly provenance: 'extracted' | 'synthetic';
  readonly generatedAtIso: string;
  readonly receipts: OracleRetailReceipts;
  readonly simHz: number;
  readonly fixedDeltaTime: number;
  readonly gridCellSize: number;
  readonly spritePpu: number;
  readonly totalSp: number;
  readonly stats: readonly StatSpec[];
  readonly skills: readonly SkillId[];
  readonly powers: readonly PowerSpec[];
  readonly modules: readonly ModuleId[];
  readonly enemyFamilies: readonly EnemyFamilyId[];
  readonly bosses: readonly {
    readonly id: string;
    readonly sceneId: SceneId;
    readonly tier: EnemyTier;
    readonly size: EnemySize;
    readonly runtimeHp: number;
    readonly phases: number;
    readonly fakeDeathAt?: number;
    readonly isHardcore?: boolean;
  }[];
  readonly scenes: readonly SceneId[];
  readonly portalCount: number;
  readonly mapRegions: readonly MapRegionId[];
  readonly npcCount: number;
  readonly shopItemCount: number;
  readonly totalSuperCrystals: number;
  readonly totalScarabs: number;
  readonly races: readonly {
    readonly id: string;
    readonly loopCount: number;
    readonly durationSeconds: number;
    readonly checkpoints: number;
  }[];
  readonly arena: {
    readonly stageCount: number;
    readonly bossIndexes: readonly number[];
    readonly hardcoreBossCount: number;
    readonly medalsPerStage: number;
  };
  readonly achievementCount: number;
  readonly biomePostFxCount: number;
  readonly waterReflectionColors: readonly WaterTypeId[];
}

// ============================================================================
// 17. Debug & Automated QA Verification Bridge (@playtester & @renderer)
// ============================================================================

export interface DebugBridge {
  readonly version: string;
  readonly simHz: number;
  getState(): Readonly<SimState>;
  getStateHash(): string;
  getOptions(): Readonly<GameOptions>;
  getInputDevice(): InputDeviceKind;
  getTouchOverlayState(): TouchOverlayState;
  getGamepadCalibrations(): readonly GamepadCalibrationReport[];
  stepFixed(ticks: number, input?: Partial<InputFrame>): SimEvent[];
  warpToScene(sceneId: SceneId, pos?: Vec2): void;
  setDifficulty(difficulty: DifficultyId): void;
  grantSkill(skill: SkillId): void;
  grantModule(module: ModuleId, equip?: boolean): void;
  grantStatsPoints(amount: number): void;
  grantCurrency(currency: 'SuperCrystal' | 'Scarab', amount: number): void;
  setPlayerHpQuarters(quarters: number): void;
  setRenderSettings(patch: Partial<RenderSettings>): void;
  setArtPackMode(mode: ArtPackMode): void;
  triggerSyntheticTouch(active?: boolean): void;
  startRace(raceId: string): void;
  startArenaStage(stageIndex: number): void;
  saveNow(): void;
  resetSave(): void;
  getRenderMetrics(): {
    backend: 'webgl2' | 'canvas2d' | 'headless';
    fps: number;
    drawCalls: number;
    width: number;
    height: number;
    localPackLoaded: boolean;
  };
}

declare global {
  interface Window {
    __KRUNKED_DEBUG__?: DebugBridge;
  }
}

// ============================================================================
// 18. Default Factory Helpers (Zero-Mutation Safe Initializers)
// ============================================================================

export function createNeutralInputFrame(
  activeDevice: InputDeviceKind = 'keyboard_mouse',
): InputFrame {
  return {
    moveX: 0,
    moveY: 0,
    aimX: 1,
    aimY: 0,
    aimUsingPointer: false,
    pointerWorldX: 0,
    pointerWorldY: 0,
    fireHeld: false,
    supershotHeld: false,
    dashPressed: false,
    boostHeld: false,
    slowMoveHeld: false,
    powerBombPressed: false,
    powerSlowPressed: false,
    powerAllyPressed: false,
    teleportHold: false,
    interactPressed: false,
    pausePressed: false,
    mapPressed: false,
    upgradesPressed: false,
    menuNav: null,
    activeDevice,
    touchActive: false,
  };
}

export function createDefaultRenderSettings(): RenderSettings {
  return {
    fpsCap: 120,
    interpolationMode: 'interpolated',
    artPackMode: 'builtin',
    colorBlindMode: 'none',
    screenShake: 1.0,
    screenFlash: true,
    lensDistortion: false,
    bloomEnabled: true,
    radialLightingEnabled: true,
    cursorSize: 'medium',
    showFpsOverlay: false,
  };
}

export const DEFAULT_KEYBINDS: Record<string, string> = {
  moveUp: 'KeyW',
  moveDown: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  fire: 'Mouse0',
  supershot: 'Mouse2',
  dashBoost: 'Space',
  boost: 'ShiftLeft',
  slowMove: 'ControlLeft',
  powerBomb: 'KeyQ',
  powerSlow: 'KeyE',
  powerAlly: 'KeyR',
  interact: 'KeyF',
  teleport: 'KeyT',
  map: 'KeyM',
  upgrades: 'Tab',
  pause: 'Escape',
};

export function createDefaultGameOptions(): GameOptions {
  return {
    controlMode: 'Manual',
    masterVolume: 0.8,
    musicVolume: 0.7,
    sfxVolume: 0.85,
    rumble: true,
    gameSpeed: 1.0,
    invincibility: false,
    infiniteEnergy: false,
    keybinds: { ...DEFAULT_KEYBINDS },
    render: createDefaultRenderSettings(),
  };
}

/** Starting spendable stat levels (Power* start at 0 until Temple unlocks Lv1, at which point floor is 1). */
export function createDefaultSpendableStats(): Record<SpendableStatId, number> {
  return {
    BulletDamage: 0,
    FireRate: 0,
    FireRange: 0,
    Supershot: 0,
    MoveSpeed: 0,
    BoostSpeed: 0,
    BulletSpeed: 0,
    CriticChance: 0,
    PowerBombLevel: 0,
    PowerSlowLevel: 0,
    PowerAllyLevel: 0,
  };
}

export function createEmptyRecord<K extends string, V>(keys: readonly K[], value: V): Record<K, V> {
  const out = {} as Record<K, V>;
  for (const key of keys) {
    out[key] = value;
  }
  return out;
}

export function createEmptySaveSlot(
  slotIndex: number,
  difficulty: DifficultyId = 'Original',
): SaveSlotData {
  const unlockedRegions = createEmptyRecord(MAP_REGION_IDS, 'Locked' as MapRegionState);
  unlockedRegions.Green = 'Unlocked';

  return {
    slotIndex,
    empty: true,
    updatedAtIso: null,
    difficulty,
    difficultyLowestChosen: difficulty,
    accessibilityChanged: false,
    player: {
      hpMaxQuarters: HP_CONSTANTS.minQuarters,
      energyMax: ENERGY_CONSTANTS.minPool,
      xpTotal: 0,
      level: 1,
      statsPoints: 0,
      bulletNumberLevel: 0,
      statsLevels: createDefaultSpendableStats(),
      skills: createEmptyRecord(SKILL_IDS, false),
      powersUnlocked: createEmptyRecord(POWER_IDS, false),
      modulesOwned: createEmptyRecord(MODULE_IDS, false),
      modulesEquipped: createEmptyRecord(MODULE_IDS, false),
      superCrystals: 0,
      scarabs: 0,
      loreTablets: 0,
      dungeonKeys: {},
      bossKeys: {},
      crystalBossKeys: 0,
    },
    world: {
      currentScene: 'Cave',
      currentCheckpoint: 'CaveCheckpoint0',
      collectedWorldPickups: {},
      purchasedShopItems: {},
      defeatedBosses: {},
      freedNpcs: createEmptyRecord(NPC_IDS, false),
      unlockedRegions,
      discoveredCheckpoints: { CaveCheckpoint0: true },
      openedDoors: {},
      completedRaces: {},
      arenaStageCleared: Array.from({ length: ARENA_STAGE_COUNT }, () => false),
      arenaStageHitless: Array.from({ length: ARENA_STAGE_COUNT }, () => false),
      finalBossBeaten: false,
      trueLastBossBeaten: false,
      dungeon5Destroyed: false,
      creditsSeen: false,
    },
    gameStats: {
      playerDeaths: 0,
      playtimeSeconds: 0,
      scarabsCaught: 0,
      coconutsDestroyed: 0,
      enemiesDestroyed: 0,
      size3Destroyed: 0,
    },
  };
}

export function createDefaultSaveRoot(): SaveRootData {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    lastSlotIndex: 0,
    options: createDefaultGameOptions(),
    achievements: createEmptyRecord(ACHIEVEMENT_IDS, false),
    slots: [createEmptySaveSlot(0), createEmptySaveSlot(1), createEmptySaveSlot(2)],
  };
}
