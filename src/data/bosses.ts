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
  /** Only Boss1 allows player bullet knockback; all others have mass 1000 immunity. */
  readonly knockbackEnabled: boolean;
  /** Number of ring emitters (e.g. MinibossBusher = 32 with gapBlocks = 2). */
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
}

/**
 * All 21 live bosses across the world (Dungeon4 intentionally has ZERO live bosses —
 * it hosts only the BossDead4 monument shrine).
 *
 * Wave 1 flagship bosses:
 * - Dungeon1_Boss1 (749 HP, 5 phases, knockback-enabled)
 * - Temple1_Miniboss_ScarabA (749 HP, 3 phases)
 * - Overworld_Miniboss_Snaker (2495 HP, 14 phases)
 * - Overworld_Miniboss_Busher (2246 HP, 1 phase, 32-emitter ring w/ blk=2 gaps)
 */
export const BOSS_DEFS: readonly BossDef[] = [
  // 1. Overworld — Miniboss Snaker (T1 S3, lv3, baseHp 200 -> 2495 HP, 14 phases)
  {
    id: 'Overworld_Miniboss_Snaker',
    displayName: 'Meadow Snaker',
    sceneId: 'Overworld',
    category: 'miniboss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 200,
    runtimeHp: computeEnemyRuntimeHp(200, 3, 'Big'),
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

  // 2. Overworld — Miniboss Sheller (T3 S3, lv7, baseHp 13 -> 1723 HP, 1 phase)
  {
    id: 'Overworld_Miniboss_Sheller',
    displayName: 'Tide Sheller',
    sceneId: 'Overworld',
    category: 'miniboss',
    tier: 3,
    size: 'Big',
    level: 7,
    baseHp: 13,
    runtimeHp: computeEnemyRuntimeHp(13, 7, 'Big'),
    radius: 1.7,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      {
        pattern: 'shell_ricochet',
        secondaryPattern: 'ring_pulse',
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

  // 3. Overworld — Miniboss Busher (T1 S3, lv3, baseHp 180 -> 2246 HP, 1 phase, 32-emitter ring blk=2)
  {
    id: 'Overworld_Miniboss_Busher',
    displayName: 'Bramble Busher',
    sceneId: 'Overworld',
    category: 'miniboss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 180,
    runtimeHp: computeEnemyRuntimeHp(180, 3, 'Big'),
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

  // 4. Cave — Miniboss Blober (T3 S3, lv7, baseHp 12 -> 1590 HP, 2 phases)
  {
    id: 'Cave_Miniboss_Blober',
    displayName: 'Cavern Blober',
    sceneId: 'Cave',
    category: 'miniboss',
    tier: 3,
    size: 'Big',
    level: 7,
    baseHp: 12,
    runtimeHp: computeEnemyRuntimeHp(12, 7, 'Big'),
    radius: 1.75,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      {
        pattern: 'split_slime',
        secondaryPattern: 'ring_pulse',
        fireRateMultiplier: 1.0,
        bulletSpeedMultiplier: 1.0,
        cleanBulletsOnEnter: false,
      },
      {
        pattern: 'split_slime',
        secondaryPattern: 'spiral_barrage',
        fireRateMultiplier: 1.25,
        bulletSpeedMultiplier: 1.15,
        cleanBulletsOnEnter: true,
      },
    ]),
    spawnPos: { x: -34, y: 24 },
    primaryColor: '#403060',
    accentColor: '#c070f0',
  },

  // 5. Dungeon1 — Boss1 (FLAGSHIP WAVE 1 MAIN BOSS: T1 S3, lv3, baseHp 60 -> 749 HP, 5 phases, knockback-enabled)
  {
    id: 'Dungeon1_Boss1',
    displayName: 'Crystalline Warden',
    sceneId: 'Dungeon1',
    category: 'dungeon_boss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 60,
    runtimeHp: computeEnemyRuntimeHp(60, 3, 'Big'),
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

  // 6. Dungeon2 — Boss2 (T1 S3, lv1, baseHp 470 -> 1316 HP, 6 phases)
  {
    id: 'Dungeon2_Boss2',
    displayName: 'Twin-Wing Sentinel',
    sceneId: 'Dungeon2',
    category: 'dungeon_boss',
    tier: 1,
    size: 'Big',
    level: 1,
    baseHp: 470,
    runtimeHp: computeEnemyRuntimeHp(470, 1, 'Big'),
    radius: 1.95,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      { pattern: 'aimed_fan', fireRateMultiplier: 1.0, bulletSpeedMultiplier: 1.0 },
      { pattern: 'spiral_barrage', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.12, bulletSpeedMultiplier: 1.06 },
      { pattern: 'charge_dash', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.2, bulletSpeedMultiplier: 1.1 },
      { pattern: 'cross_beams', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.3, bulletSpeedMultiplier: 1.16 },
      { pattern: 'ring_pulse', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.42, bulletSpeedMultiplier: 1.22 },
      { pattern: 'spiral_barrage', secondaryPattern: 'charge_dash', fireRateMultiplier: 1.55, bulletSpeedMultiplier: 1.28 },
    ]),
    spawnPos: { x: 0, y: 40 },
    achievementOnDefeat: 'BeatBoss2',
    primaryColor: '#f04010',
    accentColor: '#f0b080',
  },

  // 7. Dungeon3 — Boss3 (T3 S3, lv7, baseHp 19 -> 2518 HP, 7 phases, 3 external parts)
  {
    id: 'Dungeon3_Boss3',
    displayName: 'Dune Dreadnought',
    sceneId: 'Dungeon3',
    category: 'dungeon_boss',
    tier: 3,
    size: 'Big',
    level: 7,
    baseHp: 19,
    runtimeHp: computeEnemyRuntimeHp(19, 7, 'Big'),
    radius: 2.15,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      { pattern: 'cross_beams', fireRateMultiplier: 1.0, bulletSpeedMultiplier: 1.0, partToDestroy: 'turret_left' },
      { pattern: 'spiral_barrage', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.1, bulletSpeedMultiplier: 1.05 },
      { pattern: 'ring_pulse', secondaryPattern: 'summon_adds', fireRateMultiplier: 1.2, bulletSpeedMultiplier: 1.1, partToDestroy: 'turret_right' },
      { pattern: 'shell_ricochet', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.3, bulletSpeedMultiplier: 1.15 },
      { pattern: 'cross_beams', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.38, bulletSpeedMultiplier: 1.2, partToDestroy: 'core_crown' },
      { pattern: 'spiral_barrage', secondaryPattern: 'charge_dash', fireRateMultiplier: 1.48, bulletSpeedMultiplier: 1.25 },
      { pattern: 'ring_pulse', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.6, bulletSpeedMultiplier: 1.32 },
    ]),
    spawnPos: { x: 0, y: 42 },
    achievementOnDefeat: 'BeatBoss3',
    primaryColor: '#403060',
    accentColor: '#f0a050',
  },

  // NOTE: Dungeon4 has ZERO live bosses (hosts only BossDead4 shrine monument).

  // 8. Dungeon5 — Boss4 (Final Boss, T3 S3, lv7, baseHp 40 -> 5301 HP, 6 phases, fakeDeathAt: 3, 2 forms)
  {
    id: 'Dungeon5_Boss4',
    displayName: 'Abyssal Sovereign',
    sceneId: 'Dungeon5',
    category: 'final_boss',
    tier: 3,
    size: 'Big',
    level: 7,
    baseHp: 40,
    runtimeHp: computeEnemyRuntimeHp(40, 7, 'Big'),
    radius: 2.25,
    isMiniBoss: false,
    isFinalBoss: true,
    isTrueLastBoss: false,
    isHardcore: false,
    fakeDeathAt: 3,
    hasSecondForm: true,
    phases: buildPhases([
      { pattern: 'spiral_barrage', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.05, bulletSpeedMultiplier: 1.05 },
      { pattern: 'cross_beams', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.18, bulletSpeedMultiplier: 1.12 },
      { pattern: 'death_orb_sweep', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.3, bulletSpeedMultiplier: 1.18 },
      // Phase 3 triggers fakeDeathAt: 3 -> Form 2 transformation
      { pattern: 'ring_pulse', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.45, bulletSpeedMultiplier: 1.25 },
      { pattern: 'death_orb_sweep', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.58, bulletSpeedMultiplier: 1.32 },
      { pattern: 'spiral_barrage', secondaryPattern: 'death_orb_sweep', fireRateMultiplier: 1.72, bulletSpeedMultiplier: 1.4 },
    ]),
    spawnPos: { x: 0, y: 46 },
    achievementOnDefeat: 'BeatBossFinal',
    primaryColor: '#301d4f',
    accentColor: '#b048ff',
  },

  // 9. Dungeon5 — Miniboss DarkerA (T3 S3, lv7, baseHp 6 -> 795 HP, 1 phase)
  {
    id: 'Dungeon5_Miniboss_DarkerA',
    displayName: 'Umbral Sentinel Alpha',
    sceneId: 'Dungeon5',
    category: 'miniboss',
    tier: 3,
    size: 'Big',
    level: 7,
    baseHp: 6,
    runtimeHp: computeEnemyRuntimeHp(6, 7, 'Big'),
    radius: 1.6,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      {
        pattern: 'cross_beams',
        secondaryPattern: 'death_orb_sweep',
        fireRateMultiplier: 1.2,
        bulletSpeedMultiplier: 1.15,
      },
    ]),
    spawnPos: { x: -16, y: 20 },
    primaryColor: '#362452',
    accentColor: '#a65ce6',
  },

  // 10. Dungeon5 — Miniboss DarkerB (T3 S3, lv7, baseHp 6 -> 795 HP, 1 phase)
  {
    id: 'Dungeon5_Miniboss_DarkerB',
    displayName: 'Umbral Sentinel Beta',
    sceneId: 'Dungeon5',
    category: 'miniboss',
    tier: 3,
    size: 'Big',
    level: 7,
    baseHp: 6,
    runtimeHp: computeEnemyRuntimeHp(6, 7, 'Big'),
    radius: 1.6,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      {
        pattern: 'spiral_barrage',
        secondaryPattern: 'death_orb_sweep',
        fireRateMultiplier: 1.25,
        bulletSpeedMultiplier: 1.18,
      },
    ]),
    spawnPos: { x: 16, y: 20 },
    primaryColor: '#362452',
    accentColor: '#c26eff',
  },

  // 11. Temple1 — Miniboss ScarabA (FLAGSHIP WAVE 1 TEMPLE BOSS: T1 S3, lv3, baseHp 60 -> 749 HP, 3 phases)
  {
    id: 'Temple1_Miniboss_ScarabA',
    displayName: 'Solar Scarab Guardian',
    sceneId: 'Temple1',
    category: 'temple_boss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 60,
    runtimeHp: computeEnemyRuntimeHp(60, 3, 'Big'),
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

  // 12. Temple2 — Miniboss ScarabB (T1 S3, lv3, baseHp 150 -> 1871 HP, 4 phases)
  {
    id: 'Temple2_Miniboss_ScarabB',
    displayName: 'Chrono Scarab Guardian',
    sceneId: 'Temple2',
    category: 'temple_boss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 150,
    runtimeHp: computeEnemyRuntimeHp(150, 3, 'Big'),
    radius: 1.75,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      { pattern: 'spiral_barrage', fireRateMultiplier: 1.05, bulletSpeedMultiplier: 1.05 },
      { pattern: 'cross_beams', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.2, bulletSpeedMultiplier: 1.12 },
      { pattern: 'ring_pulse', secondaryPattern: 'charge_dash', fireRateMultiplier: 1.32, bulletSpeedMultiplier: 1.18 },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.46, bulletSpeedMultiplier: 1.25 },
    ]),
    spawnPos: { x: 0, y: 36 },
    primaryColor: '#76c9d4',
    accentColor: '#f5e193',
  },

  // 13. Temple3 — Miniboss ScarabC (T1 S3, lv3, baseHp 265 -> 3306 HP, 4 phases)
  {
    id: 'Temple3_Miniboss_ScarabC',
    displayName: 'Aegis Scarab Guardian',
    sceneId: 'Temple3',
    category: 'temple_boss',
    tier: 1,
    size: 'Big',
    level: 3,
    baseHp: 265,
    runtimeHp: computeEnemyRuntimeHp(265, 3, 'Big'),
    radius: 1.85,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: false,
    phases: buildPhases([
      { pattern: 'aimed_fan', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.1, bulletSpeedMultiplier: 1.08 },
      { pattern: 'summon_adds', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.22, bulletSpeedMultiplier: 1.14 },
      { pattern: 'cross_beams', secondaryPattern: 'shell_ricochet', fireRateMultiplier: 1.36, bulletSpeedMultiplier: 1.22 },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.5, bulletSpeedMultiplier: 1.28 },
    ]),
    spawnPos: { x: 0, y: 36 },
    primaryColor: '#e8a848',
    accentColor: '#88f0e0',
  },

  // 14. Snow — BossTrueLast (T3 S3, lv8, baseHp 32 -> 7591 HP, 8 phases)
  {
    id: 'Snow_BossTrueLast',
    displayName: 'Primordial Architect',
    sceneId: 'Snow',
    category: 'true_last_boss',
    tier: 3,
    size: 'Big',
    level: 8,
    baseHp: 32,
    runtimeHp: computeEnemyRuntimeHp(32, 8, 'Big'),
    radius: 2.3,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: true,
    isHardcore: false,
    phases: buildPhases([
      { pattern: 'spiral_barrage', fireRateMultiplier: 1.1, bulletSpeedMultiplier: 1.1 },
      { pattern: 'ring_pulse', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.2, bulletSpeedMultiplier: 1.15 },
      { pattern: 'cross_beams', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.3, bulletSpeedMultiplier: 1.2 },
      { pattern: 'charge_dash', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.4, bulletSpeedMultiplier: 1.25 },
      { pattern: 'death_orb_sweep', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.5, bulletSpeedMultiplier: 1.3 },
      { pattern: 'spiral_barrage', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.6, bulletSpeedMultiplier: 1.34 },
      { pattern: 'death_orb_sweep', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.72, bulletSpeedMultiplier: 1.38 },
      { pattern: 'spiral_barrage', secondaryPattern: 'death_orb_sweep', fireRateMultiplier: 1.85, bulletSpeedMultiplier: 1.45 },
    ]),
    spawnPos: { x: 0, y: 40 },
    achievementOnDefeat: 'BeatBossTrueLast',
    primaryColor: '#d9f0ff',
    accentColor: '#9c66ff',
  },

  // 15..21. CaveArena — All 7 Hardcore Bosses
  {
    id: 'CaveArena_Hardcore_Blober',
    displayName: 'Hardcore Blober',
    sceneId: 'CaveArena',
    category: 'hardcore_arena',
    tier: 3,
    size: 'Big',
    level: 7,
    baseHp: 14,
    runtimeHp: computeEnemyRuntimeHp(14, 7, 'Big'),
    radius: 1.75,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 2,
    phases: buildPhases([
      { pattern: 'split_slime', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.25, bulletSpeedMultiplier: 1.18 },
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
    level: 7,
    baseHp: 9,
    runtimeHp: computeEnemyRuntimeHp(9, 7, 'Big'),
    radius: 1.65,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 2,
    phases: buildPhases([
      { pattern: 'ring_pulse', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.3, bulletSpeedMultiplier: 1.2 },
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
    level: 7,
    baseHp: 13,
    runtimeHp: computeEnemyRuntimeHp(13, 7, 'Big'),
    radius: 1.75,
    isMiniBoss: true,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 5,
    phases: buildPhases([
      { pattern: 'shell_ricochet', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.35, bulletSpeedMultiplier: 1.22 },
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
    level: 7,
    baseHp: 24,
    runtimeHp: computeEnemyRuntimeHp(24, 7, 'Big'),
    radius: 1.9,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 5,
    phases: buildPhases([
      { pattern: 'spiral_barrage', fireRateMultiplier: 1.2, bulletSpeedMultiplier: 1.15 },
      { pattern: 'aimed_fan', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.32, bulletSpeedMultiplier: 1.2 },
      { pattern: 'ring_pulse', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.44, bulletSpeedMultiplier: 1.26 },
      { pattern: 'cross_beams', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.56, bulletSpeedMultiplier: 1.32 },
      { pattern: 'spiral_barrage', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.7, bulletSpeedMultiplier: 1.38 },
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
    level: 7,
    baseHp: 27,
    runtimeHp: computeEnemyRuntimeHp(27, 7, 'Big'),
    radius: 1.95,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 8,
    phases: buildPhases([
      { pattern: 'aimed_fan', fireRateMultiplier: 1.22, bulletSpeedMultiplier: 1.16 },
      { pattern: 'spiral_barrage', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.32, bulletSpeedMultiplier: 1.22 },
      { pattern: 'charge_dash', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.42, bulletSpeedMultiplier: 1.26 },
      { pattern: 'cross_beams', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.52, bulletSpeedMultiplier: 1.32 },
      { pattern: 'ring_pulse', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.62, bulletSpeedMultiplier: 1.36 },
      { pattern: 'spiral_barrage', secondaryPattern: 'charge_dash', fireRateMultiplier: 1.75, bulletSpeedMultiplier: 1.42 },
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
    level: 7,
    baseHp: 27,
    runtimeHp: computeEnemyRuntimeHp(27, 7, 'Big'),
    radius: 2.1,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 8,
    phases: buildPhases([
      { pattern: 'cross_beams', fireRateMultiplier: 1.25, bulletSpeedMultiplier: 1.18, partToDestroy: 'turret_left' },
      { pattern: 'spiral_barrage', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.34, bulletSpeedMultiplier: 1.22 },
      { pattern: 'ring_pulse', secondaryPattern: 'summon_adds', fireRateMultiplier: 1.42, bulletSpeedMultiplier: 1.28, partToDestroy: 'turret_right' },
      { pattern: 'shell_ricochet', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.52, bulletSpeedMultiplier: 1.32 },
      { pattern: 'cross_beams', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.62, bulletSpeedMultiplier: 1.36, partToDestroy: 'core_crown' },
      { pattern: 'spiral_barrage', secondaryPattern: 'charge_dash', fireRateMultiplier: 1.72, bulletSpeedMultiplier: 1.4 },
      { pattern: 'ring_pulse', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.84, bulletSpeedMultiplier: 1.45 },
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
    level: 8,
    baseHp: 35,
    runtimeHp: computeEnemyRuntimeHp(35, 8, 'Big'),
    radius: 2.25,
    isMiniBoss: false,
    isFinalBoss: false,
    isTrueLastBoss: false,
    isHardcore: true,
    arenaStageIndex: 9,
    phases: buildPhases([
      { pattern: 'spiral_barrage', fireRateMultiplier: 1.25, bulletSpeedMultiplier: 1.2 },
      { pattern: 'ring_pulse', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.35, bulletSpeedMultiplier: 1.25 },
      { pattern: 'cross_beams', secondaryPattern: 'spiral_barrage', fireRateMultiplier: 1.45, bulletSpeedMultiplier: 1.3 },
      { pattern: 'charge_dash', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.55, bulletSpeedMultiplier: 1.34 },
      { pattern: 'death_orb_sweep', secondaryPattern: 'aimed_fan', fireRateMultiplier: 1.65, bulletSpeedMultiplier: 1.38 },
      { pattern: 'spiral_barrage', secondaryPattern: 'cross_beams', fireRateMultiplier: 1.75, bulletSpeedMultiplier: 1.42 },
      { pattern: 'death_orb_sweep', secondaryPattern: 'ring_pulse', fireRateMultiplier: 1.85, bulletSpeedMultiplier: 1.46 },
      { pattern: 'spiral_barrage', secondaryPattern: 'death_orb_sweep', fireRateMultiplier: 1.98, bulletSpeedMultiplier: 1.52 },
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
  ringEmitters: 16,
  ringGapBlocks: 0,
  baseFireInterval: 0.72,
  baseBulletSpeed: 7.4,
  moveSpeed: 3.4,
  arenaRadius: 11.5,
  externalPartCount: 0,
  rewardXp: 160,
  rewardSuperCrystals: 8,
};

export const BOSS_CHOREOGRAPHY: Record<string, BossChoreographySpec> = {
  Dungeon1_Boss1: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Dungeon1_Boss1',
    knockbackEnabled: true,
    ringEmitters: 18,
    ringGapBlocks: 1,
    baseFireInterval: 0.58,
    baseBulletSpeed: 7.2,
    moveSpeed: 3.2,
    arenaRadius: 12.0,
    rewardXp: 220,
    rewardSuperCrystals: 12,
  },
  Temple1_Miniboss_ScarabA: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Temple1_Miniboss_ScarabA',
    knockbackEnabled: false,
    ringEmitters: 20,
    ringGapBlocks: 2,
    baseFireInterval: 0.65,
    baseBulletSpeed: 7.5,
    moveSpeed: 3.6,
    arenaRadius: 11.0,
    rewardXp: 190,
    rewardSuperCrystals: 10,
  },
  Overworld_Miniboss_Snaker: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Overworld_Miniboss_Snaker',
    knockbackEnabled: false,
    ringEmitters: 14,
    ringGapBlocks: 0,
    baseFireInterval: 0.62,
    baseBulletSpeed: 7.8,
    moveSpeed: 5.4,
    arenaRadius: 13.0,
    rewardXp: 240,
    rewardSuperCrystals: 12,
  },
  Overworld_Miniboss_Busher: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Overworld_Miniboss_Busher',
    knockbackEnabled: false,
    ringEmitters: 32,
    ringGapBlocks: 2,
    baseFireInterval: 0.86,
    baseBulletSpeed: 6.9,
    moveSpeed: 1.9,
    arenaRadius: 12.0,
    rewardXp: 210,
    rewardSuperCrystals: 10,
  },
  Dungeon3_Boss3: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Dungeon3_Boss3',
    externalPartCount: 3,
    ringEmitters: 24,
    ringGapBlocks: 2,
    baseFireInterval: 0.56,
    baseBulletSpeed: 8.2,
    moveSpeed: 2.6,
    arenaRadius: 13.5,
    rewardXp: 360,
    rewardSuperCrystals: 18,
  },
  CaveArena_Hardcore_Boss3: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'CaveArena_Hardcore_Boss3',
    externalPartCount: 3,
    ringEmitters: 24,
    ringGapBlocks: 2,
    baseFireInterval: 0.5,
    baseBulletSpeed: 8.8,
    moveSpeed: 2.8,
    arenaRadius: 13.5,
    rewardXp: 380,
    rewardSuperCrystals: 16,
  },
  Dungeon5_Boss4: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Dungeon5_Boss4',
    ringEmitters: 24,
    ringGapBlocks: 2,
    baseFireInterval: 0.48,
    baseBulletSpeed: 8.6,
    moveSpeed: 4.1,
    arenaRadius: 14.0,
    rewardXp: 500,
    rewardSuperCrystals: 25,
  },
  Snow_BossTrueLast: {
    ...DEFAULT_CHOREOGRAPHY,
    bossId: 'Snow_BossTrueLast',
    ringEmitters: 28,
    ringGapBlocks: 2,
    baseFireInterval: 0.44,
    baseBulletSpeed: 9.0,
    moveSpeed: 4.5,
    arenaRadius: 14.5,
    rewardXp: 650,
    rewardSuperCrystals: 30,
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
