/**
 * Deterministic 50 Hz Simulation Step Orchestrator, World Hooks & Snapshot Factory
 *
 * Pure, DOM-free entry point:
 * - `SimWorldHooks`: decoupled interface allowing Wave 1 `@worldcraft-w1` data/AI/world
 *   modules to plug into `stepSim` without circular or unmerged imports.
 * - `createInitialSimState(slot, scene?, rngSeed?)`: clean deep-copied `SimState` factory.
 * - `createRenderSnapshot(state)`: immutable pose snapshot for 30/60/120/uncapped interpolation.
 * - `stepSim(state, input, options?, hooks?)`: fixed 50 Hz (`FIXED_DT = 0.02`) tick pipeline.
 */

import {
  ACHIEVEMENT_IDS,
  ARENA_STAGE_COUNT,
  CAMERA_JUICE_CONSTANTS,
  DIFFICULTY_MODIFIERS,
  ENERGY_CONSTANTS,
  FIXED_DT,
  HP_CONSTANTS,
  MODULE_IDS,
  POWER_IDS,
  SKILL_IDS,
  computeEnemyRuntimeHp,
  createDefaultGameOptions,
  createEmptyRecord,
  type ArenaStageDef,
  type BiomePostFxProfile,
  type BossDef,
  type DestructibleEntity,
  type EnemyArchetypeDef,
  type EnemyEntity,
  type EnemyFamilyId,
  type GameOptions,
  type InputFrame,
  type ModuleId,
  type NpcEntity,
  type NpcId,
  type PickupDropEntity,
  type PostFxBiomeId,
  type PowerId,
  type RaceCourseDef,
  type RenderEntityPose,
  type RenderSnapshot,
  type SaveSlotData,
  type SceneId,
  type ShopItemDef,
  type SimEvent,
  type SimState,
  type SkillId,
  type Vec2,
  type WorldSceneDef,
} from '../contracts';
import { applyCameraEvents, createInitialCameraState, stepCamera } from './camera';
import { pointInRect } from './collision';
import { finalizeEnemyKill, stepCombat } from './combat';
import { grantModule, stepTeleportModule } from './modules';
import { clearPendingAllySpawns, stepPowers } from './powers';
import { stepPlayerPhysics } from './physics';
import { DEFAULT_RNG_SEED, normalizeSeed } from './prng';
import { grantXp, unlockPower } from './stats';
import { stepBullets, stepPlayerWeapons } from './weapons';

/**
 * Decoupled world/data/AI hook interface consumed by `stepSim`.
 * Every optional hook provides a sensible standalone fallback when omitted.
 */
export interface SimWorldHooks {
  getScene(sceneId: SceneId): WorldSceneDef | undefined;
  getBiomeProfile?(biomeId: PostFxBiomeId): BiomePostFxProfile | undefined;
  getEnemyDef?(family: EnemyFamilyId): EnemyArchetypeDef | undefined;
  getBossDef?(bossId: string): BossDef | undefined;
  getShopItemsForNpc?(npcId: NpcId): readonly ShopItemDef[];
  getRaceDef?(raceId: string): RaceCourseDef | undefined;
  getArenaStage?(stageIndex: number): ArenaStageDef | undefined;
  stepEnemies?(
    state: SimState,
    dt: number,
    hooks: SimWorldHooks,
    emit: (ev: SimEvent) => void,
  ): void;
  stepBoss?(
    state: SimState,
    dt: number,
    hooks: SimWorldHooks,
    emit: (ev: SimEvent) => void,
  ): void;
  stepWorldInteractions?(
    state: SimState,
    input: InputFrame,
    dt: number,
    hooks: SimWorldHooks,
    emit: (ev: SimEvent) => void,
  ): void;
  loadSceneIntoState?(
    state: SimState,
    sceneId: SceneId,
    spawnPos?: Vec2,
  ): void;
}

const DEFAULT_OPTIONS = createDefaultGameOptions();

function populateSceneEntitiesDefault(
  state: SimState,
  scene: WorldSceneDef,
  getEnemyDef?: (family: EnemyFamilyId) => EnemyArchetypeDef | undefined,
): void {
  state.sceneId = scene.id;
  state.biome = scene.defaultBiome;
  state.regionId = scene.defaultRegion;
  state.bullets = [];
  state.activeBombs = [];
  state.activeBoss = null;

  // Populate NPCs
  const npcs: NpcEntity[] = [];
  for (let i = 0; i < scene.npcs.length; i++) {
    const def = scene.npcs[i];
    const freed = Boolean(state.freedNpcs[def.id]);
    npcs.push({
      id: def.id,
      displayName: def.displayName,
      pos: { x: def.pos.x, y: def.pos.y },
      crystalized: def.startsCrystalized && !freed,
      role: def.role,
      greetTimer: 0,
      wobblePhase: i * 0.7,
    });
  }
  state.npcs = npcs;

  // Populate destructibles from scene obstacles marked destructible
  const destructibles: DestructibleEntity[] = [];
  for (let i = 0; i < scene.obstacles.length; i++) {
    const obs = scene.obstacles[i];
    if (!obs.destructible) continue;
    const cx = obs.bounds.x + obs.bounds.w * 0.5;
    const cy = obs.bounds.y + obs.bounds.h * 0.5;
    const radius = Math.max(0.45, Math.min(obs.bounds.w, obs.bounds.h) * 0.5);
    const maxHp = obs.hp ?? 3;
    const kind: DestructibleEntity['kind'] =
      obs.tileKind === 'CrystalWall' ? 'crystal_wall' : 'crystal';
    destructibles.push({
      id: obs.id,
      kind,
      pos: { x: cx, y: cy },
      radius,
      hp: maxHp,
      maxHp,
      destroyed: false,
      hitFlashTimer: 0,
    });
  }
  state.destructibles = destructibles;

  // Populate uncollected persistent world pickups
  const pickups: PickupDropEntity[] = [];
  for (let i = 0; i < scene.pickups.length; i++) {
    const pk = scene.pickups[i];
    if (state.collectedWorldPickups[pk.id]) continue;
    pickups.push({
      id: pk.id,
      kind: pk.kind,
      itemId: pk.itemId,
      amount: pk.amount ?? 1,
      pos: { x: pk.pos.x, y: pk.pos.y },
      vel: { x: 0, y: 0 },
      magnetized: false,
      age: 0,
      persistentWorldId: pk.id,
    });
  }
  state.pickups = pickups;

  // Populate scene enemies
  const diffMult = DIFFICULTY_MODIFIERS[state.difficulty].enemyHpMultiplier;
  const enemies: EnemyEntity[] = [];
  for (let i = 0; i < scene.enemies.length; i++) {
    const sp = scene.enemies[i];
    const def = getEnemyDef?.(sp.family);
    const baseHp = def?.baseHp ?? 6;
    const maxHp = computeEnemyRuntimeHp(baseHp, sp.level, sp.size, diffMult);
    const sizeIdx = sp.size === 'Small' ? 0 : sp.size === 'Medium' ? 1 : 2;
    const radius = def?.radiusBySize[sizeIdx] ?? (sp.size === 'Big' ? 0.95 : sp.size === 'Medium' ? 0.65 : 0.45);
    enemies.push({
      id: sp.id,
      family: sp.family,
      tier: sp.tier,
      size: sp.size,
      level: sp.level,
      pos: { x: sp.pos.x, y: sp.pos.y },
      prevPos: { x: sp.pos.x, y: sp.pos.y },
      vel: { x: 0, y: 0 },
      angle: 0,
      radius,
      hp: maxHp,
      maxHp,
      stunTimer: 0,
      hitFlashTimer: 0,
      fireCooldown: def?.fireInterval ?? 1.5,
      aiTimer: 0,
      aiPhase: 0,
      hidden: false,
      shieldAngle: def?.hasShield ? 0 : undefined,
      invincibleBlocker: Boolean(def?.invincibleBlocker || sp.family === 'Dungeon5BulletBlocker'),
      spawnPos: { x: sp.pos.x, y: sp.pos.y },
      arenaGroup: sp.arenaGroup,
    });
  }
  state.enemies = enemies;
}

/**
 * Default scene transition loader used when `hooks.loadSceneIntoState` is omitted.
 */
export function loadSceneDefault(
  state: SimState,
  scene: WorldSceneDef,
  spawnPos?: Vec2,
  getEnemyDef?: (family: EnemyFamilyId) => EnemyArchetypeDef | undefined,
): void {
  clearPendingAllySpawns(state);
  populateSceneEntitiesDefault(state, scene, getEnemyDef);
  const pos = spawnPos ?? scene.defaultSpawn;
  state.player.pos = { x: pos.x, y: pos.y };
  state.player.prevPos = { x: pos.x, y: pos.y };
  state.player.lastSafePos = { x: pos.x, y: pos.y };
  state.player.vel = { x: 0, y: 0 };
  state.camera.pos = { x: pos.x, y: pos.y };
  state.camera.prevPos = { x: pos.x, y: pos.y };
}

/**
 * Create a clean, fully initialized deterministic `SimState` from a `SaveSlotData`
 * and optional starting `WorldSceneDef`.
 */
export function createInitialSimState(
  slot: SaveSlotData,
  scene?: WorldSceneDef,
  rngSeed: number = DEFAULT_RNG_SEED,
): SimState {
  let spawnPos: Vec2 = { x: 0, y: 0 };
  if (scene) {
    const cp = scene.checkpoints.find((c) => c.id === slot.world.currentCheckpoint);
    spawnPos = cp ? { x: cp.pos.x, y: cp.pos.y } : { x: scene.defaultSpawn.x, y: scene.defaultSpawn.y };
  }

  const powerCharge = createEmptyRecord(POWER_IDS, 0);
  for (const powerId of POWER_IDS) {
    if (slot.player.powersUnlocked[powerId]) {
      powerCharge[powerId] = 1.0;
    }
  }

  const arenaStageCleared = Array.from(
    { length: ARENA_STAGE_COUNT },
    (_, i) => Boolean(slot.world.arenaStageCleared[i]),
  );
  const arenaStageHitless = Array.from(
    { length: ARENA_STAGE_COUNT },
    (_, i) => Boolean(slot.world.arenaStageHitless[i]),
  );

  const state: SimState = {
    tick: 0,
    simTime: 0,
    rngState: normalizeSeed(rngSeed),
    mode: 'Playing',
    slotIndex: slot.slotIndex,
    difficulty: slot.difficulty,
    difficultyLowestChosen: slot.difficultyLowestChosen,
    hitstopTimer: 0,
    slowMoTimeScale: 1.0,

    sceneId: scene?.id ?? slot.world.currentScene,
    biome: scene?.defaultBiome ?? 'Cave',
    regionId: scene?.defaultRegion ?? 'None',
    activeCheckpointId: slot.world.currentCheckpoint,

    player: {
      pos: { x: spawnPos.x, y: spawnPos.y },
      prevPos: { x: spawnPos.x, y: spawnPos.y },
      vel: { x: 0, y: 0 },
      angle: 0,
      prevAngle: 0,
      aimAngle: 0,
      leanFrame: 0,
      dashRollFrame: 0,
      activeProfile: 'baseMove',

      hpQuarters: slot.player.hpMaxQuarters,
      hpMaxQuarters: slot.player.hpMaxQuarters,
      energy: slot.player.energyMax,
      energyMax: slot.player.energyMax,
      energyReloadDelayTimer: 0,
      ranOutSupershoting: false,

      fireCooldown: 0,
      dashTimer: 0,
      dashCooldownTimer: 0,
      boostHoldTimer: 0,
      isBoosting: false,
      isHoveringWater: false,
      isSlowMoving: false,
      invulnTimer: 0,
      hitFlashTimer: 0,
      springboardTimer: 0,
      springboardLandTimer: 0,
      springboardBoosted: false,
      lastSafePos: { x: spawnPos.x, y: spawnPos.y },

      xpTotal: slot.player.xpTotal,
      level: slot.player.level,
      statsPoints: slot.player.statsPoints,
      bulletNumberLevel: slot.player.bulletNumberLevel,
      statsLevels: { ...slot.player.statsLevels },
      skills: { ...slot.player.skills },
      powersUnlocked: { ...slot.player.powersUnlocked },
      modulesOwned: { ...slot.player.modulesOwned },
      modulesEquipped: { ...slot.player.modulesEquipped },
      powerCharge,
      powerReloadCooldown: 0,
      teleportHoldTimer: 0,
      slowMoTimer: 0,
      superCrystals: slot.player.superCrystals,
      scarabs: slot.player.scarabs,
      loreTablets: slot.player.loreTablets,
      dungeonKeys: { ...slot.player.dungeonKeys },
      bossKeys: { ...slot.player.bossKeys },
      crystalBossKeys: slot.player.crystalBossKeys,
    },

    bullets: [],
    enemies: [],
    activeBoss: null,
    allies: [],
    pickups: [],
    npcs: [],
    destructibles: [],
    activeBombs: [],
    events: [],
    camera: createInitialCameraState(spawnPos),
    race: {
      active: false,
      raceId: null,
      timeRemaining: 0,
      durationSeconds: 0,
      nextCheckpointIndex: 0,
      totalCheckpoints: 0,
      completedRaces: { ...slot.world.completedRaces },
    },
    arena: {
      active: false,
      stageIndex: 0,
      waveIndex: 0,
      tookDamageThisStage: false,
      stageCleared: arenaStageCleared,
      stageHitless: arenaStageHitless,
    },
    dialog: null,
    activeMerchantNpc: null,

    collectedWorldPickups: { ...slot.world.collectedWorldPickups },
    purchasedShopItems: { ...slot.world.purchasedShopItems },
    defeatedBosses: { ...slot.world.defeatedBosses },
    freedNpcs: { ...slot.world.freedNpcs },
    unlockedRegions: { ...slot.world.unlockedRegions },
    discoveredCheckpoints: { ...slot.world.discoveredCheckpoints },
    openedDoors: { ...slot.world.openedDoors },
    achievements: createEmptyRecord(ACHIEVEMENT_IDS, false),
    gameStats: { ...slot.gameStats },

    nextEntityUid: 1,
    activeMusicClip: scene?.id === 'Overworld' ? 'Overworld' : 'Cave',
  };

  if (scene) {
    populateSceneEntitiesDefault(state, scene);
  }

  return state;
}

/**
 * Snapshot current interpolated entity poses for decoupled 30/60/120/uncapped rendering.
 */
export function createRenderSnapshot(state: SimState): RenderSnapshot {
  const bullets = new Map<number, RenderEntityPose>();
  for (let i = 0; i < state.bullets.length; i++) {
    const b = state.bullets[i];
    bullets.set(b.id, { id: b.id, x: b.pos.x, y: b.pos.y, angle: b.angle });
  }

  const enemies = new Map<string, RenderEntityPose>();
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    enemies.set(e.id, { id: e.id, x: e.pos.x, y: e.pos.y, angle: e.angle });
  }

  const allies = new Map<number, RenderEntityPose>();
  for (let i = 0; i < state.allies.length; i++) {
    const a = state.allies[i];
    allies.set(a.id, { id: a.id, x: a.pos.x, y: a.pos.y, angle: a.angle });
  }

  const boss: RenderEntityPose | null = state.activeBoss
    ? {
        id: state.activeBoss.bossId,
        x: state.activeBoss.pos.x,
        y: state.activeBoss.pos.y,
        angle: state.activeBoss.angle,
      }
    : null;

  return {
    tick: state.tick,
    playerX: state.player.pos.x,
    playerY: state.player.pos.y,
    playerAngle: state.player.angle,
    cameraX: state.camera.pos.x,
    cameraY: state.camera.pos.y,
    cameraOrtho: state.camera.orthoSize,
    bullets,
    enemies,
    allies,
    boss,
  };
}

/** Pure helper mirroring live `SimState` progression back into a `SaveSlotData` clone. */
export function syncStateToSaveSlot(
  state: SimState,
  slot: SaveSlotData,
  updatedAtIso: string | null = slot.updatedAtIso,
): SaveSlotData {
  const p = state.player;
  return {
    ...slot,
    empty: false,
    updatedAtIso,
    difficulty: state.difficulty,
    difficultyLowestChosen: state.difficultyLowestChosen,
    player: {
      hpMaxQuarters: p.hpMaxQuarters,
      energyMax: p.energyMax,
      xpTotal: p.xpTotal,
      level: p.level,
      statsPoints: p.statsPoints,
      bulletNumberLevel: p.bulletNumberLevel,
      statsLevels: { ...p.statsLevels },
      skills: { ...p.skills },
      powersUnlocked: { ...p.powersUnlocked },
      modulesOwned: { ...p.modulesOwned },
      modulesEquipped: { ...p.modulesEquipped },
      superCrystals: p.superCrystals,
      scarabs: p.scarabs,
      loreTablets: p.loreTablets,
      dungeonKeys: { ...p.dungeonKeys },
      bossKeys: { ...p.bossKeys },
      crystalBossKeys: p.crystalBossKeys,
    },
    world: {
      ...slot.world,
      currentScene: state.sceneId,
      currentCheckpoint: state.activeCheckpointId,
      collectedWorldPickups: { ...state.collectedWorldPickups },
      purchasedShopItems: { ...state.purchasedShopItems },
      defeatedBosses: { ...state.defeatedBosses },
      freedNpcs: { ...state.freedNpcs },
      unlockedRegions: { ...state.unlockedRegions },
      discoveredCheckpoints: { ...state.discoveredCheckpoints },
      openedDoors: { ...state.openedDoors },
      completedRaces: { ...state.race.completedRaces },
      arenaStageCleared: [...state.arena.stageCleared],
      arenaStageHitless: [...state.arena.stageHitless],
    },
    gameStats: { ...state.gameStats },
  };
}

/** Default fallback enemy tick when `hooks.stepEnemies` is omitted. */
function stepEnemiesDefault(state: SimState, dt: number): void {
  const slowScale = state.slowMoTimeScale;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.stunTimer > 0) {
      e.stunTimer = Math.max(0, e.stunTimer - dt);
      continue;
    }
    const effDt = dt * slowScale;
    e.aiTimer += effDt;
    if (e.fireCooldown > 0) {
      e.fireCooldown = Math.max(0, e.fireCooldown - effDt);
    }
    e.pos.x += e.vel.x * effDt;
    e.pos.y += e.vel.y * effDt;
  }
}

/** Default fallback boss tick when `hooks.stepBoss` is omitted. */
function stepBossDefault(state: SimState, dt: number, emit: (ev: SimEvent) => void): void {
  const boss = state.activeBoss;
  if (!boss || boss.defeated) return;

  if (boss.phaseRecoveryTimer > 0) {
    boss.phaseRecoveryTimer = Math.max(0, boss.phaseRecoveryTimer - dt);
    if (boss.phaseRecoveryTimer <= 0) {
      boss.invincibleBetweenPhases = false;
    }
  }
  if (boss.stunTimer > 0) {
    boss.stunTimer = Math.max(0, boss.stunTimer - dt);
  } else {
    const effDt = dt * state.slowMoTimeScale;
    boss.patternTimer += effDt;
    if (boss.fireCooldown > 0) {
      boss.fireCooldown = Math.max(0, boss.fireCooldown - effDt);
    }
    boss.pos.x += boss.vel.x * effDt;
    boss.pos.y += boss.vel.y * effDt;
  }

  if (boss.hp <= 0) {
    boss.hp = 0;
    boss.defeated = true;
    state.defeatedBosses[boss.bossId] = true;
    emit({ type: 'boss_defeated', bossId: boss.bossId, pos: { ...boss.pos } });
    emit({ type: 'sfx', sfx: 'ExplosionBoss', pos: { ...boss.pos } });
  }
}

/** Default fallback world interaction tick when `hooks.stepWorldInteractions` is omitted. */
function stepWorldInteractionsDefault(
  state: SimState,
  scene: WorldSceneDef | undefined,
  hooks: SimWorldHooks | undefined,
  emit: (ev: SimEvent) => void,
): void {
  if (!scene) return;
  const p = state.player;

  // Update active biome zone & region
  for (let i = 0; i < scene.biomeZones.length; i++) {
    const z = scene.biomeZones[i];
    if (pointInRect(p.pos.x, p.pos.y, z.bounds)) {
      state.biome = z.biome;
      if (z.regionId !== 'None') {
        state.regionId = z.regionId;
      }
      break;
    }
  }

  // Discover checkpoints on proximity
  for (let i = 0; i < scene.checkpoints.length; i++) {
    const cp = scene.checkpoints[i];
    const dx = p.pos.x - cp.pos.x;
    const dy = p.pos.y - cp.pos.y;
    if (dx * dx + dy * dy <= 2.25) {
      if (!state.discoveredCheckpoints[cp.id]) {
        state.discoveredCheckpoints[cp.id] = true;
        emit({ type: 'sfx', sfx: 'CheckpointActivation', pos: { ...cp.pos } });
      }
      state.activeCheckpointId = cp.id;
    }
  }

  // Collect persistent world pickups on contact
  if (state.pickups.length > 0) {
    const remaining: PickupDropEntity[] = [];
    for (let i = 0; i < state.pickups.length; i++) {
      const pk = state.pickups[i];
      if (!pk.persistentWorldId) {
        remaining.push(pk);
        continue;
      }
      const dx = p.pos.x - pk.pos.x;
      const dy = p.pos.y - pk.pos.y;
      if (dx * dx + dy * dy > 0.9 * 0.9) {
        remaining.push(pk);
        continue;
      }

      state.collectedWorldPickups[pk.persistentWorldId] = true;
      switch (pk.kind) {
        case 'BulletNumber':
          p.bulletNumberLevel = Math.min(5, p.bulletNumberLevel + Math.max(1, pk.amount));
          emit({ type: 'sfx', sfx: 'PickupMajor', pos: { ...pk.pos } });
          break;
        case 'HpShard':
          p.hpMaxQuarters = Math.min(HP_CONSTANTS.maxQuarters, p.hpMaxQuarters + pk.amount);
          p.hpQuarters = p.hpMaxQuarters;
          emit({ type: 'sfx', sfx: 'PickupCollect', pos: { ...pk.pos } });
          break;
        case 'EnergyCore':
          p.energyMax = Math.min(
            ENERGY_CONSTANTS.maxPool,
            p.energyMax + ENERGY_CONSTANTS.stepPerPickup * pk.amount,
          );
          p.energy = p.energyMax;
          emit({ type: 'sfx', sfx: 'PickupCollect', pos: { ...pk.pos } });
          break;
        case 'Skill':
          if (pk.itemId && (SKILL_IDS as readonly string[]).includes(pk.itemId)) {
            p.skills[pk.itemId as SkillId] = true;
            emit({ type: 'sfx', sfx: 'PickupMajor', pos: { ...pk.pos } });
          }
          break;
        case 'Power':
          if (pk.itemId && (POWER_IDS as readonly string[]).includes(pk.itemId)) {
            unlockPower(state, pk.itemId as PowerId, emit);
          }
          break;
        case 'Module':
          if (pk.itemId && (MODULE_IDS as readonly string[]).includes(pk.itemId)) {
            grantModule(state, pk.itemId as ModuleId, true, emit);
            emit({ type: 'sfx', sfx: 'PickupMajor', pos: { ...pk.pos } });
          }
          break;
        case 'SuperCrystal':
          p.superCrystals += pk.amount;
          emit({ type: 'sfx', sfx: 'DropSuperCrystalCollect', pos: { ...pk.pos } });
          break;
        case 'Scarab':
          p.scarabs += pk.amount;
          state.gameStats.scarabsCaught += pk.amount;
          emit({ type: 'sfx', sfx: 'ScarabCaught', pos: { ...pk.pos } });
          break;
        case 'LoreTablet':
          p.loreTablets += pk.amount;
          emit({ type: 'sfx', sfx: 'PickupCollect', pos: { ...pk.pos } });
          break;
        case 'XpCrystal':
          grantXp(state, pk.amount, emit);
          emit({ type: 'sfx', sfx: 'DropXpCollect', pos: { ...pk.pos } });
          break;
        default:
          emit({ type: 'sfx', sfx: 'PickupCollect', pos: { ...pk.pos } });
          break;
      }

      emit({
        type: 'pickup_collected',
        kind: pk.kind,
        id: pk.id,
        amount: pk.amount,
        pos: { ...pk.pos },
      });
    }
    state.pickups = remaining;
  }

  // Portal traversal
  for (let i = 0; i < scene.portals.length; i++) {
    const portal = scene.portals[i];
    if (portal.requiredSkill && !p.skills[portal.requiredSkill]) continue;
    const dx = p.pos.x - portal.pos.x;
    const dy = p.pos.y - portal.pos.y;
    if (dx * dx + dy * dy <= portal.radius * portal.radius) {
      const fromScene = state.sceneId;
      if (hooks?.loadSceneIntoState) {
        hooks.loadSceneIntoState(state, portal.toScene, portal.targetPos);
      } else {
        const nextScene = hooks?.getScene(portal.toScene);
        if (nextScene) {
          loadSceneDefault(state, nextScene, portal.targetPos, hooks?.getEnemyDef);
        } else {
          state.sceneId = portal.toScene;
          p.pos = { x: portal.targetPos.x, y: portal.targetPos.y };
          p.prevPos = { x: portal.targetPos.x, y: portal.targetPos.y };
        }
      }
      emit({
        type: 'scene_transition',
        fromScene,
        toScene: portal.toScene,
        portalId: portal.id,
      });
      break;
    }
  }
}

function capturePrevPoses(state: SimState): void {
  const p = state.player;
  p.prevPos.x = p.pos.x;
  p.prevPos.y = p.pos.y;
  p.prevAngle = p.angle;

  for (let i = 0; i < state.bullets.length; i++) {
    const b = state.bullets[i];
    b.prevPos.x = b.pos.x;
    b.prevPos.y = b.pos.y;
  }
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    e.prevPos.x = e.pos.x;
    e.prevPos.y = e.pos.y;
  }
  if (state.activeBoss) {
    state.activeBoss.prevPos.x = state.activeBoss.pos.x;
    state.activeBoss.prevPos.y = state.activeBoss.pos.y;
  }
  for (let i = 0; i < state.allies.length; i++) {
    const a = state.allies[i];
    a.prevPos.x = a.pos.x;
    a.prevPos.y = a.pos.y;
  }
}

function stepVisualFlashTimers(state: SimState, dt: number): void {
  if (state.player.hitFlashTimer > 0) {
    state.player.hitFlashTimer = Math.max(0, state.player.hitFlashTimer - dt);
  }
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.hitFlashTimer > 0) {
      e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
    }
  }
  if (state.activeBoss && state.activeBoss.hitFlashTimer > 0) {
    state.activeBoss.hitFlashTimer = Math.max(0, state.activeBoss.hitFlashTimer - dt);
  }
  for (let i = 0; i < state.destructibles.length; i++) {
    const d = state.destructibles[i];
    if (d.hitFlashTimer > 0) {
      d.hitFlashTimer = Math.max(0, d.hitFlashTimer - dt);
    }
  }
}

/**
 * Execute one deterministic 50 Hz (`FIXED_DT = 0.02`) simulation tick.
 * Returns the array of `SimEvent` emitted during this tick (also stored on `state.events`).
 */
export function stepSim(
  state: SimState,
  input: InputFrame,
  options: GameOptions = DEFAULT_OPTIONS,
  hooks?: SimWorldHooks,
): SimEvent[] {
  const events: SimEvent[] = [];
  state.events = events;
  const emit = (ev: SimEvent): void => {
    events.push(ev);
  };

  if (state.mode !== 'Playing') {
    return events;
  }

  const dt = FIXED_DT;
  state.tick += 1;
  state.simTime += dt;
  state.gameStats.playtimeSeconds += dt;

  const scene = hooks?.getScene(state.sceneId);

  // 1. Capture pre-step poses for render interpolation & swept collision.
  capturePrevPoses(state);

  // 2. Hitstop dilation (0.5s @ 0.05 scale) while camera & hit-flash timers advance at real dt.
  const inHitstop = state.hitstopTimer > 0;
  if (inHitstop) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
  }
  const stepDt = inHitstop ? dt * CAMERA_JUICE_CONSTANTS.hitstopScale : dt;

  // 3. Flash timers (unscaled) & invulnerability timer (scaled with sim time).
  stepVisualFlashTimers(state, dt);
  if (state.player.invulnTimer > 0) {
    state.player.invulnTimer = Math.max(0, state.player.invulnTimer - stepDt);
  }

  // 4. Powers (Bomb, Slow, Ally + Idols + Overcharge + FreePower).
  const onBombKill = (enemy: EnemyEntity): void => {
    finalizeEnemyKill(state, enemy, hooks, emit);
  };
  stepPowers(state, input, stepDt, emit, onBombKill);

  // 5. Teleport module (3.0s Overworld safe channel).
  stepTeleportModule(state, input, stepDt, scene, emit);

  // 6. Weapons, aim assist / auto-fire, energy recharge & firing precedence.
  const weaponResult = stepPlayerWeapons(state, input, options, stepDt, emit);

  // 7. Player 50 Hz physics, movement profiles, dash, boost, hover, springboards & collision.
  stepPlayerPhysics(
    state,
    input,
    options,
    stepDt,
    scene,
    emit,
    weaponResult.isActivelyFiring,
  );

  // 8. Projectile homing, movement & swept wall collision.
  stepBullets(state, stepDt, scene);

  // 9. Enemies & Boss AI hooks (with clean fallbacks when omitted).
  if (hooks?.stepEnemies) {
    hooks.stepEnemies(state, stepDt, hooks, emit);
  } else {
    stepEnemiesDefault(state, stepDt);
  }

  if (hooks?.stepBoss) {
    hooks.stepBoss(state, stepDt, hooks, emit);
  } else {
    stepBossDefault(state, stepDt, emit);
  }

  // 10. Combat resolution (PlayerHitbox, HearthCrystal, SpiritDash, Retaliation, Crit, BlueBullet, drops).
  stepCombat(state, options, stepDt, hooks, emit);

  // 11. World interactions hook (portals, checkpoints, NPCs, world pickups, races, arena).
  if (hooks?.stepWorldInteractions) {
    hooks.stepWorldInteractions(state, input, stepDt, hooks, emit);
  } else {
    stepWorldInteractionsDefault(state, scene, hooks, emit);
  }

  // 12. Apply camera events & step CameraManager at unscaled dt.
  applyCameraEvents(state.camera, events);
  stepCamera(state, input, options, dt, scene);

  return events;
}
