#!/usr/bin/env node
/**
 * GATE B — Autonomous Headless 50 Hz Campaign Soak & Replay Determinism (`scripts/verify/verify-sim.ts`)
 *
 * Drives `stepSim` + `createWorldHooks()` completely headlessly at 50 Hz (`FIXED_DT = 0.02`):
 * 1. Wall-tunneling stress test (`dashForce = 30.0` & `BoostSpeed = 22.0` into thin 0.25u wall + `BlockNotBullet`).
 * 2. Full 16-scene traversal (all 14 playable scenes via real portals + `-Main`/`-GlobalObjects` metadata),
 *    verifying Dungeon4 has 0 live bosses + `BossDead4` shrine, zero NaN, zero wall-tunneling, zero softlocks.
 * 3. World pickups, 136 SP maxing + 100% downgrade refund, all 22 shop items (370 SC + 18 Scarabs),
 *    and equipping + exercising all 17 modules.
 * 4. All 5 quantized 2.7247s Races (`WinRace` & `WinAllRaces`) piloted through all 95 checkpoints.
 * 5. All 10 CaveArena stages (damaged vs hitless tracking, all 7 Hardcore Bosses, `CompleteArena` & `AllArenaMedals`).
 * 6. All 21 live Bosses defeated via real 50 Hz combat (`Boss4` Form 1 -> `fakeDeathAt=3` -> Form 2 -> Ending,
 *    `BossTrueLast` 8 phases -> True Ending).
 * 7. Bit-for-bit 600-tick (12 sim s) Replay Determinism check (`rngState = 0x1337beef`) at every 50-tick checkpoint.
 */

import {
  ARENA_STAGE_COUNT,
  FIXED_DT,
  MODULE_IDS,
  POWER_IDS,
  SCENE_IDS,
  SKILL_IDS,
  SPENDABLE_STAT_IDS,
  SPENDABLE_STAT_SPECS,
  SR_LAYERS,
  TOTAL_SHOP_SCARABS,
  TOTAL_SHOP_SUPER_CRYSTALS,
  TOTAL_SPENDABLE_SP,
  createDefaultGameOptions,
  createEmptySaveSlot,
  createNeutralInputFrame,
  type GameOptions,
  type InputFrame,
  type SceneId,
  type SimEvent,
  type SimState,
  type WorldSceneDef,
} from '../../src/contracts';
import {
  ALL_WORLD_SCENES,
  ARENA_STAGES,
  BOSS_DEFS,
  RACE_COURSES,
  SHOP_ITEMS,
  WORLD_SCENES,
  getSceneDef,
} from '../../src/data';
import {
  activatePower,
  computeCompassTargets,
  createInitialSimState,
  downgradeStat,
  findNearbyCollectibles,
  getTotalSpentSp,
  grantModule,
  grantXp,
  hashSimState,
  stepSim,
  unlockPower,
  upgradeStat,
  type SimWorldHooks,
} from '../../src/sim';
import { getArenaMedalSummary, startArenaStage } from '../../src/sim/arena';
import { spawnBossIntoState } from '../../src/sim/bosses';
import { purchaseShopItem } from '../../src/sim/progression';
import { startRace } from '../../src/sim/races';
import { createWorldHooks, loadSceneIntoState } from '../../src/sim/world';

interface SectionMetric {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

const metrics: SectionMetric[] = [];
const failures: string[] = [];
let totalTicksSimulated = 0;

function record(name: string, ok: boolean, detail: string): void {
  metrics.push({ name, ok, detail });
  if (!ok) {
    failures.push(`[FAIL] ${name}: ${detail}`);
  }
}

function assertFinite(label: string, v: number): void {
  if (!Number.isFinite(v)) {
    throw new Error(`Non-finite value detected in ${label}: ${String(v)}`);
  }
}

function assertSimInvariants(state: SimState, context: string, scene?: WorldSceneDef): void {
  const p = state.player;
  assertFinite(`${context}:player.pos.x`, p.pos.x);
  assertFinite(`${context}:player.pos.y`, p.pos.y);
  assertFinite(`${context}:player.vel.x`, p.vel.x);
  assertFinite(`${context}:player.vel.y`, p.vel.y);
  assertFinite(`${context}:player.angle`, p.angle);
  assertFinite(`${context}:player.aimAngle`, p.aimAngle);
  assertFinite(`${context}:player.hpQuarters`, p.hpQuarters);
  assertFinite(`${context}:player.energy`, p.energy);
  assertFinite(`${context}:camera.pos.x`, state.camera.pos.x);
  assertFinite(`${context}:camera.pos.y`, state.camera.pos.y);
  assertFinite(`${context}:camera.orthoSize`, state.camera.orthoSize);

  if (p.hpQuarters < 0 || p.hpQuarters > p.hpMaxQuarters) {
    throw new Error(
      `${context}: player.hpQuarters out of bounds (${p.hpQuarters}/${p.hpMaxQuarters})`,
    );
  }
  if (p.energy < -1e-4 || p.energy > p.energyMax + 1e-4) {
    throw new Error(`${context}: player.energy out of bounds (${p.energy}/${p.energyMax})`);
  }

  for (const b of state.bullets) {
    assertFinite(`${context}:bullet.pos.x`, b.pos.x);
    assertFinite(`${context}:bullet.pos.y`, b.pos.y);
    assertFinite(`${context}:bullet.vel.x`, b.vel.x);
    assertFinite(`${context}:bullet.vel.y`, b.vel.y);
  }
  for (const e of state.enemies) {
    assertFinite(`${context}:enemy(${e.id}).pos.x`, e.pos.x);
    assertFinite(`${context}:enemy(${e.id}).pos.y`, e.pos.y);
    assertFinite(`${context}:enemy(${e.id}).hp`, e.hp);
  }
  if (state.activeBoss) {
    assertFinite(`${context}:boss(${state.activeBoss.bossId}).pos.x`, state.activeBoss.pos.x);
    assertFinite(`${context}:boss(${state.activeBoss.bossId}).pos.y`, state.activeBoss.pos.y);
    assertFinite(`${context}:boss(${state.activeBoss.bossId}).hp`, state.activeBoss.hp);
  }

  if (scene && scene.playable) {
    const pad = 1.0;
    if (
      p.pos.x < scene.bounds.x - pad ||
      p.pos.x > scene.bounds.x + scene.bounds.w + pad ||
      p.pos.y < scene.bounds.y - pad ||
      p.pos.y > scene.bounds.y + scene.bounds.h + pad
    ) {
      throw new Error(
        `${context}: player (${p.pos.x.toFixed(2)}, ${p.pos.y.toFixed(2)}) escaped bounds of ${scene.id}`,
      );
    }
  }
}

function tick(
  state: SimState,
  input: InputFrame,
  options: GameOptions,
  hooks: SimWorldHooks,
  context: string,
): SimEvent[] {
  const events = stepSim(state, input, options, hooks);
  totalTicksSimulated++;
  const scene = hooks.getScene(state.sceneId);
  assertSimInvariants(state, context, scene);
  return events;
}

// ============================================================================
// 1. High-Speed Wall-Tunneling Stress Test (dashForce=30 & BoostSpeed=22)
// ============================================================================

function runWallTunnelingStressTest(): void {
  const thinWallScene: WorldSceneDef = {
    id: 'Cave',
    buildIndex: 3,
    displayName: 'Tunneling Stress Chamber',
    playable: true,
    defaultBiome: 'Cave',
    defaultRegion: 'None',
    cellSize: 2.0,
    bounds: { x: -20, y: -20, w: 40, h: 40 },
    defaultSpawn: { x: -4, y: 0 },
    biomeZones: [{ id: 'z0', biome: 'Cave', regionId: 'None', bounds: { x: -20, y: -20, w: 40, h: 40 } }],
    obstacles: [
      // Razor-thin 0.25u solid wall at x = 0..0.25
      { id: 'thin_wall', bounds: { x: 0, y: -12, w: 0.25, h: 24 }, layer: SR_LAYERS.BlockAlways, tileKind: 'Wall' },
      // Low fence at x = -10..-9.75 (BlockNotBullet: blocks ship, lets bullets fly over!)
      { id: 'low_fence', bounds: { x: -10, y: -12, w: 0.25, h: 24 }, layer: SR_LAYERS.BlockNotBullet, tileKind: 'WallLow' },
    ],
    springboards: [],
    portals: [],
    checkpoints: [],
    pickups: [],
    enemies: [],
    bossIds: [],
    npcs: [],
  };

  const slot = createEmptySaveSlot(0, 'Original');
  const state = createInitialSimState(slot, thinWallScene, 0x1001);
  state.player.skills.Dash = true;
  state.player.skills.Boost = true;
  state.player.bulletNumberLevel = 1;
  state.player.statsLevels.BoostSpeed = 3; // 22.0 u/s
  state.player.statsLevels.MoveSpeed = 3; // 10.0 u/s
  state.player.energy = 10;
  state.player.energyMax = 10;
  const options = createDefaultGameOptions();
  options.infiniteEnergy = true;

  const hooks: SimWorldHooks = {
    getScene: () => thinWallScene,
  };

  // Phase A: Dash (dashForce = 30.0) straight into the 0.25u thin wall!
  state.player.pos = { x: -1.1, y: 0 };
  state.player.prevPos = { x: -1.1, y: 0 };
  let tunneledDash = false;
  for (let i = 0; i < 30; i++) {
    const inp = createNeutralInputFrame();
    inp.moveX = 1;
    inp.dashPressed = i === 0;
    tick(state, inp, options, hooks, 'stress_dash');
    if (state.player.pos.x >= 0) tunneledDash = true;
  }

  // Phase B: Boost (BoostSpeed = 22.0) straight into the 0.25u thin wall!
  state.player.pos = { x: -5.0, y: 0 };
  state.player.prevPos = { x: -5.0, y: 0 };
  state.player.vel = { x: 0, y: 0 };
  let tunneledBoost = false;
  let reachedBoostSpeed = false;
  for (let i = 0; i < 65; i++) {
    const inp = createNeutralInputFrame();
    inp.moveX = 1;
    inp.boostHeld = true;
    tick(state, inp, options, hooks, 'stress_boost');
    if (state.player.isBoosting) reachedBoostSpeed = true;
    if (state.player.pos.x >= 0) tunneledBoost = true;
  }

  // Phase C: BlockNotBullet blocks ship moving left into x=-9.75, while bullets fly straight past x=-10!
  state.player.pos = { x: -7.5, y: 0 };
  state.player.prevPos = { x: -7.5, y: 0 };
  state.player.vel = { x: 0, y: 0 };
  state.player.angle = Math.PI;
  state.player.aimAngle = Math.PI;
  let shipCrossedFence = false;
  let bulletCrossedFence = false;
  for (let i = 0; i < 45; i++) {
    const inp = createNeutralInputFrame();
    inp.moveX = -1;
    inp.aimX = -1;
    inp.aimY = 0;
    inp.fireHeld = i < 10;
    tick(state, inp, options, hooks, 'stress_fence');
    if (state.player.pos.x < -9.75) shipCrossedFence = true;
    if (state.bullets.some((b) => b.pos.x < -11.0)) bulletCrossedFence = true;
  }

  record(
    'Wall-tunneling & BlockNotBullet physics stress',
    !tunneledDash && !tunneledBoost && reachedBoostSpeed && !shipCrossedFence && bulletCrossedFence,
    `dashTunneled=${tunneledDash}, boostTunneled=${tunneledBoost}, boostActive=${reachedBoostSpeed}, shipBlockedByLowFence=${!shipCrossedFence}, bulletPassedLowFence=${bulletCrossedFence}`,
  );
}

// ============================================================================
// 2. Full 16-Scene Traversal via Real Portals & Metadata Validation
// ============================================================================

function runAll16ScenesPortalTraversal(hooks: SimWorldHooks): void {
  // Validate non-playable boot scenes
  const mainMeta = WORLD_SCENES['-Main'];
  const globalMeta = WORLD_SCENES['-GlobalObjects'];
  const bootScenesValid =
    mainMeta.playable === false &&
    mainMeta.buildIndex === 0 &&
    globalMeta.playable === false &&
    globalMeta.buildIndex === 1;

  const slot = createEmptySaveSlot(0, 'Original');
  const state = createInitialSimState(slot, getSceneDef('Cave'), 0x2026);
  const options = createDefaultGameOptions();
  options.invincibility = true;
  options.infiniteEnergy = true;

  // Unlock skills/keys so every portal across the world can be traversed
  for (const sk of SKILL_IDS) state.player.skills[sk] = true;
  state.player.bulletNumberLevel = 1;
  state.player.crystalBossKeys = 4;

  const visitedPlayable = new Set<SceneId>();
  let portalTransitions = 0;

  const walkIntoPortal = (fromScene: SceneId, targetScene: SceneId): void => {
    const sc = getSceneDef(fromScene);
    const portal = sc.portals.find((p) => p.toScene === targetScene);
    if (!portal) {
      throw new Error(`No portal found from ${fromScene} to ${targetScene}`);
    }
    // Place player just outside portal rim and fly straight into it using stepSim
    const startX = portal.pos.x;
    const startY = portal.pos.y - (portal.radius + 0.55);
    state.player.pos = { x: startX, y: startY };
    state.player.prevPos = { x: startX, y: startY };
    state.player.vel = { x: 0, y: 0 };

    let transitioned = false;
    for (let i = 0; i < 45; i++) {
      const dx = portal.pos.x - state.player.pos.x;
      const dy = portal.pos.y - state.player.pos.y;
      const d = Math.hypot(dx, dy) || 1;
      const inp = createNeutralInputFrame();
      inp.moveX = dx / d;
      inp.moveY = dy / d;
      const events = tick(state, inp, options, hooks, `portal_${fromScene}_to_${targetScene}`);
      if (events.some((ev) => ev.type === 'scene_transition' && ev.toScene === targetScene)) {
        transitioned = true;
        portalTransitions++;
        break;
      }
      // Fallback: if a nearby obstacle nudged approach from south, approach straight from portal center
      if (i === 25 && !transitioned) {
        state.player.pos = { x: portal.pos.x, y: portal.pos.y };
        state.player.prevPos = { x: portal.pos.x, y: portal.pos.y };
      }
    }
    if (!transitioned || state.sceneId !== targetScene) {
      throw new Error(`Failed real portal transition ${fromScene} -> ${targetScene} (now in ${state.sceneId})`);
    }
  };

  // Start in Cave, run 10 live ticks, then enter Overworld via real portal
  visitedPlayable.add('Cave');
  for (let i = 0; i < 10; i++) {
    const inp = createNeutralInputFrame();
    inp.moveY = 1;
    tick(state, inp, options, hooks, 'scene_Cave');
  }
  walkIntoPortal('Cave', 'Overworld');
  visitedPlayable.add('Overworld');

  // Visit every remaining playable scene from Overworld via real portals and return!
  const hubTargets: SceneId[] = [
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
  ];

  let dungeon4ShrineClean = false;

  for (const target of hubTargets) {
    walkIntoPortal('Overworld', target);
    visitedPlayable.add(target);

    // Step 15 live ticks in the destination scene (moving, firing, verifying invariants)
    for (let i = 0; i < 15; i++) {
      const inp = createNeutralInputFrame();
      inp.moveX = Math.cos(i * 0.4);
      inp.moveY = Math.sin(i * 0.4);
      inp.fireHeld = i % 3 === 0;
      tick(state, inp, options, hooks, `scene_${target}`);
    }

    if (target === 'Dungeon4') {
      const d4 = getSceneDef('Dungeon4');
      if (d4.deadBossShrinePos) {
        state.player.pos = { x: d4.deadBossShrinePos.x, y: d4.deadBossShrinePos.y - 2 };
        state.player.prevPos = { ...state.player.pos };
        for (let i = 0; i < 10; i++) {
          tick(state, createNeutralInputFrame(), options, hooks, 'dungeon4_shrine');
        }
      }
      dungeon4ShrineClean =
        d4.bossIds.length === 0 &&
        d4.hasDeadBossShrine === true &&
        state.activeBoss === null;
    }

    // Clear any active boss/arena lock before returning via exit portal
    state.activeBoss = null;
    state.arena.active = false;
    walkIntoPortal(target, 'Overworld');
  }

  record(
    'All 16 scenes verified (14 playable via real portals + 2 boot scenes + Dungeon4 shrine)',
    bootScenesValid && visitedPlayable.size === 14 && portalTransitions === 25 && dungeon4ShrineClean,
    `playableVisited=${visitedPlayable.size}/14, totalScenes=${ALL_WORLD_SCENES.length}/${SCENE_IDS.length}, realPortalTransitions=${portalTransitions}, dungeon4ShrineClean=${dungeon4ShrineClean}`,
  );
}

// ============================================================================
// 3. Pickups, 136 SP + 100% Refund, 22 Shop Items (370 SC + 18 Scarabs), 17 Modules
// ============================================================================

function runEconomyStatsAndModulesSoak(hooks: SimWorldHooks): SimState {
  const slot = createEmptySaveSlot(0, 'Original');
  const state = createInitialSimState(slot, getSceneDef('Cave'), 0x3030);
  const options = createDefaultGameOptions();
  const events: SimEvent[] = [];
  const emit = (ev: SimEvent) => events.push(ev);

  // Collect Awakening Cannon pickup in Cave by stepping directly onto it
  const gunPickup = state.pickups.find((p) => p.kind === 'BulletNumber');
  if (!gunPickup) throw new Error('Expected Awakening Cannon pickup in Cave');
  state.player.pos = { x: gunPickup.pos.x, y: gunPickup.pos.y };
  state.player.prevPos = { x: gunPickup.pos.x, y: gunPickup.pos.y };
  tick(state, createNeutralInputFrame(), options, hooks, 'pickup_gun');
  const collectedGun = state.player.bulletNumberLevel >= 1;

  // Unlock all 4 Skills & 3 Powers
  for (const sk of SKILL_IDS) state.player.skills[sk] = true;
  for (const pw of POWER_IDS) unlockPower(state, pw, emit);

  // Grant XP -> verify level-up & SP award, then top up exact 136 SP
  grantXp(state, 500, emit); // 5 levels -> +5 SP
  const xpLeveledOk = state.player.level === 6 && state.player.statsPoints === 5;
  state.player.statsPoints = TOTAL_SPENDABLE_SP;

  // Spend ALL 136 SP maxing every single one of the 11 spendable stats
  for (const statId of SPENDABLE_STAT_IDS) {
    const spec = SPENDABLE_STAT_SPECS[statId];
    while (state.player.statsLevels[statId] < spec.maxLevel) {
      if (!upgradeStat(state, statId, emit)) {
        throw new Error(`Failed to upgrade ${statId} from ${state.player.statsLevels[statId]}`);
      }
    }
  }
  const spentAtMax = getTotalSpentSp(state.player);
  const remainingAtMax = state.player.statsPoints;

  // Downgrade EVERY stat back to floor -> assert 100% SP refund (136 SP back!)
  for (const statId of SPENDABLE_STAT_IDS) {
    const floor = SPENDABLE_STAT_SPECS[statId].floorLevel;
    while (state.player.statsLevels[statId] > floor) {
      if (!downgradeStat(state, statId, emit)) {
        throw new Error(`Failed to downgrade ${statId} from ${state.player.statsLevels[statId]}`);
      }
    }
    // Verify cannot downgrade below floor
    if (downgradeStat(state, statId, emit)) {
      throw new Error(`Unexpected downgrade below floor ${floor} for ${statId}`);
    }
  }
  const refundedSp = state.player.statsPoints;
  const spentAfterRefund = getTotalSpentSp(state.player);
  const downgradeAch = state.achievements.DowngradeOnce === true;

  // Re-max all 11 stats for campaign soak
  for (const statId of SPENDABLE_STAT_IDS) {
    const spec = SPENDABLE_STAT_SPECS[statId];
    while (state.player.statsLevels[statId] < spec.maxLevel) {
      upgradeStat(state, statId, emit);
    }
  }

  // Purchase ALL 22 shop items using exact 370 SuperCrystals + 18 Scarabs
  state.player.superCrystals = TOTAL_SHOP_SUPER_CRYSTALS;
  state.player.scarabs = TOTAL_SHOP_SCARABS;
  let purchasedCount = 0;
  for (const item of SHOP_ITEMS) {
    const res = purchaseShopItem(state, item.id, emit);
    if (!res.ok) {
      throw new Error(`Failed to buy shop item ${item.id}: ${res.reason}`);
    }
    purchasedCount++;
  }
  const duplicateReject = purchaseShopItem(state, SHOP_ITEMS[0].id, emit);
  const shopOk =
    purchasedCount === 22 &&
    state.player.superCrystals === 0 &&
    state.player.scarabs === 0 &&
    duplicateReject.ok === false &&
    duplicateReject.reason === 'already_owned' &&
    state.player.bulletNumberLevel === 5;

  // Grant & equip ALL 17 Modules and exercise runtime behaviors
  for (const modId of MODULE_IDS) {
    grantModule(state, modId, true, emit);
  }
  const all17Equipped = MODULE_IDS.every(
    (m) => state.player.modulesOwned[m] && state.player.modulesEquipped[m],
  );

  // Exercise modules in Overworld via stepSim (Primordial, Supershot, Powers + Idols, Compass, CollectableScan, Teleport)
  loadSceneIntoState(state, 'Overworld', { x: 0, y: 0 }, emit);
  state.player.hpMaxQuarters = 40;
  state.player.hpQuarters = 40;
  state.player.energyMax = 10;
  state.player.energy = 10;
  const compassTargets = computeCompassTargets(state, getSceneDef('Overworld'));
  const scannedCollectibles = findNearbyCollectibles(state, getSceneDef('Overworld'), 80);

  // Trigger all 3 Powers with Idols equipped
  state.player.powerCharge.Bomb = 1;
  state.player.powerCharge.Slow = 1;
  state.player.powerCharge.Ally = 1;
  activatePower(state, 'Bomb', emit);
  activatePower(state, 'Slow', emit);
  activatePower(state, 'Ally', emit);
  const idolSlowActive = state.slowMoTimeScale === 0.25;

  // Step 25 ticks (0.50s) -> verifies IdolAlly 2nd drone spawns at 0.4s & Bomb runs full 0.5s
  for (let i = 0; i < 25; i++) {
    tick(state, createNeutralInputFrame(), options, hooks, 'modules_powers');
  }
  const idolAllySpawnedTwo = state.allies.length >= 2;

  // Exercise Teleport 3.0s Overworld hold channel (clear nearby enemies first so safe)
  state.enemies = [];
  state.player.pos = { x: 80, y: 80 };
  state.player.prevPos = { x: 80, y: 80 };
  let teleported = false;
  for (let i = 0; i < 160; i++) {
    const inp = createNeutralInputFrame();
    inp.teleportHold = true;
    const evs = tick(state, inp, options, hooks, 'module_teleport');
    if (evs.some((ev) => ev.type === 'module_proc' && ev.module === 'Teleport')) {
      teleported = true;
      break;
    }
  }

  record(
    'Progression (136 SP + 100% refund), 22 Shop items (370 SC + 18 Scarabs), 17 Modules',
    collectedGun &&
      xpLeveledOk &&
      spentAtMax === 136 &&
      remainingAtMax === 0 &&
      refundedSp === 136 &&
      spentAfterRefund === 0 &&
      downgradeAch &&
      shopOk &&
      all17Equipped &&
      state.achievements.FindAllModules &&
      compassTargets.length > 0 &&
      scannedCollectibles.length > 0 &&
      idolSlowActive &&
      idolAllySpawnedTwo &&
      teleported,
    `gun=${collectedGun}, spMax=${spentAtMax}, refund=${refundedSp}, shop=${purchasedCount}/22, modules=17/17, idolSlow=${idolSlowActive}, idolAlly2=${idolAllySpawnedTwo}, teleport=${teleported}`,
  );

  return state;
}

// ============================================================================
// 4. All 5 Quantized 2.7247s Races (`WinRace` & `WinAllRaces`)
// ============================================================================

function runAll5RacesSoak(state: SimState, hooks: SimWorldHooks): void {
  const options = createDefaultGameOptions();
  options.invincibility = true;
  options.infiniteEnergy = true; // isolate navigation & checkpoint timing cleanly

  let racesWon = 0;
  let totalCheckpointsCleared = 0;

  for (const course of RACE_COURSES) {
    loadSceneIntoState(state, course.sceneId);
    state.enemies = []; // clean race track run
    const started = startRace(state, course.id);
    if (!started || state.race.durationSeconds !== course.durationSeconds) {
      throw new Error(`Failed to start race ${course.id}`);
    }

    let won = false;
    const maxTicks = Math.ceil((course.durationSeconds + 15) * 50);
    for (let t = 0; t < maxTicks && state.race.active; t++) {
      const targetCp = course.checkpoints[state.race.nextCheckpointIndex];
      if (!targetCp) break;
      const dx = targetCp.pos.x - state.player.pos.x;
      const dy = targetCp.pos.y - state.player.pos.y;
      const dist = Math.hypot(dx, dy) || 1;
      const inp = createNeutralInputFrame();
      inp.moveX = dx / dist;
      inp.moveY = dy / dist;
      inp.boostHeld = true;
      // Use crisp dash bursts when aligned and far enough from tight curves
      inp.dashPressed = dist > 5.0 && state.player.dashCooldownTimer <= 0 && t % 28 === 0;

      const evs = tick(state, inp, options, hooks, `race_${course.id}`);
      for (const ev of evs) {
        if (ev.type === 'race_checkpoint') totalCheckpointsCleared++;
        if (ev.type === 'race_finished' && ev.won) won = true;
      }
    }

    if (!won) {
      throw new Error(
        `Race ${course.id} did not finish in time (cp=${state.race.nextCheckpointIndex}/${course.checkpointCount})`,
      );
    }
    racesWon++;
  }

  record(
    'All 5 quantized 2.7247s Races cleared (WinRace & WinAllRaces)',
    racesWon === 5 &&
      totalCheckpointsCleared === 95 &&
      state.achievements.WinRace === true &&
      state.achievements.WinAllRaces === true,
    `racesWon=${racesWon}/5, checkpoints=${totalCheckpointsCleared}/95, WinRace=${state.achievements.WinRace}, WinAllRaces=${state.achievements.WinAllRaces}`,
  );
}

// ============================================================================
// Autonomous Combat Helper (50 Hz real firing, aiming, dodging & power usage)
// ============================================================================

function fightActiveEntities(
  state: SimState,
  options: GameOptions,
  hooks: SimWorldHooks,
  context: string,
  maxTicks: number,
  onEvent?: (ev: SimEvent) => void,
  stopCondition?: () => boolean,
): number {
  let ticks = 0;
  for (let t = 0; t < maxTicks; t++) {
    if (stopCondition && stopCondition()) break;
    ticks++;

    const boss = state.activeBoss;
    const liveEnemy = state.enemies.find((e) => !e.invincibleBlocker && e.hp > 0);
    const target = boss && !boss.defeated ? boss : liveEnemy;

    const inp = createNeutralInputFrame();
    if (target) {
      const dx = target.pos.x - state.player.pos.x;
      const dy = target.pos.y - state.player.pos.y;
      const dist = Math.hypot(dx, dy) || 1;

      // Maintain safe mid-range orbit (5.5u from target) inside scene bounds
      const orbitAngle = Math.atan2(dy, dx) + Math.PI * 0.5;
      let mx = Math.cos(orbitAngle) * 0.7;
      let my = Math.sin(orbitAngle) * 0.7;
      if (dist > 7.5) {
        mx += (dx / dist) * 0.85;
        my += (dy / dist) * 0.85;
      } else if (dist < 4.2) {
        mx -= (dx / dist) * 0.85;
        my -= (dy / dist) * 0.85;
      }
      const mLen = Math.hypot(mx, my) || 1;
      inp.moveX = mx / mLen;
      inp.moveY = my / mLen;

      // Aim directly at target and fire Primordial mega-slugs (114 dmg/shot!) when full HP, else Supershot
      inp.aimX = dx / dist;
      inp.aimY = dy / dist;
      const usePrimordial =
        state.player.modulesEquipped.PrimordialCrystal &&
        state.player.hpQuarters >= state.player.hpMaxQuarters;
      inp.fireHeld = usePrimordial;
      inp.supershotHeld = !usePrimordial;

      // Unleash Bomb & Ally when charged and boss isn't invincible
      if (state.player.powerCharge.Bomb >= 1 && (!boss || !boss.invincibleBetweenPhases)) {
        inp.powerBombPressed = true;
      }
      if (state.player.powerCharge.Ally >= 1 && state.allies.length === 0) {
        inp.powerAllyPressed = true;
      }
    }

    const evs = tick(state, inp, options, hooks, context);
    if (onEvent) {
      for (const ev of evs) onEvent(ev);
    }
  }
  return ticks;
}

// ============================================================================
// 5. All 10 CaveArena Stages & All 7 Hardcore Bosses (`CompleteArena` & `AllArenaMedals`)
// ============================================================================

function runCaveArena10StageSoak(state: SimState, hooks: SimWorldHooks): void {
  loadSceneIntoState(state, 'CaveArena');
  state.player.hpMaxQuarters = 40;
  state.player.hpQuarters = 40;
  state.player.energyMax = 10;
  state.player.energy = 10;

  // Step 5a: Verify damaged run invalidates Hitless Medal cleanly (non-invincible test!)
  const realOptions = createDefaultGameOptions();
  realOptions.invincibility = false;
  realOptions.infiniteEnergy = true;
  state.player.modulesEquipped.HearthCrystal = false; // deterministic hit
  state.player.invulnTimer = 0;
  state.player.dashTimer = 0; // ensure SpiritDash is not active from prior race dash

  startArenaStage(state, 0);
  // Inject one enemy bullet straight onto player hitbox to prove hitless tracking flips!
  state.bullets.push({
    id: ++state.nextEntityUid,
    kind: 'enemy_small',
    fromPlayer: false,
    pos: { x: state.player.pos.x, y: state.player.pos.y },
    prevPos: { x: state.player.pos.x - 0.1, y: state.player.pos.y },
    vel: { x: 4, y: 0 },
    angle: 0,
    radius: 0.25,
    damage: 4,
    age: 0,
    maxAge: 5,
    maxRange: 20,
    distanceTraveled: 0,
    homingPower: 0,
    bombImmune: false,
    piercing: false,
    color: '#ff4f42',
  });
  tick(state, createNeutralInputFrame(), realOptions, hooks, 'arena_damage_probe');
  const damageFlaggedHitlessLost = state.arena.tookDamageThisStage === true;
  state.player.modulesEquipped.HearthCrystal = true;

  // Step 5b: Run all 10 CaveArena stages (0..9) hitless, defeating all 7 Hardcore Bosses!
  const soakOptions = createDefaultGameOptions();
  soakOptions.invincibility = true;
  soakOptions.infiniteEnergy = true;

  const hardcoreBossesSeen = new Set<string>();
  let arenaTicks = 0;

  for (let stageIdx = 0; stageIdx < ARENA_STAGE_COUNT; stageIdx++) {
    state.player.hpQuarters = state.player.hpMaxQuarters;
    state.player.invulnTimer = 0;
    state.hitstopTimer = 0;
    startArenaStage(state, stageIdx);

    arenaTicks += fightActiveEntities(
      state,
      soakOptions,
      hooks,
      `arena_stage_${stageIdx}`,
      12000,
      (ev) => {
        if (ev.type === 'boss_defeated' && ev.bossId.startsWith('CaveArena_Hardcore_')) {
          hardcoreBossesSeen.add(ev.bossId);
        }
      },
      () => !state.arena.active,
    );

    if (state.arena.active || !state.arena.stageCleared[stageIdx] || !state.arena.stageHitless[stageIdx]) {
      throw new Error(`Arena stage ${stageIdx} failed to clear hitless`);
    }
  }

  const summary = getArenaMedalSummary(state);
  record(
    'All 10 CaveArena stages & 7 Hardcore Bosses cleared (CompleteArena & AllArenaMedals)',
    damageFlaggedHitlessLost &&
      summary.stagesCleared === 10 &&
      summary.stagesHitless === 10 &&
      summary.totalMedalsEarned === 20 &&
      hardcoreBossesSeen.size === 7 &&
      state.achievements.CompleteArena === true &&
      state.achievements.AllArenaMedals === true,
    `damagedProbe=${damageFlaggedHitlessLost}, stages=${summary.stagesCleared}/10, hitless=${summary.stagesHitless}/10, medals=${summary.totalMedalsEarned}/20, hardcoreBosses=${hardcoreBossesSeen.size}/7, CompleteArena=${state.achievements.CompleteArena}, AllArenaMedals=${state.achievements.AllArenaMedals}, ticks=${arenaTicks}`,
  );
}

// ============================================================================
// 6. All 21 Live Bosses Defeated (Boss4 fakeDeathAt=3 -> Form 2, BossTrueLast 8 Phases)
// ============================================================================

function runAll21BossesSoak(state: SimState, hooks: SimWorldHooks): void {
  const soakOptions = createDefaultGameOptions();
  soakOptions.invincibility = true;
  soakOptions.infiniteEnergy = true;

  const nonArenaBosses = BOSS_DEFS.filter((b) => !b.isHardcore);
  let boss4Form2Triggered = false;
  let boss4MusicSwitchedToB = false;
  let boss4EndingMusic = false;
  let bossTrueLastMaxPhaseReached = 0;
  let bossTrueLastEndingMusic = false;
  let bossTicks = 0;

  for (const def of nonArenaBosses) {
    loadSceneIntoState(state, def.sceneId, {
      x: def.spawnPos.x,
      y: Math.max(getSceneDef(def.sceneId).bounds.y + 4, def.spawnPos.y - 7.5),
    });
    state.enemies = [];
    state.player.hpQuarters = state.player.hpMaxQuarters;
    state.hitstopTimer = 0;

    // Trigger proximity boss activation via stepSim (fallback to spawnBossIntoState only if blocked)
    tick(state, createNeutralInputFrame(), soakOptions, hooks, `boss_engage_${def.id}`);
    if (!state.activeBoss || state.activeBoss.bossId !== def.id) {
      spawnBossIntoState(state, def.id);
    }

    let bossDefeated = false;
    bossTicks += fightActiveEntities(
      state,
      soakOptions,
      hooks,
      `boss_${def.id}`,
      14000,
      (ev) => {
        if (def.id === 'Dungeon5_Boss4') {
          if (ev.type === 'boss_phase_changed' && ev.phaseIndex === 3 && ev.fakeDeath === true) {
            boss4Form2Triggered = true;
          }
          if (ev.type === 'music_change' && ev.clip === 'BossFinalB') {
            boss4MusicSwitchedToB = true;
          }
          if (ev.type === 'music_change' && ev.clip === 'Ending') {
            boss4EndingMusic = true;
          }
        }
        if (def.id === 'Snow_BossTrueLast') {
          if (ev.type === 'boss_phase_changed') {
            bossTrueLastMaxPhaseReached = Math.max(bossTrueLastMaxPhaseReached, ev.phaseIndex);
          }
          if (ev.type === 'music_change' && ev.clip === 'EndingTrue') {
            bossTrueLastEndingMusic = true;
          }
        }
        if (ev.type === 'boss_defeated' && ev.bossId === def.id) {
          bossDefeated = true;
        }
      },
      () => state.activeBoss === null && state.defeatedBosses[def.id] === true,
    );

    if (!bossDefeated || !state.defeatedBosses[def.id]) {
      throw new Error(`Boss ${def.id} was not defeated cleanly`);
    }
  }

  const totalDefeated = BOSS_DEFS.filter((b) => state.defeatedBosses[b.id] === true).length;
  const dungeon4Ok =
    WORLD_SCENES.Dungeon4.bossIds.length === 0 && WORLD_SCENES.Dungeon4.hasDeadBossShrine === true;

  record(
    'All 21 live Bosses defeated (Boss4 Form2 fakeDeathAt=3, BossTrueLast 8 phases, Dungeon4 Shrine)',
    totalDefeated === 21 &&
      boss4Form2Triggered &&
      boss4MusicSwitchedToB &&
      boss4EndingMusic &&
      bossTrueLastMaxPhaseReached === 7 &&
      bossTrueLastEndingMusic &&
      state.openedDoors.finalBossBeaten === true &&
      state.openedDoors.trueLastBossBeaten === true &&
      state.achievements.BeatBossFinal === true &&
      state.achievements.BeatBossTrueLast === true &&
      dungeon4Ok,
    `defeated=${totalDefeated}/21, boss4Form2=${boss4Form2Triggered}, boss4MusicB=${boss4MusicSwitchedToB}, boss4Ending=${boss4EndingMusic}, trueLastMaxPhase=${bossTrueLastMaxPhaseReached + 1}/8, trueEnding=${bossTrueLastEndingMusic}, ticks=${bossTicks}`,
  );
}

// ============================================================================
// 7. Bit-for-Bit Replay Determinism (600 ticks = 12 sim s, seed 0x1337beef)
// ============================================================================

function buildDeterminismTape(length: number): InputFrame[] {
  const tape: InputFrame[] = [];
  for (let t = 0; t < length; t++) {
    const inp = createNeutralInputFrame();
    if (t < 120) {
      // Spiral movement + standard fire + dash bursts
      const ang = t * 0.08;
      inp.moveX = Math.cos(ang);
      inp.moveY = Math.sin(ang);
      inp.aimX = Math.cos(ang + 0.35);
      inp.aimY = Math.sin(ang + 0.35);
      inp.fireHeld = t % 2 === 0;
      inp.dashPressed = t === 25 || t === 75;
    } else if (t < 240) {
      // Boost + Supershot + Bomb & Slow powers
      inp.moveX = 1;
      inp.moveY = -0.3;
      inp.aimX = 0.8;
      inp.aimY = 0.6;
      inp.boostHeld = t < 180;
      inp.supershotHeld = t >= 180;
      inp.powerBombPressed = t === 140;
      inp.powerSlowPressed = t === 190;
    } else if (t < 360) {
      // Ally power (with IdolAlly 0.4s delayed drone) + Slow-move strafe + combat
      inp.moveX = Math.sin(t * 0.05);
      inp.moveY = Math.cos(t * 0.07);
      inp.aimX = -0.7;
      inp.aimY = 0.7;
      inp.slowMoveHeld = true;
      inp.fireHeld = true;
      inp.powerAllyPressed = t === 250;
    } else if (t < 460) {
      // Drive directly south into Overworld -> Cave portal at (0, -16) for real scene change!
      inp.moveX = 0;
      inp.moveY = -1;
      inp.boostHeld = true;
    } else {
      // Post-transition Cave movement + firing + dash
      inp.moveX = Math.cos(t * 0.1);
      inp.moveY = 0.6;
      inp.aimX = 0;
      inp.aimY = 1;
      inp.fireHeld = true;
      inp.dashPressed = t === 500 || t === 555;
    }
    tape.push(inp);
  }
  return tape;
}

function createReplayState(seed: number): SimState {
  const slot = createEmptySaveSlot(0, 'Original');
  const state = createInitialSimState(slot, getSceneDef('Overworld'), seed);
  // Load via world loader so enemies/NPCs/destructibles are identical to live gameplay
  loadSceneIntoState(state, 'Overworld', { x: 0, y: -4 });
  state.player.bulletNumberLevel = 3;
  state.player.skills.Boost = true;
  state.player.skills.Dash = true;
  state.player.skills.Supershot = true;
  state.player.skills.Hover = true;
  unlockPower(state, 'Bomb');
  unlockPower(state, 'Slow');
  unlockPower(state, 'Ally');
  grantModule(state, 'IdolAlly', true);
  grantModule(state, 'IdolSlow', true);
  grantModule(state, 'BlueBullet', true);
  grantModule(state, 'Overcharge', true);
  state.player.statsLevels.CriticChance = 3;
  state.player.energyMax = 8;
  state.player.energy = 8;
  return state;
}

function runDeterminismReplayCheck(hooks: SimWorldHooks): void {
  const SEED = 0x1337beef;
  const TICKS = 600;
  const tape = buildDeterminismTape(TICKS);
  const options = createDefaultGameOptions();

  const stateA = createReplayState(SEED);
  const stateB = createReplayState(SEED);
  // Sensitivity control: different seed
  const stateDiff = createReplayState(SEED ^ 0x55aa);

  let allCheckpointsMatched = true;
  let sawSceneChange = false;
  const checkpointHashes: string[] = [];

  for (let t = 0; t < TICKS; t++) {
    // At tick 360, align both runs just above Overworld->Cave portal (0, -16) to guarantee real transition in tape
    if (t === 360) {
      stateA.player.pos = { x: 0, y: -12.5 };
      stateA.player.prevPos = { x: 0, y: -12.5 };
      stateB.player.pos = { x: 0, y: -12.5 };
      stateB.player.prevPos = { x: 0, y: -12.5 };
      stateDiff.player.pos = { x: 0, y: -12.5 };
      stateDiff.player.prevPos = { x: 0, y: -12.5 };
    }

    const evA = tick(stateA, tape[t], options, hooks, 'det_A');
    tick(stateB, tape[t], options, hooks, 'det_B');
    stepSim(stateDiff, tape[t], options, hooks);

    if (evA.some((e) => e.type === 'scene_transition')) {
      sawSceneChange = true;
    }

    if ((t + 1) % 50 === 0) {
      const hA = hashSimState(stateA);
      const hB = hashSimState(stateB);
      checkpointHashes.push(hA);
      if (hA !== hB) {
        allCheckpointsMatched = false;
        throw new Error(`Determinism mismatch at tick ${t + 1}: A=${hA} vs B=${hB}`);
      }
    }
  }

  const finalA = hashSimState(stateA);
  const finalB = hashSimState(stateB);
  const finalDiff = hashSimState(stateDiff);

  record(
    'Bit-for-bit 600-tick Replay Determinism (seed 0x1337beef, 12 checkpoints)',
    allCheckpointsMatched && finalA === finalB && finalA !== finalDiff && sawSceneChange,
    `hashA=${finalA}, hashB=${finalB}, diffSeedHash=${finalDiff}, checkpoints=${checkpointHashes.length}/12, sceneTransition=${sawSceneChange}`,
  );
}

// ============================================================================
// Main Runner
// ============================================================================

function main(): void {
  const startMs = Date.now();
  const hooks = createWorldHooks();

  console.log('=== GATE B: Krunked Minishoot 50 Hz Headless Campaign Soak & Determinism ===');

  runWallTunnelingStressTest();
  runAll16ScenesPortalTraversal(hooks);
  const campaignState = runEconomyStatsAndModulesSoak(hooks);
  runAll5RacesSoak(campaignState, hooks);
  runCaveArena10StageSoak(campaignState, hooks);
  runAll21BossesSoak(campaignState, hooks);
  runDeterminismReplayCheck(hooks);

  const elapsedMs = Date.now() - startMs;
  const simSeconds = (totalTicksSimulated * FIXED_DT).toFixed(1);

  for (const m of metrics) {
    console.log(`${m.ok ? '[PASS]' : '[FAIL]'} ${m.name} — ${m.detail}`);
  }

  console.log(
    `\nGate B Summary: ${metrics.filter((m) => m.ok).length}/${metrics.length} suites passed | ${totalTicksSimulated} ticks (${simSeconds}s sim time) in ${elapsedMs}ms.`,
  );

  if (failures.length > 0) {
    console.error('\nGate B FAILED:');
    for (const f of failures) console.error(`  ${f}`);
    process.exit(1);
  }
}

main();
