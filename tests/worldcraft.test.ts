import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_IDS,
  ACTIVE_ENEMY_FAMILY_IDS,
  ARENA_BOSS_STAGE_INDEXES,
  ARENA_MEDALS_PER_STAGE,
  ARENA_STAGE_COUNT,
  MAP_REGION_IDS,
  NPC_IDS,
  POSTFX_BIOME_IDS,
  RACE_MUSIC_LOOP_SECONDS,
  SCENE_IDS,
  SR_LAYERS,
  TOTAL_PORTAL_COUNT,
  TOTAL_SHOP_SCARABS,
  TOTAL_SHOP_SUPER_CRYSTALS,
  WATER_REFLECTION_COLORS,
  WATER_TYPE_IDS,
  createDefaultGameOptions,
  createEmptySaveSlot,
  createNeutralInputFrame,
  type EnemyFamilyId,
  type SimEvent,
} from '../src/contracts';
import {
  ACHIEVEMENTS,
  ACTIVE_ENEMY_ARCHETYPES,
  ALL_ACHIEVEMENT_LIST,
  ALL_BIOME_POSTFX_LIST,
  ALL_WORLD_SCENES,
  ARENA_METADATA,
  ARENA_STAGES,
  BIOME_POSTFX_PROFILES,
  BOSS_CHOREOGRAPHY,
  BOSS_DEFS,
  ENEMY_ARCHETYPES,
  RACE_COURSES,
  SHOP_ECONOMY_TOTALS,
  SHOP_ITEMS,
  SHOP_MERCHANT_NPCS,
  WORLD_SCENES,
  computeBossPhaseThreshold,
  getBiomeProfile,
  getBossDef,
  getRaceDef,
  getSceneDef,
} from '../src/data';
import { createInitialSimState, stepSim } from '../src/sim';
import { getArenaMedalSummary, notifyArenaPlayerDamaged, startArenaStage, stepArena } from '../src/sim/arena';
import { applyBossKnockback, spawnBossIntoState, stepBoss } from '../src/sim/bosses';
import { createEnemyEntity, stepEnemies } from '../src/sim/enemies';
import { purchaseShopItem } from '../src/sim/progression';
import { startRace, stepRace } from '../src/sim/races';
import { createWorldHooks, loadSceneIntoState } from '../src/sim/world';

describe('WorldCraft — 16 Scenes, 255 Portals, 20 Enemy Families, 21 Bosses, Shops, Races, Arena, NPCs & Biomes', () => {
  it('defines all 16 scenes (2 boot + 14 playable) and exact 255 portals with zero wall-overlaps', () => {
    expect(SCENE_IDS.length).toBe(16);
    expect(ALL_WORLD_SCENES.length).toBe(16);
    expect(WORLD_SCENES['-Main'].playable).toBe(false);
    expect(WORLD_SCENES['-GlobalObjects'].playable).toBe(false);
    expect(ALL_WORLD_SCENES.filter((s) => s.playable).length).toBe(14);

    // Build indices 0..15 unique and ordered
    expect(ALL_WORLD_SCENES.map((s) => s.buildIndex)).toEqual(
      Array.from({ length: 16 }, (_, i) => i),
    );

    const allPortals = ALL_WORLD_SCENES.flatMap((s) => s.portals);
    expect(allPortals.length).toBe(TOTAL_PORTAL_COUNT);
    expect(allPortals.length).toBe(255);

    for (const sc of ALL_WORLD_SCENES) {
      for (const portal of sc.portals) {
        expect(portal.fromScene).toBe(sc.id);
        const dest = WORLD_SCENES[portal.toScene];
        expect(dest).toBeDefined();
        expect(dest.playable).toBe(true);

        // Zero overlap against solid non-destructible Block/BlockAlways obstacles
        for (const obs of sc.obstacles) {
          if (obs.destructible) continue;
          if (obs.layer !== SR_LAYERS.Block && obs.layer !== SR_LAYERS.BlockAlways) continue;
          const b = obs.bounds;
          const overlapsPos =
            portal.pos.x >= b.x &&
            portal.pos.x <= b.x + b.w &&
            portal.pos.y >= b.y &&
            portal.pos.y <= b.y + b.h;
          expect(overlapsPos).toBe(false);
        }

        for (const obs of dest.obstacles) {
          if (obs.destructible) continue;
          if (obs.layer !== SR_LAYERS.Block && obs.layer !== SR_LAYERS.BlockAlways) continue;
          const b = obs.bounds;
          const overlapsTarget =
            portal.targetPos.x >= b.x &&
            portal.targetPos.x <= b.x + b.w &&
            portal.targetPos.y >= b.y &&
            portal.targetPos.y <= b.y + b.h;
          expect(overlapsTarget).toBe(false);
        }
      }
    }
  });

  it('implements all 20 active enemy families + Dungeon5BulletBlocker AI deterministically', () => {
    expect(ACTIVE_ENEMY_FAMILY_IDS.length).toBe(20);
    expect(ACTIVE_ENEMY_ARCHETYPES.length).toBe(20);
    expect(Object.keys(ENEMY_ARCHETYPES).length).toBe(21);
    expect(ENEMY_ARCHETYPES.Dungeon5BulletBlocker.invincibleBlocker).toBe(true);

    const slot = createEmptySaveSlot(0, 'Original');
    const state = createInitialSimState(slot, getSceneDef('Overworld'), 0xabc123);
    loadSceneIntoState(state, 'Overworld', { x: 0, y: 0 });

    const allFamilies: readonly EnemyFamilyId[] = [
      ...ACTIVE_ENEMY_FAMILY_IDS,
      'Dungeon5BulletBlocker',
    ];
    state.enemies = allFamilies.map((family, i) =>
      createEnemyEntity(
        {
          id: `test_${family}`,
          family,
          tier: ((i % 3) + 1) as 1 | 2 | 3,
          size: i % 3 === 0 ? 'Small' : i % 3 === 1 ? 'Medium' : 'Big',
          level: 3,
          pos: { x: 6 + (i % 5) * 2.5, y: Math.floor(i / 5) * 2.5 },
        },
        'Original',
      ),
    );

    for (let t = 0; t < 120; t++) {
      stepEnemies(state, 0.02, () => {});
    }

    for (const e of state.enemies) {
      expect(Number.isFinite(e.pos.x)).toBe(true);
      expect(Number.isFinite(e.pos.y)).toBe(true);
      expect(Number.isFinite(e.vel.x)).toBe(true);
      expect(Number.isFinite(e.vel.y)).toBe(true);
    }
    // Enemies fired real projectiles
    expect(state.bullets.some((b) => !b.fromPlayer)).toBe(true);

    // Verify Dungeon5BulletBlocker absorbs non-piercing player bullet in live stepSim
    const blockerState = createInitialSimState(slot, getSceneDef('Dungeon5'), 42);
    loadSceneIntoState(blockerState, 'Dungeon5', { x: 0, y: 20 });
    const blocker = createEnemyEntity(
      { id: 'blk', family: 'Dungeon5BulletBlocker', tier: 3, size: 'Medium', level: 5, pos: { x: 3, y: 20 } },
      'Original',
    );
    blockerState.enemies = [blocker];
    blockerState.player.bulletNumberLevel = 1;
    const inp = createNeutralInputFrame();
    inp.aimX = 1;
    inp.aimY = 0;
    inp.fireHeld = true;
    const hooks = createWorldHooks();
    let blockedSfx = false;
    for (let t = 0; t < 35; t++) {
      const evs = stepSim(blockerState, inp, createDefaultGameOptions(), hooks);
      if (evs.some((ev) => ev.type === 'sfx' && ev.sfx === 'BulletBlocked')) {
        blockedSfx = true;
      }
    }
    expect(blockedSfx).toBe(true);
    expect(blocker.hp).toBe(blocker.maxHp);
  });

  it('implements all 21 live bosses (Dungeon4 0 live + shrine, Boss4 fakeDeathAt=3 Form 2, BossTrueLast 8 phases)', () => {
    expect(BOSS_DEFS.length).toBe(21);
    expect(WORLD_SCENES.Dungeon4.bossIds.length).toBe(0);
    expect(WORLD_SCENES.Dungeon4.hasDeadBossShrine).toBe(true);

    // Even phase thresholds: round(1 - (currPhase + 1)/phases, 2)
    expect(computeBossPhaseThreshold(0, 5)).toBe(0.8);
    expect(computeBossPhaseThreshold(1, 5)).toBe(0.6);
    expect(computeBossPhaseThreshold(4, 5)).toBe(0);

    // Only Dungeon1_Boss1 takes knockback; Snaker sets invincibleBetweenPhases=false
    expect(BOSS_CHOREOGRAPHY.Dungeon1_Boss1.knockbackEnabled).toBe(true);
    expect(BOSS_CHOREOGRAPHY.Dungeon2_Boss2.knockbackEnabled).toBe(false);
    expect(BOSS_CHOREOGRAPHY.Overworld_Miniboss_Snaker.invincibleBetweenPhases).toBe(false);

    const boss4Def = getBossDef('Dungeon5_Boss4');
    expect(boss4Def?.fakeDeathAt).toBe(3);
    expect(boss4Def?.hasSecondForm).toBe(true);
    expect(boss4Def?.phases.length).toBe(6);

    const trueLastDef = getBossDef('Snow_BossTrueLast');
    expect(trueLastDef?.isTrueLastBoss).toBe(true);
    expect(trueLastDef?.phases.length).toBe(8);

    // Verify Boss1 knockback works while Boss2 resists knockback (mass=1000)
    const slot = createEmptySaveSlot(0, 'Original');
    const s1 = createInitialSimState(slot, getSceneDef('Dungeon1'), 7);
    spawnBossIntoState(s1, 'Dungeon1_Boss1');
    applyBossKnockback(s1, 10, 0);
    expect(s1.activeBoss!.vel.x).toBeGreaterThan(0);

    const s2 = createInitialSimState(slot, getSceneDef('Dungeon2'), 7);
    spawnBossIntoState(s2, 'Dungeon2_Boss2');
    applyBossKnockback(s2, 10, 0);
    expect(s2.activeBoss!.vel.x).toBe(0);

    // Verify Boss4 Form 1 -> fakeDeathAt=3 -> Form 2 + BossFinalB transition
    const s4 = createInitialSimState(slot, getSceneDef('Dungeon5'), 9);
    const b4Events: SimEvent[] = [];
    const emit = (ev: SimEvent) => b4Events.push(ev);
    spawnBossIntoState(s4, 'Dungeon5_Boss4', emit);
    expect(s4.activeMusicClip).toBe('BossFinalA');
    expect(s4.activeBoss?.form).toBe(1);

    // Drop HP below phase 3 threshold (50%) and step Boss
    s4.activeBoss!.phaseRecoveryTimer = 0;
    s4.activeBoss!.hp = Math.floor(s4.activeBoss!.maxHp * 0.45);
    stepBoss(s4, 0.02, emit);
    expect(s4.activeBoss?.fakeDeathTriggered).toBe(true);
    expect(s4.activeBoss?.form).toBe(2);
    expect(s4.activeMusicClip).toBe('BossFinalB');
    expect(
      b4Events.some((e) => e.type === 'boss_phase_changed' && e.phaseIndex === 3 && e.fakeDeath),
    ).toBe(true);
  });

  it('enforces exact 22 Shop items totaling 370 SuperCrystals + 18 Scarabs across 6 merchants', () => {
    expect(SHOP_ITEMS.length).toBe(22);
    expect(SHOP_MERCHANT_NPCS.length).toBe(6);
    expect(SHOP_ECONOMY_TOTALS.totalSuperCrystals).toBe(TOTAL_SHOP_SUPER_CRYSTALS);
    expect(SHOP_ECONOMY_TOTALS.totalSuperCrystals).toBe(370);
    expect(SHOP_ECONOMY_TOTALS.totalScarabs).toBe(TOTAL_SHOP_SCARABS);
    expect(SHOP_ECONOMY_TOTALS.totalScarabs).toBe(18);

    const state = createInitialSimState(createEmptySaveSlot(0, 'Original'), getSceneDef('Overworld'), 11);
    // Insufficient currency rejected cleanly
    expect(purchaseShopItem(state, SHOP_ITEMS[0].id)).toEqual({
      ok: false,
      reason: 'insufficient_currency',
    });

    // Exact totals buy all 22 items down to 0 SC & 0 Scarabs
    state.player.superCrystals = 370;
    state.player.scarabs = 18;
    for (const item of SHOP_ITEMS) {
      expect(purchaseShopItem(state, item.id).ok).toBe(true);
    }
    expect(state.player.superCrystals).toBe(0);
    expect(state.player.scarabs).toBe(0);
    expect(purchaseShopItem(state, SHOP_ITEMS[0].id)).toEqual({
      ok: false,
      reason: 'already_owned',
    });
  });

  it('validates all 5 quantized 2.7247s Races and checkpoint/timeout state machine', () => {
    expect(RACE_COURSES.length).toBe(5);
    expect(RACE_MUSIC_LOOP_SECONDS).toBe(2.7247);
    expect(RACE_COURSES.map((r) => r.musicLoopCount)).toEqual([17, 9, 6, 5, 4]);
    expect(RACE_COURSES.map((r) => r.durationSeconds)).toEqual([46.32, 24.52, 16.35, 13.62, 10.9]);
    expect(RACE_COURSES.map((r) => r.checkpointCount)).toEqual([32, 25, 14, 11, 13]);
    expect(RACE_COURSES.reduce((acc, r) => acc + r.checkpoints.length, 0)).toBe(95);

    // Retail aliases resolve cleanly
    expect(getRaceDef('CaveArenaRace0')?.id).toBe('Race_Beach');
    expect(getRaceDef('Dungeon3Race0')?.id).toBe('Race_Swamp');
    expect(getRaceDef('Dungeon3Race1')?.id).toBe('Race_Sunken');
    expect(getRaceDef('Temple3Race0')?.id).toBe('Race_Desert');
    expect(getRaceDef('Temple3Race1')?.id).toBe('Race_Abyss');

    // Win flow & timeout defeat flow
    const state = createInitialSimState(createEmptySaveSlot(0, 'Original'), getSceneDef('Temple3'), 12);
    loadSceneIntoState(state, 'Temple3');
    expect(startRace(state, 'Race_Abyss')).toBe(true);
    const course = getRaceDef('Race_Abyss')!;
    for (const cp of course.checkpoints) {
      state.player.pos = { x: cp.pos.x, y: cp.pos.y };
      stepRace(state, 0.02);
    }
    expect(state.race.active).toBe(false);
    expect(state.race.completedRaces.Race_Abyss).toBe(true);
    expect(state.achievements.WinRace).toBe(true);

    // Timeout defeat test
    expect(startRace(state, 'Race_Desert')).toBe(true);
    const lossEvents: SimEvent[] = [];
    stepRace(state, 100, (e) => lossEvents.push(e));
    expect(state.race.active).toBe(false);
    expect(lossEvents.some((e) => e.type === 'race_finished' && !e.won)).toBe(true);
  });

  it('validates all 10 CaveArena stages, 7 hardcore bosses, 2 Hitless Medals/stage, 20 NPCs, 34 Achievements & 26 Biomes', () => {
    expect(ARENA_STAGES.length).toBe(ARENA_STAGE_COUNT);
    expect(ARENA_STAGE_COUNT).toBe(10);
    expect(Array.from(ARENA_BOSS_STAGE_INDEXES)).toEqual([2, 5, 8, 9]);
    expect(ARENA_MEDALS_PER_STAGE).toBe(2);
    expect(ARENA_METADATA.totalMedals).toBe(20);
    expect(ARENA_METADATA.hardcoreBossIds.length).toBe(7);

    // Verify Hitless Medal invalidation on damage vs clean Hitless clear
    const state = createInitialSimState(createEmptySaveSlot(0, 'Original'), getSceneDef('CaveArena'), 15);
    loadSceneIntoState(state, 'CaveArena');
    expect(startArenaStage(state, 0)).toBe(true);
    notifyArenaPlayerDamaged(state);
    // Clear waves
    state.enemies = [];
    stepArena(state, 0.02); // advances wave 0 -> wave 1
    state.enemies = [];
    stepArena(state, 0.02); // clears stage 0 (damaged)
    expect(state.arena.stageCleared[0]).toBe(true);
    expect(state.arena.stageHitless[0]).toBe(false);
    expect(getArenaMedalSummary(state).totalMedalsEarned).toBe(1);

    // Replay stage 0 hitless -> earns 2nd medal!
    expect(startArenaStage(state, 0)).toBe(true);
    state.enemies = [];
    stepArena(state, 0.02);
    state.enemies = [];
    stepArena(state, 0.02);
    expect(state.arena.stageHitless[0]).toBe(true);
    expect(getArenaMedalSummary(state).totalMedalsEarned).toBe(2);

    // 20 unique NPCs placed across the world
    expect(NPC_IDS.length).toBe(20);
    const placedNpcIds = new Set(ALL_WORLD_SCENES.flatMap((s) => s.npcs.map((n) => n.id)));
    expect(placedNpcIds.size).toBe(20);
    for (const npcId of NPC_IDS) {
      expect(placedNpcIds.has(npcId)).toBe(true);
    }

    // 8 MapRegions, 34 Achievements, 26 Biome Post-FX profiles, 5 Water Reflection colors
    expect(MAP_REGION_IDS.length).toBe(8);
    expect(ACHIEVEMENT_IDS.length).toBe(34);
    expect(ALL_ACHIEVEMENT_LIST.length).toBe(34);
    for (const achId of ACHIEVEMENT_IDS) {
      expect(ACHIEVEMENTS[achId].id).toBe(achId);
    }

    expect(POSTFX_BIOME_IDS.length).toBe(26);
    expect(ALL_BIOME_POSTFX_LIST.length).toBe(26);
    for (const biome of POSTFX_BIOME_IDS) {
      expect(BIOME_POSTFX_PROFILES[biome].biome).toBe(biome);
    }
    expect(getBiomeProfile('TownCave').biome).toBe('Cave');
    expect(getBiomeProfile('None').biome).toBe('Overworld');

    expect(WATER_TYPE_IDS.map((w) => WATER_REFLECTION_COLORS[w].reflectionColor)).toEqual([
      '#1baa99',
      '#008970',
      '#60844e',
      '#5e4d9c',
      '#e0b04a',
    ]);
  });
});
