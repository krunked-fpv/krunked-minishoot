import {
  LOCAL_PACK_MOUNT_PREFIX,
  RACE_MUSIC_LOOP_SECONDS,
  type AssetAudioEntry,
  type AssetManifest,
  type MusicClipId,
  type PostFxBiomeId,
  type SfxId,
} from '../contracts';

export type SfxCategory =
  | 'weapon'
  | 'movement'
  | 'impact'
  | 'explosion'
  | 'pickup'
  | 'progression'
  | 'world'
  | 'boss'
  | 'race_arena'
  | 'ui';

export type MusicMood =
  | 'title'
  | 'town'
  | 'exploration'
  | 'underground'
  | 'dungeon'
  | 'sacred'
  | 'combat'
  | 'boss'
  | 'race'
  | 'ending';

export interface SfxManifestEntry {
  readonly id: SfxId;
  readonly category: SfxCategory;
  readonly volume: number;
  readonly pitchMin: number;
  readonly pitchMax: number;
  readonly cooldownMs: number;
  readonly maxPolyphony: number;
  readonly spatial: boolean;
  readonly loop?: boolean;
  readonly retailAliases: readonly string[];
}

export interface MusicManifestEntry {
  readonly id: MusicClipId;
  readonly mood: MusicMood;
  readonly volume: number;
  readonly bpm: number;
  readonly loopDurationSeconds?: number;
  readonly crossfadeSeconds: number;
  readonly maxLayers?: number;
  readonly retailAliases: readonly string[];
}

export type CustomAudioResolver = (
  id: SfxId | MusicClipId,
  kind: 'sfx' | 'music',
  retailAliases: readonly string[],
) => string | null | undefined;

export const TOWN_LOOP_SECONDS = 36.09 as const;
/** Backward-compatible alias for `TOWN_LOOP_SECONDS` (36.09s exact cycle). */
export const TOWN_MUSIC_LOOP_SECONDS = TOWN_LOOP_SECONDS;
export const TOWN_LAYER_CROSSFADE_SECONDS = 0.6 as const;
export const RACE_TIER_CROSSFADE_SECONDS = 0.25 as const;

export const TOWN_STEM_IDS = [
  'TownA',
  'TownB',
  'TownC',
  'TownD',
  'TownE',
  'TownSing',
] as const;

export type TownStemId = (typeof TOWN_STEM_IDS)[number];
export type TownStemStates = Record<TownStemId, boolean>;

export const BIOME_MUSIC_CLIP_MAP: Record<PostFxBiomeId, MusicClipId> = {
  Overworld: 'Overworld',
  Cave: 'Cave',
  Dungeon: 'Dungeon',
  Desert: 'Desert',
  Tower: 'Tower',
  Temple: 'Temple',
  Forest: 'Forest',
  Town: 'Town',
  SunkenCity: 'SunkenCity',
  Junkyard: 'Junkyard',
  Void: 'Void',
  Sewer: 'Sewer',
  Abyss: 'Abyss',
  Sanctuary: 'Sanctuary',
  Swamp: 'Swamp',
  Snow: 'Snow',
  DeadVillage: 'DeadVillage',
  Primordial: 'Primordial',
  Shop: 'Shop',
  JunkyardCave: 'Cave',
  BeachCave: 'Cave',
  TowerSpirit: 'TowerSpirit',
  CaveRace: 'Race',
  Cemetery: 'Cemetery',
  SwampCave: 'Cave',
  Arena: 'Arena',
} as const;

export const SFX_MANIFEST = {
  // --- Weapons ---
  PlayerGunA: {
    id: 'PlayerGunA',
    category: 'weapon',
    volume: 0.38,
    pitchMin: 0.94,
    pitchMax: 1.07,
    cooldownMs: 36,
    maxPolyphony: 5,
    spatial: true,
    retailAliases: ['PlayerGun', 'pm_ag_18_1_abstract_guns'],
  },
  PlayerGunB: {
    id: 'PlayerGunB',
    category: 'weapon',
    volume: 0.36,
    pitchMin: 0.95,
    pitchMax: 1.08,
    cooldownMs: 36,
    maxPolyphony: 5,
    spatial: true,
    retailAliases: ['pm_ag_19_1_abstract_guns', 'PlayerGun'],
  },
  PlayerGunSupershot: {
    id: 'PlayerGunSupershot',
    category: 'weapon',
    volume: 0.56,
    pitchMin: 0.96,
    pitchMax: 1.05,
    cooldownMs: 55,
    maxPolyphony: 4,
    spatial: true,
    retailAliases: ['Supershot1', 'Supershot2'],
  },
  PlayerGunPrimordial: {
    id: 'PlayerGunPrimordial',
    category: 'weapon',
    volume: 0.68,
    pitchMin: 0.95,
    pitchMax: 1.04,
    cooldownMs: 85,
    maxPolyphony: 3,
    spatial: true,
    retailAliases: ['PlayerBulletPrimordialFire', 'PrimordialCrystal'],
  },

  // --- Movement & Surfaces ---
  PlayerDashRoll: {
    id: 'PlayerDashRoll',
    category: 'movement',
    volume: 0.52,
    pitchMin: 0.95,
    pitchMax: 1.06,
    cooldownMs: 70,
    maxPolyphony: 2,
    spatial: true,
    retailAliases: ['PlayerDash', 'PlayerDashLow'],
  },
  PlayerDashSwoosh: {
    id: 'PlayerDashSwoosh',
    category: 'movement',
    volume: 0.44,
    pitchMin: 0.94,
    pitchMax: 1.08,
    cooldownMs: 70,
    maxPolyphony: 2,
    spatial: true,
    retailAliases: ['SwooshSingle', 'PlayerDash'],
  },
  PlayerDashSpirit: {
    id: 'PlayerDashSpirit',
    category: 'movement',
    volume: 0.58,
    pitchMin: 0.97,
    pitchMax: 1.05,
    cooldownMs: 80,
    maxPolyphony: 2,
    spatial: true,
    retailAliases: ['PlayerDashSpirit'],
  },
  BoostStart: {
    id: 'BoostStart',
    category: 'movement',
    volume: 0.5,
    pitchMin: 0.96,
    pitchMax: 1.04,
    cooldownMs: 120,
    maxPolyphony: 2,
    spatial: true,
    retailAliases: ['BoostStart'],
  },
  BoostLoop: {
    id: 'BoostLoop',
    category: 'movement',
    volume: 0.32,
    pitchMin: 0.98,
    pitchMax: 1.02,
    cooldownMs: 100,
    maxPolyphony: 1,
    spatial: false,
    loop: true,
    retailAliases: ['BoostLoopBurningLow'],
  },
  HoverLoop: {
    id: 'HoverLoop',
    category: 'movement',
    volume: 0.28,
    pitchMin: 0.98,
    pitchMax: 1.02,
    cooldownMs: 100,
    maxPolyphony: 1,
    spatial: false,
    loop: true,
    retailAliases: ['PlayerHoverWater', 'PlayerHoverWind'],
  },
  JumpOff: {
    id: 'JumpOff',
    category: 'movement',
    volume: 0.55,
    pitchMin: 0.95,
    pitchMax: 1.06,
    cooldownMs: 80,
    maxPolyphony: 2,
    spatial: true,
    retailAliases: ['Toing', 'FroggerJump'],
  },
  JumpLand: {
    id: 'JumpLand',
    category: 'movement',
    volume: 0.5,
    pitchMin: 0.94,
    pitchMax: 1.06,
    cooldownMs: 80,
    maxPolyphony: 2,
    spatial: true,
    retailAliases: ['Land Impact', 'ImpactGround', 'FroggerLand'],
  },
  WaterSplash: {
    id: 'WaterSplash',
    category: 'movement',
    volume: 0.58,
    pitchMin: 0.92,
    pitchMax: 1.08,
    cooldownMs: 90,
    maxPolyphony: 3,
    spatial: true,
    retailAliases: ['WaterSplash', 'WaterLand', 'water_splash_fist_punch'],
  },

  // --- Player Status & Powers ---
  PlayerGetHit: {
    id: 'PlayerGetHit',
    category: 'impact',
    volume: 0.72,
    pitchMin: 0.95,
    pitchMax: 1.04,
    cooldownMs: 120,
    maxPolyphony: 2,
    spatial: false,
    retailAliases: ['PlayerHurt1', 'PlayerHurt2'],
  },
  PlayerDie: {
    id: 'PlayerDie',
    category: 'explosion',
    volume: 0.82,
    pitchMin: 0.98,
    pitchMax: 1.02,
    cooldownMs: 250,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['PlayerDie', 'ExplosionCrystalPlayer1', 'ExplosionCrystalPlayer2'],
  },
  PlayerSpawn: {
    id: 'PlayerSpawn',
    category: 'world',
    volume: 0.62,
    pitchMin: 0.98,
    pitchMax: 1.02,
    cooldownMs: 200,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['PlayerSpawn'],
  },
  PlayerBomb: {
    id: 'PlayerBomb',
    category: 'explosion',
    volume: 0.84,
    pitchMin: 0.97,
    pitchMax: 1.03,
    cooldownMs: 200,
    maxPolyphony: 2,
    spatial: true,
    retailAliases: ['PlayerBomb', 'PlayerBombTop'],
  },
  SlowMotionIn: {
    id: 'SlowMotionIn',
    category: 'world',
    volume: 0.66,
    pitchMin: 0.99,
    pitchMax: 1.01,
    cooldownMs: 180,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['SlowMotionIn2'],
  },
  SlowMotionOut: {
    id: 'SlowMotionOut',
    category: 'world',
    volume: 0.6,
    pitchMin: 0.99,
    pitchMax: 1.01,
    cooldownMs: 180,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['SlowMotionOut3'],
  },
  EnergyEmpty: {
    id: 'EnergyEmpty',
    category: 'ui',
    volume: 0.5,
    pitchMin: 0.97,
    pitchMax: 1.03,
    cooldownMs: 240,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['EnergyEmpty'],
  },
  EnergyRecharged: {
    id: 'EnergyRecharged',
    category: 'ui',
    volume: 0.48,
    pitchMin: 0.98,
    pitchMax: 1.03,
    cooldownMs: 200,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['EnergyRecharged', 'EnergyRechargedB', 'EnergyRechargedPartially'],
  },

  // --- Combat Impacts & Procs ---
  ImpactDamageEnemy: {
    id: 'ImpactDamageEnemy',
    category: 'impact',
    volume: 0.42,
    pitchMin: 0.9,
    pitchMax: 1.12,
    cooldownMs: 28,
    maxPolyphony: 6,
    spatial: true,
    retailAliases: ['ImpactDamage', 'ImpactMuted1', 'ImpactMuted2'],
  },
  ImpactCritic: {
    id: 'ImpactCritic',
    category: 'impact',
    volume: 0.64,
    pitchMin: 0.96,
    pitchMax: 1.07,
    cooldownMs: 45,
    maxPolyphony: 4,
    spatial: true,
    retailAliases: ['ImpactCrit'],
  },
  ImpactSupershot: {
    id: 'ImpactSupershot',
    category: 'impact',
    volume: 0.52,
    pitchMin: 0.93,
    pitchMax: 1.07,
    cooldownMs: 36,
    maxPolyphony: 5,
    spatial: true,
    retailAliases: ['ImpactSupershot'],
  },
  ImpactPrimordial: {
    id: 'ImpactPrimordial',
    category: 'impact',
    volume: 0.7,
    pitchMin: 0.94,
    pitchMax: 1.05,
    cooldownMs: 65,
    maxPolyphony: 3,
    spatial: true,
    retailAliases: ['ImpactPrimordial', 'ImpactPrimordial2', 'ImpactDeepImpulse'],
  },
  BulletBlocked: {
    id: 'BulletBlocked',
    category: 'impact',
    volume: 0.48,
    pitchMin: 0.92,
    pitchMax: 1.1,
    cooldownMs: 40,
    maxPolyphony: 4,
    spatial: true,
    retailAliases: ['ImpactShield', 'BulletBouncer', 'ES_Impact Metal 7 - SFX Producer'],
  },
  Stun: {
    id: 'Stun',
    category: 'impact',
    volume: 0.56,
    pitchMin: 0.95,
    pitchMax: 1.08,
    cooldownMs: 85,
    maxPolyphony: 3,
    spatial: true,
    retailAliases: ['Stun', 'ShockStun5'],
  },
  ModuleProc: {
    id: 'ModuleProc',
    category: 'progression',
    volume: 0.62,
    pitchMin: 0.98,
    pitchMax: 1.04,
    cooldownMs: 120,
    maxPolyphony: 2,
    spatial: false,
    retailAliases: ['ModuleProc', 'PreventDeathFx'],
  },
  Rage: {
    id: 'Rage',
    category: 'progression',
    volume: 0.64,
    pitchMin: 0.97,
    pitchMax: 1.03,
    cooldownMs: 220,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['Rage'],
  },

  // --- Explosions ---
  ExplosionEnemy: {
    id: 'ExplosionEnemy',
    category: 'explosion',
    volume: 0.62,
    pitchMin: 0.9,
    pitchMax: 1.12,
    cooldownMs: 45,
    maxPolyphony: 5,
    spatial: true,
    retailAliases: [
      'ExplosionEnemy1.1',
      'ExplosionEnemy1.2',
      'ExplosionEnemy2.1',
      'ExplosionEnemy2.2',
      'ExplosionEnemy3.1',
    ],
  },
  ExplosionBoss: {
    id: 'ExplosionBoss',
    category: 'boss',
    volume: 0.88,
    pitchMin: 0.98,
    pitchMax: 1.02,
    cooldownMs: 250,
    maxPolyphony: 2,
    spatial: true,
    retailAliases: ['ExplosionBoss', 'BossFinalExplosion', 'ExplosionBossCrystal'],
  },
  ExplosionCrystal: {
    id: 'ExplosionCrystal',
    category: 'explosion',
    volume: 0.58,
    pitchMin: 0.92,
    pitchMax: 1.1,
    cooldownMs: 45,
    maxPolyphony: 4,
    spatial: true,
    retailAliases: ['ExplosionCrystal1.1', 'ExplosionCrystal2.1', 'ExplosionCrystal3'],
  },

  // --- Pickups & Currencies ---
  DropXpCollect: {
    id: 'DropXpCollect',
    category: 'pickup',
    volume: 0.42,
    pitchMin: 0.97,
    pitchMax: 1.05,
    cooldownMs: 26,
    maxPolyphony: 6,
    spatial: true,
    retailAliases: [
      'DropCollect1',
      'DropCollect2',
      'DropCollect3',
      'DropCollect4',
      'DropCollect5',
    ],
  },
  DropSuperCrystalCollect: {
    id: 'DropSuperCrystalCollect',
    category: 'pickup',
    volume: 0.56,
    pitchMin: 0.96,
    pitchMax: 1.06,
    cooldownMs: 40,
    maxPolyphony: 4,
    spatial: true,
    retailAliases: ['PickupJingleCrystal', 'TingCrystalin', 'TingCrystalinLit'],
  },
  DropHPCollect: {
    id: 'DropHPCollect',
    category: 'pickup',
    volume: 0.56,
    pitchMin: 0.97,
    pitchMax: 1.04,
    cooldownMs: 65,
    maxPolyphony: 3,
    spatial: true,
    retailAliases: ['PickupHpNewShard', 'PickupHpNewCrystal'],
  },
  DropEnergyCollect: {
    id: 'DropEnergyCollect',
    category: 'pickup',
    volume: 0.54,
    pitchMin: 0.97,
    pitchMax: 1.05,
    cooldownMs: 65,
    maxPolyphony: 3,
    spatial: true,
    retailAliases: ['BlueCrystalTones1', 'BlueCrystalTones2', 'BlueCrystalTones3'],
  },
  PickupCollect: {
    id: 'PickupCollect',
    category: 'pickup',
    volume: 0.6,
    pitchMin: 0.98,
    pitchMax: 1.03,
    cooldownMs: 80,
    maxPolyphony: 3,
    spatial: true,
    retailAliases: ['PickupCollect', 'PickupJingleItem', 'PickupJingleKey'],
  },
  PickupBuy: {
    id: 'PickupBuy',
    category: 'pickup',
    volume: 0.64,
    pitchMin: 0.98,
    pitchMax: 1.03,
    cooldownMs: 120,
    maxPolyphony: 2,
    spatial: false,
    retailAliases: ['PickupBuy', 'ItemToHud'],
  },
  PickupMajor: {
    id: 'PickupMajor',
    category: 'progression',
    volume: 0.74,
    pitchMin: 0.99,
    pitchMax: 1.01,
    cooldownMs: 250,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['PickupJingleMajorSkill', 'PickupJingleMajorCrystalBoss', 'MajorAchievement'],
  },
  ScarabCaught: {
    id: 'ScarabCaught',
    category: 'pickup',
    volume: 0.72,
    pitchMin: 0.99,
    pitchMax: 1.02,
    cooldownMs: 180,
    maxPolyphony: 2,
    spatial: false,
    retailAliases: ['ScarabCaught', 'PickupJingleScarab'],
  },

  // --- Progression & Stats ---
  LevelUp: {
    id: 'LevelUp',
    category: 'progression',
    volume: 0.76,
    pitchMin: 1.0,
    pitchMax: 1.0,
    cooldownMs: 250,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['PlayerLevelUp', 'LevelUp'],
  },
  StatsUp: {
    id: 'StatsUp',
    category: 'progression',
    volume: 0.58,
    pitchMin: 0.98,
    pitchMax: 1.04,
    cooldownMs: 60,
    maxPolyphony: 3,
    spatial: false,
    retailAliases: ['StatsUp'],
  },
  StatsDown: {
    id: 'StatsDown',
    category: 'progression',
    volume: 0.54,
    pitchMin: 0.98,
    pitchMax: 1.03,
    cooldownMs: 60,
    maxPolyphony: 3,
    spatial: false,
    retailAliases: ['StatsDown'],
  },
  StatsMaxed: {
    id: 'StatsMaxed',
    category: 'progression',
    volume: 0.72,
    pitchMin: 1.0,
    pitchMax: 1.0,
    cooldownMs: 160,
    maxPolyphony: 2,
    spatial: false,
    retailAliases: ['StatsMaxed', 'StatsPointTransmutationComplete'],
  },

  // --- World, NPCs & Bosses ---
  CheckpointActivation: {
    id: 'CheckpointActivation',
    category: 'world',
    volume: 0.7,
    pitchMin: 0.99,
    pitchMax: 1.01,
    cooldownMs: 250,
    maxPolyphony: 1,
    spatial: true,
    retailAliases: ['CheckpointActivate'],
  },
  NpcFreeJingle: {
    id: 'NpcFreeJingle',
    category: 'world',
    volume: 0.74,
    pitchMin: 1.0,
    pitchMax: 1.0,
    cooldownMs: 250,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['FamillyReunited', 'FamillyHappy', 'AcademicianHappyLonger'],
  },
  NpcGreet: {
    id: 'NpcGreet',
    category: 'world',
    volume: 0.56,
    pitchMin: 0.92,
    pitchMax: 1.1,
    cooldownMs: 150,
    maxPolyphony: 2,
    spatial: true,
    retailAliases: [
      'FamillyGreet',
      'MercantHubGreet',
      'NpcHealerGreet',
      'ExplorerGreet',
      'BlacksmithGreet',
      'AcademicianGreet',
      'TurtleGreet',
    ],
  },
  BossDoorOpen: {
    id: 'BossDoorOpen',
    category: 'boss',
    volume: 0.76,
    pitchMin: 0.98,
    pitchMax: 1.02,
    cooldownMs: 250,
    maxPolyphony: 1,
    spatial: true,
    retailAliases: ['BossDoorOpen', 'BossFinalDoorOpen', 'StrongDoorOpen'],
  },
  BossAppear: {
    id: 'BossAppear',
    category: 'boss',
    volume: 0.8,
    pitchMin: 0.99,
    pitchMax: 1.01,
    cooldownMs: 300,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['BossFinalIntro', 'EarthTremorBig', 'EnemyAppear'],
  },
  BossTransformB: {
    id: 'BossTransformB',
    category: 'boss',
    volume: 0.84,
    pitchMin: 0.99,
    pitchMax: 1.01,
    cooldownMs: 300,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['BossTransformB', 'BossFinalDarkAura'],
  },

  // --- Races, Arena & Secrets ---
  RaceTimerStart: {
    id: 'RaceTimerStart',
    category: 'race_arena',
    volume: 0.68,
    pitchMin: 1.0,
    pitchMax: 1.0,
    cooldownMs: 160,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['RaceTimerStart'],
  },
  RaceTime: {
    id: 'RaceTime',
    category: 'race_arena',
    volume: 0.58,
    pitchMin: 0.99,
    pitchMax: 1.02,
    cooldownMs: 65,
    maxPolyphony: 3,
    spatial: false,
    retailAliases: ['RaceTime1', 'RaceTime2', 'RaceTime3', 'RaceTime4', 'RaceTime5'],
  },
  RaceTimeVictory: {
    id: 'RaceTimeVictory',
    category: 'race_arena',
    volume: 0.76,
    pitchMin: 1.0,
    pitchMax: 1.0,
    cooldownMs: 250,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['RaceTimeVictory'],
  },
  RaceTimeDefeat: {
    id: 'RaceTimeDefeat',
    category: 'race_arena',
    volume: 0.7,
    pitchMin: 1.0,
    pitchMax: 1.0,
    cooldownMs: 250,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['RaceTimeDefeat'],
  },
  ArenaComplete: {
    id: 'ArenaComplete',
    category: 'race_arena',
    volume: 0.76,
    pitchMin: 1.0,
    pitchMax: 1.0,
    cooldownMs: 250,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['ArenaComplete'],
  },
  ArenaPerfect: {
    id: 'ArenaPerfect',
    category: 'race_arena',
    volume: 0.8,
    pitchMin: 1.0,
    pitchMax: 1.0,
    cooldownMs: 250,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['ArenaPerfect'],
  },
  Teleport: {
    id: 'Teleport',
    category: 'world',
    volume: 0.68,
    pitchMin: 0.98,
    pitchMax: 1.02,
    cooldownMs: 220,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['Teleport', 'Teleportation'],
  },
  Secret: {
    id: 'Secret',
    category: 'world',
    volume: 0.72,
    pitchMin: 1.0,
    pitchMax: 1.0,
    cooldownMs: 250,
    maxPolyphony: 1,
    spatial: false,
    retailAliases: ['Secret2', 'HiddenAreaOn'],
  },

  // --- UI & Menu ---
  MenuNavigation: {
    id: 'MenuNavigation',
    category: 'ui',
    volume: 0.44,
    pitchMin: 0.97,
    pitchMax: 1.04,
    cooldownMs: 32,
    maxPolyphony: 3,
    spatial: false,
    retailAliases: ['UITick', 'pm_fssf_ui_beep_9'],
  },
  MenuSubmit: {
    id: 'MenuSubmit',
    category: 'ui',
    volume: 0.56,
    pitchMin: 0.98,
    pitchMax: 1.02,
    cooldownMs: 55,
    maxPolyphony: 2,
    spatial: false,
    retailAliases: ['MenuSubmit', 'MenuSubmitLite'],
  },
  MenuCancel: {
    id: 'MenuCancel',
    category: 'ui',
    volume: 0.5,
    pitchMin: 0.98,
    pitchMax: 1.02,
    cooldownMs: 55,
    maxPolyphony: 2,
    spatial: false,
    retailAliases: ['MenuCancel', 'MenuCancelLite', 'pm_fssf_ui_close_3'],
  },
  Failure: {
    id: 'Failure',
    category: 'ui',
    volume: 0.56,
    pitchMin: 0.97,
    pitchMax: 1.03,
    cooldownMs: 120,
    maxPolyphony: 2,
    spatial: false,
    retailAliases: ['Failure'],
  },
} as const satisfies Record<SfxId, SfxManifestEntry>;

export const MUSIC_MANIFEST = {
  TitleScreen: {
    id: 'TitleScreen',
    mood: 'title',
    volume: 0.52,
    bpm: 88,
    crossfadeSeconds: 1.2,
    retailAliases: ['MainTitle'],
  },
  Overworld: {
    id: 'Overworld',
    mood: 'exploration',
    volume: 0.5,
    bpm: 118,
    crossfadeSeconds: 1.4,
    retailAliases: ['Overworld'],
  },
  Town: {
    id: 'Town',
    mood: 'town',
    volume: 0.54,
    bpm: 106.4,
    loopDurationSeconds: TOWN_LOOP_SECONDS,
    crossfadeSeconds: 1.4,
    maxLayers: 6,
    retailAliases: [
      "Minishoot' - Town A",
      "Minishoot' - Town B",
      "Minishoot' - Town C",
      "Minishoot' - Town D",
      "Minishoot' - Town E",
      "Minishoot' - Town Sing",
      "Minishoot' - Town Sing Echoes",
    ],
  },
  Shop: {
    id: 'Shop',
    mood: 'town',
    volume: 0.48,
    bpm: 112,
    crossfadeSeconds: 0.9,
    retailAliases: ['Shop'],
  },
  Cave: {
    id: 'Cave',
    mood: 'underground',
    volume: 0.48,
    bpm: 78,
    crossfadeSeconds: 1.5,
    retailAliases: ['Cave', 'AmbientCave'],
  },
  Dungeon: {
    id: 'Dungeon',
    mood: 'dungeon',
    volume: 0.52,
    bpm: 126,
    crossfadeSeconds: 1.2,
    retailAliases: ['Dungeon', 'DungeonOutside'],
  },
  Desert: {
    id: 'Desert',
    mood: 'exploration',
    volume: 0.5,
    bpm: 106,
    crossfadeSeconds: 1.4,
    retailAliases: ['Desert'],
  },
  Forest: {
    id: 'Forest',
    mood: 'exploration',
    volume: 0.48,
    bpm: 108,
    crossfadeSeconds: 1.4,
    retailAliases: ['Forest', 'AmbientForest'],
  },
  Swamp: {
    id: 'Swamp',
    mood: 'underground',
    volume: 0.48,
    bpm: 86,
    crossfadeSeconds: 1.4,
    retailAliases: ['Swamp', 'SwampCave'],
  },
  SunkenCity: {
    id: 'SunkenCity',
    mood: 'underground',
    volume: 0.48,
    bpm: 82,
    crossfadeSeconds: 1.5,
    retailAliases: ['SunkenCity'],
  },
  Junkyard: {
    id: 'Junkyard',
    mood: 'exploration',
    volume: 0.5,
    bpm: 122,
    crossfadeSeconds: 1.2,
    retailAliases: ['Junkyard', 'JunkyardCave'],
  },
  Sewer: {
    id: 'Sewer',
    mood: 'underground',
    volume: 0.48,
    bpm: 98,
    crossfadeSeconds: 1.4,
    retailAliases: ['AmbientSewer', 'Sewer'],
  },
  Abyss: {
    id: 'Abyss',
    mood: 'underground',
    volume: 0.5,
    bpm: 70,
    crossfadeSeconds: 1.8,
    retailAliases: ['Abyss', 'HeavyAmbient'],
  },
  Sanctuary: {
    id: 'Sanctuary',
    mood: 'sacred',
    volume: 0.52,
    bpm: 80,
    crossfadeSeconds: 1.6,
    retailAliases: ['Sanctuary'],
  },
  Tower: {
    id: 'Tower',
    mood: 'dungeon',
    volume: 0.54,
    bpm: 118,
    crossfadeSeconds: 1.2,
    retailAliases: ['Tower'],
  },
  TowerSpirit: {
    id: 'TowerSpirit',
    mood: 'sacred',
    volume: 0.52,
    bpm: 96,
    crossfadeSeconds: 1.4,
    retailAliases: ['TowerSpirit'],
  },
  Temple: {
    id: 'Temple',
    mood: 'sacred',
    volume: 0.52,
    bpm: 92,
    crossfadeSeconds: 1.5,
    retailAliases: ['Temple'],
  },
  Snow: {
    id: 'Snow',
    mood: 'exploration',
    volume: 0.48,
    bpm: 84,
    crossfadeSeconds: 1.6,
    retailAliases: ['SnowUpper', 'AmbientSnowA', 'AmbientSnowB'],
  },
  Void: {
    id: 'Void',
    mood: 'underground',
    volume: 0.5,
    bpm: 66,
    crossfadeSeconds: 1.8,
    retailAliases: ['Void', 'Void Battle'],
  },
  Cemetery: {
    id: 'Cemetery',
    mood: 'underground',
    volume: 0.48,
    bpm: 76,
    crossfadeSeconds: 1.6,
    retailAliases: ['Cemetery', 'AmbientCemetery'],
  },
  DeadVillage: {
    id: 'DeadVillage',
    mood: 'underground',
    volume: 0.48,
    bpm: 74,
    crossfadeSeconds: 1.6,
    retailAliases: ['DeadVillage'],
  },
  Primordial: {
    id: 'Primordial',
    mood: 'sacred',
    volume: 0.54,
    bpm: 88,
    crossfadeSeconds: 1.6,
    retailAliases: ['PrimordialBell', 'Mysterious'],
  },
  Arena: {
    id: 'Arena',
    mood: 'combat',
    volume: 0.56,
    bpm: 138,
    crossfadeSeconds: 0.8,
    retailAliases: ['Arena'],
  },
  Race: {
    id: 'Race',
    mood: 'race',
    volume: 0.56,
    bpm: 88.083,
    loopDurationSeconds: RACE_MUSIC_LOOP_SECONDS,
    crossfadeSeconds: 0.45,
    maxLayers: 5,
    retailAliases: ['Race'],
  },
  Battle: {
    id: 'Battle',
    mood: 'combat',
    volume: 0.55,
    bpm: 134,
    crossfadeSeconds: 0.75,
    retailAliases: ['Battle', 'Void Battle'],
  },
  BossMini: {
    id: 'BossMini',
    mood: 'boss',
    volume: 0.58,
    bpm: 142,
    crossfadeSeconds: 0.65,
    retailAliases: ['BossMini'],
  },
  Boss: {
    id: 'Boss',
    mood: 'boss',
    volume: 0.6,
    bpm: 150,
    crossfadeSeconds: 0.65,
    retailAliases: ['Boss'],
  },
  BossDarker: {
    id: 'BossDarker',
    mood: 'boss',
    volume: 0.62,
    bpm: 148,
    crossfadeSeconds: 0.6,
    retailAliases: ['BossDarker'],
  },
  BossTemple: {
    id: 'BossTemple',
    mood: 'boss',
    volume: 0.6,
    bpm: 136,
    crossfadeSeconds: 0.65,
    retailAliases: ['BossTemple'],
  },
  BossFinalA: {
    id: 'BossFinalA',
    mood: 'boss',
    volume: 0.64,
    bpm: 138,
    crossfadeSeconds: 0.55,
    retailAliases: ['BossFinalA'],
  },
  BossFinalB: {
    id: 'BossFinalB',
    mood: 'boss',
    volume: 0.66,
    bpm: 168,
    crossfadeSeconds: 0.35,
    retailAliases: ['BossFinalB'],
  },
  BossTrueLast: {
    id: 'BossTrueLast',
    mood: 'boss',
    volume: 0.66,
    bpm: 160,
    crossfadeSeconds: 0.7,
    retailAliases: ['BossTrueLastUpper'],
  },
  Ending: {
    id: 'Ending',
    mood: 'ending',
    volume: 0.54,
    bpm: 84,
    crossfadeSeconds: 1.8,
    retailAliases: ['Ending', 'BossFinalEnding'],
  },
  EndingTrue: {
    id: 'EndingTrue',
    mood: 'ending',
    volume: 0.56,
    bpm: 92,
    crossfadeSeconds: 1.8,
    retailAliases: ['EndingTrue'],
  },
  Credits: {
    id: 'Credits',
    mood: 'ending',
    volume: 0.56,
    bpm: 116,
    crossfadeSeconds: 1.5,
    retailAliases: ['Credits'],
  },
} as const satisfies Record<MusicClipId, MusicManifestEntry>;

export const ALL_SFX_IDS: readonly SfxId[] = Object.keys(SFX_MANIFEST) as SfxId[];
export const ALL_MUSIC_CLIP_IDS: readonly MusicClipId[] = Object.keys(
  MUSIC_MANIFEST,
) as MusicClipId[];

export function getSfxManifestEntry(id: SfxId): SfxManifestEntry {
  return SFX_MANIFEST[id];
}

export function getMusicManifestEntry(id: MusicClipId): MusicManifestEntry {
  return MUSIC_MANIFEST[id];
}

function normalizeClipKey(name: string): string {
  return name.trim().replace(/\.(ogg|wav|mp3|flac)$/i, '').toLowerCase();
}

function resolveDecodedAudioUrl(entry: AssetAudioEntry, mountPrefix: string): string | null {
  if (entry.audioFallback !== 'decoded') return null;
  const rawPath = entry.decodedPath?.trim();
  if (!rawPath) return null;
  if (/^(https?:|blob:|data:)/i.test(rawPath)) {
    return rawPath;
  }
  const normalizedPrefix = mountPrefix.endsWith('/') ? mountPrefix : `${mountPrefix}/`;
  const cleanRel = rawPath.replace(/^\/+/, '').replace(/\\/g, '/');
  if (!cleanRel || cleanRel.includes('..')) return null;
  return `${normalizedPrefix}${cleanRel}`;
}

/**
 * Builds a CustomAudioResolver backed by an extracted AssetManifest.
 * ONLY resolves entries explicitly marked `audioFallback === 'decoded'` with a valid
 * `decodedPath`; all procedural FSB5 entries return null so built-in Web Audio synthesis plays.
 */
export function createManifestAudioResolver(
  manifest: Pick<AssetManifest, 'audio'> | null | undefined,
  mountPrefix: string = LOCAL_PACK_MOUNT_PREFIX,
): CustomAudioResolver {
  const byName = new Map<string, string>();

  if (manifest && Array.isArray(manifest.audio)) {
    for (const entry of manifest.audio) {
      const url = resolveDecodedAudioUrl(entry, mountPrefix);
      if (!url) continue;
      const key = normalizeClipKey(entry.name);
      if (key && !byName.has(key)) {
        byName.set(key, url);
      }
    }
  }

  return (id, _kind, retailAliases) => {
    if (byName.size === 0) return null;
    const direct = byName.get(normalizeClipKey(id));
    if (direct) return direct;
    for (const alias of retailAliases) {
      const hit = byName.get(normalizeClipKey(alias));
      if (hit) return hit;
    }
    return null;
  };
}
