import {
  computeEnemyRuntimeHp,
  type BossDef,
  type BossPatternKind,
  type BossPhaseDef,
  type SceneId,
} from '../contracts';

/**
 * Evenly spaced retail boss phase threshold:
 * round(1 - (phaseIndex + 1) / phaseCount, 2)
 */
export function computeBossPhaseThreshold(phaseIndex: number, totalPhases: number): number {
  if (totalPhases <= 1 || phaseIndex >= totalPhases - 1) return 0;
  return Math.round((1 - (phaseIndex + 1) / totalPhases) * 100) / 100;
}

function buildPhases(
  specs: readonly {
    pattern: BossPatternKind;
    secondaryPattern?: BossPatternKind;
    fireRateMultiplier: number;
    bulletSpeedMultiplier: number;
    cleanBulletsOnEnter?: boolean;
    partToDestroy?: string;
  }[],
): readonly BossPhaseDef[] {
  const total = specs.length;
  return specs.map((spec, idx) => ({
    phaseIndex: idx,
    hpThresholdRatio: computeBossPhaseThreshold(idx, total),
    pattern: spec.pattern,
    secondaryPattern: spec.secondaryPattern,
    fireRateMultiplier: spec.fireRateMultiplier,
    bulletSpeedMultiplier: spec.bulletSpeedMultiplier,
    cleanBulletsOnEnter: spec.cleanBulletsOnEnter ?? idx > 0,
    partToDestroy: spec.partToDestroy,
  }));
}

export interface BossChoreographySpec {
  readonly bossId: string;
  /** Only Dungeon1_Boss1 allows player bullet knockback; all others have mass 1000 immunity. */
  readonly knockbackEnabled: boolean;
  /** Retail invincibility pause (1.4s) between phases; MinibossSnaker sets false! */
  readonly invincibleBetweenPhases: boolean;
  /** Number of ring emitters (e.g. MinibossBusher = 32 blk=2, Boss2 = 25, Boss3 = 12, ScarabC = 40). */
  readonly ringEmitters: number;
  /** Gap width in emitter slots for dodging lanes (e.g. MinibossBusher blk=2). */
  readonly ringGapBlocks: number;
  readonly baseFireInterval: number;
  readonly baseBulletSpeed: number;
  readonly moveSpeed: number;
  readonly arenaRadius: number;
  readonly externalPartCount: number;
  readonly rewardXp: number;
  readonly rewardSuperCrystals: number;
  /** Bespoke movement archetype driving each boss's unmistakable feel */
  readonly moveStyle:
    | 'orbit'
    | 'serpentine'
    | 'busher_sway'
    | 'grid_hop'
    | 'sneak_blink'
    | 'fortress_to_core'
    | 'celestial_weave'
    | 'dreadnought';
}

/**
 * All 21 live bosses across the world with exact retail HP, level, phase counts,
 * even thresholds round(1 - (currPhase + 1)/phases, 2), and bespoke choreography!
 *
 * NOTE: Dungeon4 intentionally has ZERO live bosses (hosts only BossDead4 fallen guardian shrine).
 */
export const BOSS_DEFS: readonly BossDef[] = [
  // 1. Overworld — Miniboss Snaker (T1 Big, lv3, baseHp 200 -> 2495 HP, 14 phases, inv=false)
  {
    id: 'Overworld_Miniboss_Snaker',
    displayName: 'Meadow Snaker',
    sceneId: 'Overworld',
    category: 'miniboss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 200,
    runtimeHp: computeEnemyRuntimeHp(200, 3, 'Big'), // 2495
    radius: 1.55,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases(
      Array.from({ length: 14 }, (_, i) => ({
        pattern: i % 3 === 0 ? 'charge_dash' : i % 3 === 1 ? 'aimed_fan' : 'spiral_barrage',
        secondaryPattern: i >= 7 ? 'ring_pulse' : undefined,
        fireRateMultiplier: Number((1.0 + i * 0.045).toFixed(3)),
        bulletSpeedMultiplier: Number((1.0 + i * 0.025).toFixed(3)),
        cleanBulletsOnEnter: i > 0 && i % 2 === 0,
      })),
    ),
    spawnPos: { x: 46, y: 26 },
    achievementOnDefeat: 'BeatBossSnaker',
    primaryColor: '#e8c468',
    accentColor: '#e85f38',
  },

  // 2. Overworld — Miniboss Sheller (T3 Big, lv9, baseHp 13 -> 5525 HP, 1 phase, dark aimed + +-35/36 deg spirals)
  {
    id: 'Overworld_Miniboss_Sheller',
    displayName: 'Tide Sheller',
    sceneId: 'Overworld',
    category: 'miniboss',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 13,
    runtimeHp: computeEnemyRuntimeHp(13, 9, 'Big'), // 5525
    radius: 1.7,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      {
        pattern: 'shell_ricochet',
        secondaryPattern: 'aimed_fan',
        fireRateMultiplier: 1.15,
        bulletSpeedMultiplier: 1.1,
        cleanBulletsOnEnter: false,
      },
    ]),
    spawnPos: { x: 82, y: -44 },
    achievementOnDefeat: 'BeatBossBeach',
    primaryColor: '#403060',
    accentColor: '#9050c0',
  },

  // 3. Overworld — Miniboss Busher (T1 Big, lv3, baseHp 180 -> 2246 HP, 1 phase, 32-emitter ring w/ blk=2 gaps)
  {
    id: 'Overworld_Miniboss_Busher',
    displayName: 'Bramble Busher',
    sceneId: 'Overworld',
    category: 'miniboss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 180,
    runtimeHp: computeEnemyRuntimeHp(180, 3, 'Big'), // 2246
    radius: 1.65,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      {
        pattern: 'ring_pulse',
        secondaryPattern: 'aimed_fan',
        fireRateMultiplier: 1.05,
        bulletSpeedMultiplier: 1.0,
        cleanBulletsOnEnter: false,
      },
    ]),
    spawnPos: { x: -46, y: 24 },
    primaryColor: '#69a854',
    accentColor: '#f0b080',
  },

  // 4. Cave — Miniboss Blober (T3 Big, lv9, baseHp 12 -> 5100 HP, 2 phases, grid hops + sine streams)
  {
    id: 'Cave_Miniboss_Blober',
    displayName: 'Cavern Blober',
    sceneId: 'Cave',
    category: 'miniboss',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 12,
    runtimeHp: computeEnemyRuntimeHp(12, 9, 'Big'), // 5100
    radius: 1.75,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      {
        pattern: 'split_slime',
        secondaryPattern: 'ring_pulse',
        fireRateMultiplier: 1.02,
        bulletSpeedMultiplier: 1.0,
        cleanBulletsOnEnter: false,
      },
      {
        pattern: 'split_slime',
        secondaryPattern: 'spiral_barrage',
        fireRateMultiplier: 1.28,
        bulletSpeedMultiplier: 1.15,
        cleanBulletsOnEnter: true,
      },
    ]),
    spawnPos: { x: -34, y: 24 },
    primaryColor: '#403060',
    accentColor: '#c070f0',
  },

  // 5. Dungeon1 — Boss1 (T1 Big, lv3, baseHp 60 -> 749 HP, 5 phases, knockback-enabled!)
  {
    id: 'Dungeon1_Boss1',
    displayName: 'Crystalline Warden',
    sceneId: 'Dungeon1',
    category: 'dungeon_boss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 60,
    runtimeHp: computeEnemyRuntimeHp(60, 3, 'Big'), // 749
    radius: 1.85,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      {
        pattern: 'spiral_barrage',
        fireRateMultiplier: 1.0,
        bulletSpeedMultiplier: 1.0,
        cleanBulletsOnEnter: false,
      },
      {
        pattern: 'aimed_fan',
        secondaryPattern: 'ring_pulse',
        fireRateMultiplier: 1.15,
        bulletSpeedMultiplier: 1.08,
        cleanBulletsOnEnter: true,
      },
      {
        pattern: 'ring_pulse',
        secondaryPattern: 'spiral_barrage',
        fireRateMultiplier: 1.28,
        bulletSpeedMultiplier: 1.14,
        cleanBulletsOnEnter: true,
      },
      {
        pattern: 'cross_beams',
        secondaryPattern: 'aimed_fan',
        fireRateMultiplier: 1.38,
        bulletSpeedMultiplier: 1.2,
        cleanBulletsOnEnter: true,
      },
      {
        pattern: 'spiral_barrage',
        secondaryPattern: 'ring_pulse',
        fireRateMultiplier: 1.55,
        bulletSpeedMultiplier: 1.28,
        cleanBulletsOnEnter: true,
      },
    ]),
    spawnPos: { x: 0, y: 66 },
    achievementOnDefeat: 'BeatBoss1',
    primaryColor: '#f0e0b0',
    accentColor: '#f06030',
  },

  // 6. Dungeon2 — Boss2 (T1 Big, lv3, baseHp 470 -> 5864 HP, 6 phases, 25 emitters, Huge spirals + delayed rings)
  {
    id: 'Dungeon2_Boss2',
    displayName: 'Twin-Wing Sentinel',
    sceneId: 'Dungeon2',
    category: 'dungeon_boss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 470,
    runtimeHp: computeEnemyRuntimeHp(470, 3, 'Big'), // 5864
    radius: 1.95,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      { pattern: 'spiral_barrage', fireRateMultiplier: 1.02, bulletSpeedMultiplier: 1.0, cleanBulletsOnEnter: false },
      { pattern: 'ring_pulse', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.14, bulletSpeedMultiplier: 1.06 },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.24, bulletSpeedMultiplier: 1.12 },
      { pattern: 'cross_beams', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.34, bulletSpeedMultiplier: 1.18 },
      { pattern: 'charge_dash', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.44, bulletSpeedMultiplier: 1.24 },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.58, bulletSpeedMultiplier: 1.3 },
    ]),
    spawnPos: { x: 0, y: 74 },
    achievementOnDefeat: 'BeatBoss2',
    primaryColor: '#f04010',
    accentColor: '#f0b080',
  },

  // 7. Dungeon3 — Boss3 (T3 Big, lv9, baseHp 19 -> 8075 HP, 7 phases, 12 emitters, 3 parts, P5 spd=18 + P7 1.3s rush!)
  {
    id: 'Dungeon3_Boss3',
    displayName: 'Dune Dreadnought',
    sceneId: 'Dungeon3',
    category: 'dungeon_boss',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 19,
    runtimeHp: computeEnemyRuntimeHp(19, 9, 'Big'), // 8075
    radius: 2.15,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      { pattern: 'cross_beams', fireRateMultiplier: 1.0, bulletSpeedMultiplier: 1.0, partToDestroy: 'turret_left', cleanBulletsOnEnter: false },
      { pattern: 'spiral_barrage', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.12, bulletSpeedMultiplier: 1.06 },
      { pattern: 'ring_pulse', secondaryPattern: 'summon_adds', fireRateMultiplier: 1.22, bulletSpeedMultiplier: 1.12, partToDestroy: 'turret_right' },
      { pattern: 'shell_ricochet', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.32, bulletSpeedMultiplier: 1.18 },
      // P5 (index 4): blistering spd=18 fast streams!
      { pattern: 'aimed_fan', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.44, bulletSpeedMultiplier: 1.25, partToDestroy: 'core_crown' },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.54, bulletSpeedMultiplier: 1.3 },
      // P7 (index 6): 1.3s relentless rush!
      { pattern: 'charge_dash', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.66, bulletSpeedMultiplier: 1.36 },
    ]),
    spawnPos: { x: 0, y: 80 },
    achievementOnDefeat: 'BeatBoss3',
    primaryColor: '#403060',
    accentColor: '#f0a050',
  },

  // NOTE: Dungeon4 has ZERO live bosses (hosts only BossDead4 fallen guardian shrine + Dungeon4CrystalBoss pedestal).

  // 8. Dungeon5 — Boss4 (Final Boss, T3 Big, lv9, baseHp 40 -> 16,999 HP, 6 phases, fakeDeathAt: 3, 2 forms!)
  {
    id: 'Dungeon5_Boss4',
    displayName: 'Abyssal Sovereign',
    sceneId: 'Dungeon5',
    category: 'final_boss',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 40,
    runtimeHp: computeEnemyRuntimeHp(40, 9, 'Big'), // 16999
    radius: 2.25,
    isMiniBoss: false,
    isFinalBoss: true,
    isTrueLastBoss: false,
    isHardcore: false,
    fakeDeathAt: 3,
    hasSecondForm: true,
    phases: buildPhases([
      // Form 1 (Phases 0..2): Armored Fortress Emitter Citadel
      { pattern: 'cross_beams', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.06, bulletSpeedMultiplier: 1.06, cleanBulletsOnEnter: false },
      { pattern: 'spiral_barrage', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.18, bulletSpeedMultiplier: 1.12 },
      { pattern: 'ring_pulse', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.3, bulletSpeedMultiplier: 1.18 },
      // Phase 3 triggers fakeDeathAt: 3 -> Form 2 Unchained Dread Core with BulletDeath orbs!
      { pattern: 'death_orb_sweep', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.46, bulletSpeedMultiplier: 1.26 },
      { pattern: 'charge_dash', secondaryPattern: 'death_orb_sweep', fireRateMultiplier: 1.6, bulletSpeedMultiplier: 1.34 },
      { pattern: 'spiral_barrage', secondaryPattern: 'death_orb_sweep', fireRateMultiplier: 1.76, bulletSpeedMultiplier: 1.42 },
    ]),
    spawnPos: { x: 0, y: 80 },
    achievementOnDefeat: 'BeatBossFinal',
    primaryColor: '#301d4f',
    accentColor: '#b048ff',
  },

  // 9. Dungeon5 — Miniboss DarkerA (T3 Big, lv9, baseHp 6 -> 2550 HP, 1 phase)
  {
    id: 'Dungeon5_Miniboss_DarkerA',
    displayName: 'Umbral Sentinel Alpha',
    sceneId: 'Dungeon5',
    category: 'miniboss',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 6,
    runtimeHp: computeEnemyRuntimeHp(6, 9, 'Big'), // 2550
    radius: 1.6,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      {
        pattern: 'cross_beams',
        secondaryPattern: 'death_orb_sweep',
        fireRateMultiplier: 1.22,
        bulletSpeedMultiplier: 1.16,
        cleanBulletsOnEnter: false,
      },
    ]),
    spawnPos: { x: -24, y: 40 },
    primaryColor: '#362452',
    accentColor: '#a65ce6',
  },

  // 10. Dungeon5 — Miniboss DarkerB (T3 Big, lv9, baseHp 6 -> 2550 HP, 1 phase)
  {
    id: 'Dungeon5_Miniboss_DarkerB',
    displayName: 'Umbral Sentinel Beta',
    sceneId: 'Dungeon5',
    category: 'miniboss',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 6,
    runtimeHp: computeEnemyRuntimeHp(6, 9, 'Big'), // 2550
    radius: 1.6,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      {
        pattern: 'spiral_barrage',
        secondaryPattern: 'death_orb_sweep',
        fireRateMultiplier: 1.26,
        bulletSpeedMultiplier: 1.2,
        cleanBulletsOnEnter: false,
      },
    ]),
    spawnPos: { x: 24, y: 40 },
    primaryColor: '#362452',
    accentColor: '#c26eff',
  },

  // 11. Temple1 — Miniboss ScarabA (T1 Big, lv3, baseHp 60 -> 749 HP, 3 phases)
  {
    id: 'Temple1_Miniboss_ScarabA',
    displayName: 'Solar Scarab Guardian',
    sceneId: 'Temple1',
    category: 'temple_boss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 60,
    runtimeHp: computeEnemyRuntimeHp(60, 3, 'Big'), // 749
    radius: 1.7,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      {
        pattern: 'ring_pulse',
        fireRateMultiplier: 1.0,
        bulletSpeedMultiplier: 1.0,
        cleanBulletsOnEnter: false,
      },
      {
        pattern: 'aimed_fan',
        secondaryPattern: 'ring_pulse',
        fireRateMultiplier: 1.22,
        bulletSpeedMultiplier: 1.12,
        cleanBulletsOnEnter: true,
      },
      {
        pattern: 'spiral_barrage',
        secondaryPattern: 'cross_beams',
        fireRateMultiplier: 1.4,
        bulletSpeedMultiplier: 1.22,
        cleanBulletsOnEnter: true,
      },
    ]),
    spawnPos: { x: 0, y: 40 },
    primaryColor: '#e8c468',
    accentColor: '#fff0ad',
  },

  // 12. Temple2 — Miniboss ScarabB (T1 Big, lv3, baseHp 150 -> 1871 HP, 4 phases, Sneak + boomerang -13.5 bullets!)
  {
    id: 'Temple2_Miniboss_ScarabB',
    displayName: 'Chrono Scarab Guardian',
    sceneId: 'Temple2',
    category: 'temple_boss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 150,
    runtimeHp: computeEnemyRuntimeHp(150, 3, 'Big'), // 1871
    radius: 1.75,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      { pattern: 'aimed_fan', fireRateMultiplier: 1.06, bulletSpeedMultiplier: 1.06, cleanBulletsOnEnter: false },
      { pattern: 'spiral_barrage', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.2, bulletSpeedMultiplier: 1.12 },
      { pattern: 'ring_pulse', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.34, bulletSpeedMultiplier: 1.2 },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.48, bulletSpeedMultiplier: 1.28 },
    ]),
    spawnPos: { x: 0, y: 46 },
    primaryColor: '#76c9d4',
    accentColor: '#f5e193',
  },

  // 13. Temple3 — Miniboss ScarabC (T1 Big, lv3, baseHp 265 -> 3306 HP, 4 phases, 40-shot curving rings!)
  {
    id: 'Temple3_Miniboss_ScarabC',
    displayName: 'Aegis Scarab Guardian',
    sceneId: 'Temple3',
    category: 'temple_boss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 265,
    runtimeHp: computeEnemyRuntimeHp(265, 3, 'Big'), // 3306
    radius: 1.85,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      { pattern: 'ring_pulse', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.08, bulletSpeedMultiplier: 1.08, cleanBulletsOnEnter: false },
      { pattern: 'summon_adds', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.22, bulletSpeedMultiplier: 1.14 },
      { pattern: 'ring_pulse', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.36, bulletSpeedMultiplier: 1.22 },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.52, bulletSpeedMultiplier: 1.3 },
    ]),
    spawnPos: { x: 0, y: 48 },
    primaryColor: '#e8a848',
    accentColor: '#88f0e0',
  },

  // 14. Snow — BossTrueLast (T3 Big, lv9, baseHp 32 -> 13,599 HP, 8 phases, 75-shot 180° curtains, curving ribbons, BulletDeath!)
  {
    id: 'Snow_BossTrueLast',
    displayName: 'Primordial Architect',
    sceneId: 'Snow',
    category: 'true_last_boss',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 32,
    runtimeHp: computeEnemyRuntimeHp(32, 9, 'Big'), // 13599
    radius: 2.3,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: true,
    isHardcore: false,
    phases: buildPhases([
      { pattern: 'ring_pulse', fireRateMultiplier: 1.1, bulletSpeedMultiplier: 1.1, cleanBulletsOnEnter: false },
      { pattern: 'spiral_barrage', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.2, bulletSpeedMultiplier: 1.15 },
      { pattern: 'ring_pulse', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.3, bulletSpeedMultiplier: 1.2 },
      { pattern: 'charge_dash', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.4, bulletSpeedMultiplier: 1.25 },
      { pattern: 'death_orb_sweep', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.5, bulletSpeedMultiplier: 1.3 },
      { pattern: 'spiral_barrage', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.62, bulletSpeedMultiplier: 1.35 },
      { pattern: 'death_orb_sweep', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.74, bulletSpeedMultiplier: 1.4 },
      { pattern: 'ring_pulse', secondaryPattern: 'death_orb_sweep', fireRateMultiplier: 1.88, bulletSpeedMultiplier: 1.46 },
    ]),
    spawnPos: { x: 0, y: 70 },
    achievementOnDefeat: 'BeatBossTrueLast',
    primaryColor: '#d9f0ff',
    accentColor: '#9c66ff',
  },

  // 15..21. CaveArena — All 7 Hardcore Bosses (all T3 Big, lv9, exact retail HP!)
  {
    id: 'CaveArena_Hardcore_Blober',
    displayName: 'Hardcore Blober',
    sceneId: 'CaveArena',
    category: 'hardcore_arena',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 14,
    runtimeHp: computeEnemyRuntimeHp(14, 9, 'Big'), // 5950
    radius: 1.75,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 2,
    phases: buildPhases([
      { pattern: 'split_slime', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.25, bulletSpeedMultiplier: 1.18, cleanBulletsOnEnter: false },
      { pattern: 'split_slime', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.42, bulletSpeedMultiplier: 1.26 },
    ]),
    spawnPos: { x: 0, y: 12 },
    primaryColor: '#403060',
    accentColor: '#d070ff',
  },
  {
    id: 'CaveArena_Hardcore_Busher',
    displayName: 'Hardcore Busher',
    sceneId: 'CaveArena',
    category: 'hardcore_arena',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 9,
    runtimeHp: computeEnemyRuntimeHp(9, 9, 'Big'), // 3825
    radius: 1.65,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 2,
    phases: buildPhases([
      { pattern: 'ring_pulse', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.32, bulletSpeedMultiplier: 1.22, cleanBulletsOnEnter: false },
    ]),
    spawnPos: { x: 0, y: 12 },
    primaryColor: '#3a4f40',
    accentColor: '#a864ff',
  },
  {
    id: 'CaveArena_Hardcore_Sheller',
    displayName: 'Hardcore Sheller',
    sceneId: 'CaveArena',
    category: 'hardcore_arena',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 13,
    runtimeHp: computeEnemyRuntimeHp(13, 9, 'Big'), // 5525
    radius: 1.75,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 5,
    phases: buildPhases([
      { pattern: 'shell_ricochet', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.38, bulletSpeedMultiplier: 1.24, cleanBulletsOnEnter: false },
    ]),
    spawnPos: { x: 0, y: 12 },
    primaryColor: '#403060',
    accentColor: '#b064ff',
  },
  {
    id: 'CaveArena_Hardcore_Boss1',
    displayName: 'Hardcore Crystalline Warden',
    sceneId: 'CaveArena',
    category: 'hardcore_arena',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 24,
    runtimeHp: computeEnemyRuntimeHp(24, 9, 'Big'), // 10200
    radius: 1.9,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 5,
    phases: buildPhases([
      { pattern: 'spiral_barrage', fireRateMultiplier: 1.2, bulletSpeedMultiplier: 1.15, cleanBulletsOnEnter: false },
      { pattern: 'aimed_fan', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.32, bulletSpeedMultiplier: 1.2 },
      { pattern: 'ring_pulse', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.44, bulletSpeedMultiplier: 1.26 },
      { pattern: 'cross_beams', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.56, bulletSpeedMultiplier: 1.32 },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.72, bulletSpeedMultiplier: 1.38 },
    ]),
    spawnPos: { x: 0, y: 12 },
    primaryColor: '#403060',
    accentColor: '#ff7040',
  },
  {
    id: 'CaveArena_Hardcore_Boss2',
    displayName: 'Hardcore Twin-Wing Sentinel',
    sceneId: 'CaveArena',
    category: 'hardcore_arena',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 27,
    runtimeHp: computeEnemyRuntimeHp(27, 9, 'Big'), // 11474
    radius: 1.95,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 8,
    phases: buildPhases([
      { pattern: 'spiral_barrage', fireRateMultiplier: 1.22, bulletSpeedMultiplier: 1.16, cleanBulletsOnEnter: false },
      { pattern: 'ring_pulse', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.32, bulletSpeedMultiplier: 1.22 },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.42, bulletSpeedMultiplier: 1.26 },
      { pattern: 'cross_beams', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.52, bulletSpeedMultiplier: 1.32 },
      { pattern: 'charge_dash', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.64, bulletSpeedMultiplier: 1.38 },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.78, bulletSpeedMultiplier: 1.44 },
    ]),
    spawnPos: { x: 0, y: 12 },
    primaryColor: '#403060',
    accentColor: '#ff5268',
  },
  {
    id: 'CaveArena_Hardcore_Boss3',
    displayName: 'Hardcore Dune Dreadnought',
    sceneId: 'CaveArena',
    category: 'hardcore_arena',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 27,
    runtimeHp: computeEnemyRuntimeHp(27, 9, 'Big'), // 11474
    radius: 2.1,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 8,
    phases: buildPhases([
      { pattern: 'cross_beams', fireRateMultiplier: 1.25, bulletSpeedMultiplier: 1.18, partToDestroy: 'turret_left', cleanBulletsOnEnter: false },
      { pattern: 'spiral_barrage', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.34, bulletSpeedMultiplier: 1.22 },
      { pattern: 'ring_pulse', secondaryPattern: 'summon_adds', fireRateMultiplier: 1.42, bulletSpeedMultiplier: 1.28, partToDestroy: 'turret_right' },
      { pattern: 'shell_ricochet', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.52, bulletSpeedMultiplier: 1.32 },
      { pattern: 'aimed_fan', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.62, bulletSpeedMultiplier: 1.36, partToDestroy: 'core_crown' },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.72, bulletSpeedMultiplier: 1.4 },
      { pattern: 'charge_dash', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.86, bulletSpeedMultiplier: 1.46 },
    ]),
    spawnPos: { x: 0, y: 12 },
    primaryColor: '#403060',
    accentColor: '#ffb048',
  },
  {
    id: 'CaveArena_Hardcore_BossTrueLast',
    displayName: 'Hardcore Primordial Architect',
    sceneId: 'CaveArena',
    category: 'hardcore_arena',
    tier: 3,
    size: 'Big',
    level: 9,
    baseHp: 35,
    runtimeHp: computeEnemyRuntimeHp(35, 9, 'Big'), // 14874
    radius: 2.25,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 9,
    phases: buildPhases([
      { pattern: 'ring_pulse', fireRateMultiplier: 1.25, bulletSpeedMultiplier: 1.2, cleanBulletsOnEnter: false },
      { pattern: 'spiral_barrage', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.35, bulletSpeedMultiplier: 1.25 },
      { pattern: 'ring_pulse', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.45, bulletSpeedMultiplier: 1.3 },
      { pattern: 'charge_dash', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.55, bulletSpeedMultiplier: 1.34 },
      { pattern: 'death_orb_sweep', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.65, bulletSpeedMultiplier: 1.38 },
      { pattern: 'spiral_barrage', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.76, bulletSpeedMultiplier: 1.42 },
      { pattern: 'death_orb_sweep', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.88, bulletSpeedMultiplier: 1.46 },
      { pattern: 'ring_pulse', secondaryPattern: 'death_orb_sweep', fireRateMultiplier: 2.0, bulletSpeedMultiplier: 1.52 },
    ]),
    spawnPos: { x: 0, y: 12 },
    primaryColor: '#2d1c4a',
    accentColor: '#e080ff',
  },
] as const;

export const BOSS_BY_ID: Record<string, BossDef> = Object.fromEntries(
  BOSS_DEFS.map((b) => [b.id, b]),
);

const DEFAULT_CHOREOGRAPHY: Omit<BossChoreographySpec, 'bossId'> = {
  knockbackEnabled: false,
  invincibleBetweenPhases: true,
  ringEmitters: 16,
  ringGapBlocks: 0,
  baseFireInterval: 0.72,
  baseBulletSpeed: 7.4,
  moveSpeed: 3.4,
  arenaRadius: 11.5,
  externalPartCount: 0,
  rewardXp: 160,
  rewardSuperCrystals: 8,
  moveStyle: 'orbit',
};

export const BOSS_CHOREOGRAPHY: Record<string, BossChoreographySpec> = {
  Overworld_Miniboss_Snaker: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Overworld_Miniboss_Snaker',
    invincibleBetweenPhases: false, // Retail Snaker: inv=false across all 14 phases!
    ringEmitters: 14,
    ringGapBlocks: 0,
    baseFireInterval: 0.62,
    baseBulletSpeed: 7.8,
    moveSpeed: 5.4,
    arenaRadius: 13.0,
    rewardXp: 240,
    rewardSuperCrystals: 12,
    moveStyle: 'serpentine',
  },
  Overworld_Miniboss_Busher: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Overworld_Miniboss_Busher',
    ringEmitters: 32,
    ringGapBlocks: 2,
    baseFireInterval: 0.86,
    baseBulletSpeed: 6.9,
    moveSpeed: 1.9,
    arenaRadius: 12.0,
    rewardXp: 210,
    rewardSuperCrystals: 10,
    moveStyle: 'busher_sway',
  },
  Overworld_Miniboss_Sheller: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Overworld_Miniboss_Sheller',
    ringEmitters: 20,
    ringGapBlocks: 1,
    baseFireInterval: 0.66,
    baseBulletSpeed: 8.2,
    moveSpeed: 3.6,
    arenaRadius: 12.0,
    rewardXp: 280,
    rewardSuperCrystals: 14,
    moveStyle: 'orbit',
  },
  Cave_Miniboss_Blober: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Cave_Miniboss_Blober',
    ringEmitters: 16,
    ringGapBlocks: 0,
    baseFireInterval: 0.74,
    baseBulletSpeed: 7.2,
    moveSpeed: 5.2,
    arenaRadius: 11.5,
    rewardXp: 260,
    rewardSuperCrystals: 12,
    moveStyle: 'grid_hop',
  },
  Temple1_Miniboss_ScarabA: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Temple1_Miniboss_ScarabA',
    ringEmitters: 20,
    ringGapBlocks: 2,
    baseFireInterval: 0.65,
    baseBulletSpeed: 7.5,
    moveSpeed: 3.6,
    arenaRadius: 11.0,
    rewardXp: 190,
    rewardSuperCrystals: 10,
    moveStyle: 'orbit',
  },
  Temple2_Miniboss_ScarabB: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Temple2_Miniboss_ScarabB',
    ringEmitters: 18,
    ringGapBlocks: 1,
    baseFireInterval: 0.66,
    baseBulletSpeed: 9.2, // Launches out fast before -13.5 boomerang return!
    moveSpeed: 3.8,
    arenaRadius: 12.0,
    rewardXp: 260,
    rewardSuperCrystals: 12,
    moveStyle: 'sneak_blink',
  },
  Temple3_Miniboss_ScarabC: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Temple3_Miniboss_ScarabC',
    ringEmitters: 40, // Iconic 40-shot curving rings!
    ringGapBlocks: 0,
    baseFireInterval: 0.78,
    baseBulletSpeed: 7.4,
    moveSpeed: 3.5,
    arenaRadius: 13.0,
    rewardXp: 320,
    rewardSuperCrystals: 15,
    moveStyle: 'orbit',
  },
  Dungeon1_Boss1: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Dungeon1_Boss1',
    knockbackEnabled: true, // ONLY Boss1 accepts player bullet knockback!
    ringEmitters: 18,
    ringGapBlocks: 1,
    baseFireInterval: 0.58,
    baseBulletSpeed: 7.2,
    moveSpeed: 3.2,
    arenaRadius: 12.0,
    rewardXp: 220,
    rewardSuperCrystals: 12,
    moveStyle: 'orbit',
  },
  Dungeon2_Boss2: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Dungeon2_Boss2',
    ringEmitters: 25, // Retail 25 emitters for Huge spirals + delayed rings!
    ringGapBlocks: 0,
    baseFireInterval: 0.62,
    baseBulletSpeed: 7.8,
    moveSpeed: 3.9,
    arenaRadius: 14.0,
    rewardXp: 310,
    rewardSuperCrystals: 15,
    moveStyle: 'orbit',
  },
  Dungeon3_Boss3: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Dungeon3_Boss3',
    externalPartCount: 3,
    ringEmitters: 12, // Retail 12 emitters + P5 spd=18 + P7 1.3s rush!
    ringGapBlocks: 0,
    baseFireInterval: 0.56,
    baseBulletSpeed: 8.4,
    moveSpeed: 3.1,
    arenaRadius: 15.0,
    rewardXp: 360,
    rewardSuperCrystals: 18,
    moveStyle: 'dreadnought',
  },
  Dungeon5_Miniboss_DarkerA: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Dungeon5_Miniboss_DarkerA',
    ringEmitters: 16,
    ringGapBlocks: 1,
    baseFireInterval: 0.62,
    baseBulletSpeed: 8.4,
    moveSpeed: 3.6,
    arenaRadius: 9.5,
    rewardXp: 300,
    rewardSuperCrystals: 14,
    moveStyle: 'orbit',
  },
  Dungeon5_Miniboss_DarkerB: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Dungeon5_Miniboss_DarkerB',
    ringEmitters: 18,
    ringGapBlocks: 1,
    baseFireInterval: 0.58,
    baseBulletSpeed: 8.6,
    moveSpeed: 4.0,
    arenaRadius: 9.5,
    rewardXp: 300,
    rewardSuperCrystals: 14,
    moveStyle: 'orbit',
  },
  Dungeon5_Boss4: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Dungeon5_Boss4',
    ringEmitters: 24,
    ringGapBlocks: 2,
    baseFireInterval: 0.5,
    baseBulletSpeed: 8.6,
    moveSpeed: 4.4,
    arenaRadius: 16.0,
    rewardXp: 500,
    rewardSuperCrystals: 25,
    moveStyle: 'fortress_to_core',
  },
  Snow_BossTrueLast: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Snow_BossTrueLast',
    ringEmitters: 75, // Climactic 75-shot 180 deg curtains!
    ringGapBlocks: 0,
    baseFireInterval: 0.54,
    baseBulletSpeed: 8.8,
    moveSpeed: 4.6,
    arenaRadius: 16.0,
    rewardXp: 650,
    rewardSuperCrystals: 30,
    moveStyle: 'celestial_weave',
  },
  CaveArena_Hardcore_Busher: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'CaveArena_Hardcore_Busher',
    ringEmitters: 32,
    ringGapBlocks: 2,
    baseFireInterval: 0.72,
    baseBulletSpeed: 7.8,
    moveSpeed: 2.3,
    arenaRadius: 12.0,
    rewardXp: 260,
    rewardSuperCrystals: 12,
    moveStyle: 'busher_sway',
  },
  CaveArena_Hardcore_Sheller: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'CaveArena_Hardcore_Sheller',
    ringEmitters: 22,
    ringGapBlocks: 1,
    baseFireInterval: 0.58,
    baseBulletSpeed: 8.8,
    moveSpeed: 4.1,
    arenaRadius: 12.5,
    rewardXp: 300,
    rewardSuperCrystals: 14,
    moveStyle: 'orbit',
  },
  CaveArena_Hardcore_Blober: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'CaveArena_Hardcore_Blober',
    ringEmitters: 18,
    ringGapBlocks: 0,
    baseFireInterval: 0.64,
    baseBulletSpeed: 8.0,
    moveSpeed: 5.8,
    arenaRadius: 12.0,
    rewardXp: 280,
    rewardSuperCrystals: 12,
    moveStyle: 'grid_hop',
  },
  CaveArena_Hardcore_Boss1: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'CaveArena_Hardcore_Boss1',
    knockbackEnabled: false,
    ringEmitters: 22,
    ringGapBlocks: 1,
    baseFireInterval: 0.52,
    baseBulletSpeed: 8.2,
    moveSpeed: 3.8,
    arenaRadius: 13.0,
    rewardXp: 340,
    rewardSuperCrystals: 14,
    moveStyle: 'orbit',
  },
  CaveArena_Hardcore_Boss2: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'CaveArena_Hardcore_Boss2',
    ringEmitters: 25,
    ringGapBlocks: 0,
    baseFireInterval: 0.54,
    baseBulletSpeed: 8.6,
    moveSpeed: 4.3,
    arenaRadius: 13.5,
    rewardXp: 360,
    rewardSuperCrystals: 16,
    moveStyle: 'orbit',
  },
  CaveArena_Hardcore_Boss3: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'CaveArena_Hardcore_Boss3',
    externalPartCount: 3,
    ringEmitters: 12,
    ringGapBlocks: 0,
    baseFireInterval: 0.5,
    baseBulletSpeed: 8.8,
    moveSpeed: 3.5,
    arenaRadius: 14.0,
    rewardXp: 380,
    rewardSuperCrystals: 16,
    moveStyle: 'dreadnought',
  },
  CaveArena_Hardcore_BossTrueLast: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'CaveArena_Hardcore_BossTrueLast',
    ringEmitters: 75,
    ringGapBlocks: 0,
    baseFireInterval: 0.48,
    baseBulletSpeed: 9.2,
    moveSpeed: 4.9,
    arenaRadius: 14.5,
    rewardXp: 500,
    rewardSuperCrystals: 22,
    moveStyle: 'celestial_weave',
  },
};

export function getBossDef(bossId: string): BossDef | undefined {
  return BOSS_BY_ID[bossId];
}

export function getBossesInScene(sceneId: SceneId): readonly BossDef[] {
  return BOSS_DEFS.filter((b) => b.sceneId === sceneId);
}

export function getBossChoreography(bossId: string): BossChoreographySpec {
  const existing = BOSS_CHOREOGRAPHY[bossId];
  if (existing) return existing;
  return { ...DEFAULT_CHOREOGRAPHY, bossId };
}
