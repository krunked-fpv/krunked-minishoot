import {
  type DestructibleEntity,
  type InputFrame,
  type NpcPlacementDef,
  type PickupKind,
  type PortalDef,
  type Rect,
  type SceneId,
  type SceneObstacleDef,
  type SimEvent,
  type SimState,
  type Vec2,
  type WorldSceneDef,
} from '../contracts';
import { getArenaStage } from '../data/arena';
import { getBiomeProfile } from '../data/biomes';
import { getBossDef } from '../data/bosses';
import { getEnemyDef } from '../data/enemies';
import { UI_STRINGS } from '../data/localization';
import { getRaceDef } from '../data/races';
import { getSceneDef } from '../data/scenes';
import { getShopItemsForNpc } from '../data/shops';
import { stepArena } from './arena';
import { stepBoss } from './bosses';
import { stepEncounters } from './encounters';
import { createEnemyEntity, stepEnemies } from './enemies';
import { clearPendingAllySpawns } from './powers';
import {
  TOTAL_LORE_TABLETS,
  checkAchievements,
  grantPickupReward,
  unlockAchievement,
} from './progression';
import { stepRace } from './races';

const GREAT_TREE_POS: Vec2 = { x: -140, y: 44 };
const TOWER_FLOOR5_LANDING_POS: Vec2 = { x: 0, y: 14 };
const BARD_LISTEN_DURATION_SEC = 2.5;

// Per-state deterministic timer for passive listening near the Town Bard
const bardListenTimers = new WeakMap<SimState, number>();

function resolveEmit(
  emitOrHooks?: ((ev: SimEvent) => void) | unknown,
  maybeEmit?: (ev: SimEvent) => void,
): (ev: SimEvent) => void {
  if (typeof emitOrHooks === 'function') {
    return emitOrHooks as (ev: SimEvent) => void;
  }
  if (typeof maybeEmit === 'function') {
    return maybeEmit;
  }
  return () => {};
}

function pointInRect(pos: Vec2, rect: Rect): boolean {
  return (
    pos.x >= rect.x &&
    pos.x <= rect.x + rect.w &&
    pos.y >= rect.y &&
    pos.y <= rect.y + rect.h
  );
}

function resolveBiomeAt(scene: WorldSceneDef, pos: Vec2): {
  biome: WorldSceneDef['defaultBiome'];
  regionId: WorldSceneDef['defaultRegion'];
} {
  // Check more specific (later-listed) zones first so Town/Cemetery/Shop override base biomes cleanly
  for (let i = scene.biomeZones.length - 1; i >= 0; i--) {
    const z = scene.biomeZones[i];
    if (pointInRect(pos, z.bounds)) {
      return { biome: z.biome, regionId: z.regionId };
    }
  }
  return { biome: scene.defaultBiome, regionId: scene.defaultRegion };
}

function resolveDestructibleSpec(obs: SceneObstacleDef): {
  kind: DestructibleEntity['kind'];
  dropKind: PickupKind;
} {
  const id = obs.id.toLowerCase();
  if (id.includes('coconut')) {
    return { kind: 'coconut', dropKind: 'XpCrystal' };
  }
  if (id.includes('jar')) {
    return { kind: 'jar', dropKind: 'XpCrystal' };
  }
  if (id.includes('bush')) {
    return { kind: 'bush', dropKind: 'XpCrystal' };
  }
  if (id.includes('rock')) {
    return { kind: 'rock', dropKind: 'SuperCrystal' };
  }
  if (obs.tileKind === 'BossDoor') {
    return { kind: 'crystal_wall', dropKind: 'SuperCrystal' };
  }
  if (id.includes('cluster') || id.includes('node') || id.includes('cache')) {
    return { kind: 'crystal', dropKind: 'SuperCrystal' };
  }
  return { kind: 'crystal_wall', dropKind: 'SuperCrystal' };
}

function canUsePortal(state: SimState, portal: PortalDef): boolean {
  if (portal.requiredSkill && !state.player.skills[portal.requiredSkill]) {
    return false;
  }
  if (portal.requiredKeyKind) {
    const needed = portal.requiredKeyCount ?? 1;
    if (portal.requiredKeyKind === 'Normal') {
      const held = state.player.dungeonKeys[portal.fromScene] ?? 0;
      if (held < needed) return false;
    } else if (portal.requiredKeyKind === 'Boss') {
      if (!state.player.bossKeys[portal.fromScene]) return false;
    } else if (portal.requiredKeyKind === 'CrystalBoss') {
      if (state.player.crystalBossKeys < needed) return false;
    }
  }
  return true;
}

function teleportWithinScene(
  state: SimState,
  scene: WorldSceneDef,
  targetPos: Vec2,
  emit: (ev: SimEvent) => void,
): void {
  state.player.pos.x = targetPos.x;
  state.player.pos.y = targetPos.y;
  state.player.prevPos.x = targetPos.x;
  state.player.prevPos.y = targetPos.y;
  state.player.lastSafePos.x = targetPos.x;
  state.player.lastSafePos.y = targetPos.y;
  state.player.vel.x = 0;
  state.player.vel.y = 0;
  state.player.dashTimer = 0;
  state.player.springboardTimer = 0;
  state.player.springboardLandTimer = 0;
  state.player.isBoosting = false;
  state.player.teleportHoldTimer = 0;
  state.camera.pos.x = targetPos.x;
  state.camera.pos.y = targetPos.y;
  state.camera.prevPos.x = targetPos.x;
  state.camera.prevPos.y = targetPos.y;
  state.bullets = [];

  const resolved = resolveBiomeAt(scene, targetPos);
  state.biome = resolved.biome;
  state.regionId = resolved.regionId;
  if (!state.activeBoss && !state.race.active && !state.arena.active) {
    const nextClip = getBiomeProfile(state.biome).musicClip;
    if (state.activeMusicClip !== nextClip) {
      state.activeMusicClip = nextClip;
      emit({ type: 'music_change', clip: nextClip, crossfadeSeconds: 0.65 });
    }
  }
}

/**
 * Populates SimState cleanly with a target WorldSceneDef:
 * places player, resets transient projectiles/bosses, instantiates uncollected pickups,
 * enemies, NPCs (respecting rescued states), destructibles (coconuts, jars, bushes, crystal walls),
 * and active biome music.
 */
export function loadSceneIntoState(
  state: SimState,
  sceneId: SceneId,
  spawnPos?: Vec2,
  emit: (ev: SimEvent) => void = () => {},
): WorldSceneDef {
  const scene = getSceneDef(sceneId);
  const targetPos = spawnPos
    ? { x: spawnPos.x, y: spawnPos.y }
    : { x: scene.defaultSpawn.x, y: scene.defaultSpawn.y };

  state.sceneId = scene.id;
  const resolved = resolveBiomeAt(scene, targetPos);
  state.biome = resolved.biome;
  state.regionId = resolved.regionId;

  // Place player cleanly with zero carry-over momentum or transient motion/portal timers
  state.player.pos.x = targetPos.x;
  state.player.pos.y = targetPos.y;
  state.player.prevPos.x = targetPos.x;
  state.player.prevPos.y = targetPos.y;
  state.player.lastSafePos.x = targetPos.x;
  state.player.lastSafePos.y = targetPos.y;
  state.player.vel.x = 0;
  state.player.vel.y = 0;
  state.player.dashTimer = 0;
  state.player.springboardTimer = 0;
  state.player.springboardLandTimer = 0;
  state.player.isBoosting = false;
  state.player.teleportHoldTimer = 0;

  // Snap camera cleanly to new scene entry
  state.camera.pos.x = targetPos.x;
  state.camera.pos.y = targetPos.y;
  state.camera.prevPos.x = targetPos.x;
  state.camera.prevPos.y = targetPos.y;

  // Reset transient combat entities
  state.bullets = [];
  state.activeBombs = [];
  state.allies = [];
  clearPendingAllySpawns(state);
  state.activeBoss = null;
  state.dialog = null;
  state.activeMerchantNpc = null;
  bardListenTimers.set(state, 0);

  // Cancel active race/arena if departing their scene
  if (state.race.active) {
    const course = state.race.raceId ? getRaceDef(state.race.raceId) : undefined;
    if (!course || course.sceneId !== scene.id) {
      state.race.active = false;
      state.race.raceId = null;
    }
  }
  if (state.arena.active && scene.id !== 'CaveArena') {
    state.arena.active = false;
  }

  // Instantiate enemies
  state.enemies = scene.enemies.map((sp) => createEnemyEntity(sp, state.difficulty));

  // Instantiate uncollected persistent pickups
  state.pickups = scene.pickups
    .filter((p) => !state.collectedWorldPickups[p.id])
    .map((p) => ({
      id: p.id,
      kind: p.kind,
      itemId: p.itemId,
      amount: p.amount ?? 1,
      pos: { x: p.pos.x, y: p.pos.y },
      vel: { x: 0, y: 0 },
      magnetized: false,
      age: 0,
      persistentWorldId: p.id,
    }));

  // Instantiate NPCs (freed NPCs relocate to rescuePos when in rescueSceneId)
  state.npcs = scene.npcs.map((n: NpcPlacementDef) => {
    const freed = Boolean(state.freedNpcs[n.id]);
    const useRescuePos = freed && n.rescueSceneId === scene.id && n.rescuePos;
    const pos = useRescuePos ? n.rescuePos! : n.pos;
    return {
      id: n.id,
      displayName: n.displayName,
      pos: { x: pos.x, y: pos.y },
      crystalized: n.startsCrystalized && !freed,
      role: n.role,
      greetTimer: 0,
      wobblePhase: 0,
    };
  });

  // Instantiate destructible crystal barriers, boss doors, coconuts, house jars & bushes not yet broken
  const destructibles: DestructibleEntity[] = [];
  for (const obs of scene.obstacles) {
    if (!obs.destructible || state.openedDoors[obs.id]) continue;
    const cx = obs.bounds.x + obs.bounds.w * 0.5;
    const cy = obs.bounds.y + obs.bounds.h * 0.5;
    const radius = Math.max(0.85, Math.min(obs.bounds.w, obs.bounds.h) * 0.65);
    const maxHp = obs.hp ?? 4;
    const spec = resolveDestructibleSpec(obs);
    destructibles.push({
      id: obs.id,
      kind: spec.kind,
      pos: { x: cx, y: cy },
      radius,
      hp: maxHp,
      maxHp,
      destroyed: false,
      hitFlashTimer: 0,
      dropKind: spec.dropKind,
    });
  }
  state.destructibles = destructibles;

  // Update biome music
  const nextClip = getBiomeProfile(state.biome).musicClip;
  if (state.activeMusicClip !== nextClip) {
    state.activeMusicClip = nextClip;
    emit({ type: 'music_change', clip: nextClip, crossfadeSeconds: 0.75 });
  }

  return scene;
}

/**
 * Pure 50Hz world interaction step:
 * - Biome zone & region tracking
 * - Destructible encounter barriers, coconuts, jars, Great Tree knot, race runner, arena runner
 * - Tower 5th-floor ledge plunge detection (FallFrom5thFloor)
 * - Pickup magnetism & collection (incl. double-secret EnergyCore, Skills, Powers, Modules, Maps, Lore, Scarabs)
 * - Checkpoint activation & vitality restoration
 * - NPC freeing, Academician 5-Lore turn-in, Healer refill, Bard melody, Turtle & PrimordialScarab triggers
 * - Portal traversal (cross-scene & seamless same-scene waygates/floors) with key/skill validation
 */
export function stepWorldInteractions(
  state: SimState,
  input: InputFrame,
  dt: number,
  emitOrHooks?: ((ev: SimEvent) => void) | unknown,
  maybeEmit?: (ev: SimEvent) => void,
): void {
  const emit = resolveEmit(emitOrHooks, maybeEmit);
  const scene = getSceneDef(state.sceneId);

  // 1. Step encounters, races, and arena stages (track newly opened destructibles/jars/Great Tree!)
  const prevOpenedCount = Object.keys(state.openedDoors).length;
  stepEncounters(state, dt, emit);
  stepRace(state, dt, emit);
  stepArena(state, dt, emit);

  if (Object.keys(state.openedDoors).length !== prevOpenedCount) {
    if (state.openedDoors.ow_great_tree_knot && !state.achievements.WakeUpTree) {
      unlockAchievement(state, 'WakeUpTree', emit);
      emit({ type: 'sfx', sfx: 'Secret', pos: { ...GREAT_TREE_POS } });
      emit({ type: 'toast', text: UI_STRINGS.greatTreeAwakened, tone: 'reward' });
    }
    checkAchievements(state, emit);
  }

  // 1b. Overworld Ancient Great Tree interactive wake-up check
  if (state.sceneId === 'Overworld' && !state.achievements.WakeUpTree) {
    const treeDist = Math.hypot(
      state.player.pos.x - GREAT_TREE_POS.x,
      state.player.pos.y - GREAT_TREE_POS.y,
    );
    if (treeDist <= 5.5 && input.interactPressed) {
      state.openedDoors.ow_great_tree_knot = true;
      for (const dest of state.destructibles) {
        if (dest.id === 'ow_great_tree_knot') dest.destroyed = true;
      }
      unlockAchievement(state, 'WakeUpTree', emit);
      emit({ type: 'sfx', sfx: 'Secret', pos: { ...GREAT_TREE_POS } });
      emit({ type: 'toast', text: UI_STRINGS.greatTreeAwakened, tone: 'reward' });
    }
  }

  // 1c. Tower 5th-Floor Ledge Hole fall detection -> FallFrom5thFloor + drop to Floor 1 Courtyard!
  if (
    state.sceneId === 'Tower' &&
    state.player.pos.y >= 152 &&
    state.player.pos.y <= 194
  ) {
    const fellIntoHoleThisTick = state.events.some(
      (ev) => ev.type === 'sfx' && ev.sfx === 'WaterSplash',
    );
    const nearFifthFloorLedge =
      Math.abs(state.player.pos.x) <= 9.5 &&
      state.player.pos.y >= 154 &&
      state.player.pos.y <= 167;
    if (fellIntoHoleThisTick && nearFifthFloorLedge) {
      unlockAchievement(state, 'FallFrom5thFloor', emit);
      emit({ type: 'sfx', sfx: 'Secret', pos: { ...state.player.pos } });
      emit({ type: 'toast', text: UI_STRINGS.towerFifthFloorFall, tone: 'reward' });
      teleportWithinScene(state, scene, TOWER_FLOOR5_LANDING_POS, emit);
      return;
    }
  }

  // 2. Biome zone & MapRegion tracking
  const zoneInfo = resolveBiomeAt(scene, state.player.pos);
  if (zoneInfo.biome !== state.biome) {
    state.biome = zoneInfo.biome;
    if (!state.activeBoss && !state.race.active && !state.arena.active) {
      const clip = getBiomeProfile(state.biome).musicClip;
      if (state.activeMusicClip !== clip) {
        state.activeMusicClip = clip;
        emit({ type: 'music_change', clip, crossfadeSeconds: 0.9 });
      }
    }
  }
  if (zoneInfo.regionId !== state.regionId) {
    state.regionId = zoneInfo.regionId;
  }

  // 3. Pickup magnetism & collection
  const magnetRadius = state.player.modulesEquipped.CollectableScan ? 6.0 : 4.2;
  const collectRadius = 1.3;

  for (let i = state.pickups.length - 1; i >= 0; i--) {
    const p = state.pickups[i];
    p.age += dt;
    const dx = state.player.pos.x - p.pos.x;
    const dy = state.player.pos.y - p.pos.y;
    const dist = Math.hypot(dx, dy);

    const isCurrencyDrop =
      p.kind === 'XpCrystal' ||
      p.kind === 'SuperCrystal' ||
      p.kind === 'HpDrop' ||
      p.kind === 'EnergyDrop';

    if (isCurrencyDrop && dist < magnetRadius && dist > 0.05) {
      p.magnetized = true;
      const pullSpeed = 11.5;
      p.vel.x = (dx / dist) * pullSpeed;
      p.vel.y = (dy / dist) * pullSpeed;
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
    } else if (Math.hypot(p.vel.x, p.vel.y) > 0.05) {
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      p.vel.x *= 0.88;
      p.vel.y *= 0.88;
    }

    if (dist <= collectRadius) {
      let secretGroup: string | undefined;
      if (p.persistentWorldId) {
        state.collectedWorldPickups[p.persistentWorldId] = true;
        secretGroup = scene.pickups.find((sp) => sp.id === p.persistentWorldId)?.secretGroup;
      }
      const rewardId = p.itemId ?? p.persistentWorldId ?? p.id;
      grantPickupReward(state, p.kind, rewardId, p.amount, p.pos, emit);
      if (secretGroup === 'double_secret_energy' || secretGroup === 'double_secret') {
        if (unlockAchievement(state, 'FindEnergyMaxInDoubleSecret', emit)) {
          emit({ type: 'sfx', sfx: 'Secret', pos: { ...p.pos } });
          emit({ type: 'toast', text: UI_STRINGS.doubleSecretFound, tone: 'reward' });
        }
      }
      state.pickups.splice(i, 1);
    }
  }

  // 4. Checkpoint beacons
  for (const cp of scene.checkpoints) {
    const dist = Math.hypot(state.player.pos.x - cp.pos.x, state.player.pos.y - cp.pos.y);
    if (dist <= 2.1) {
      const newlyDiscovered = !state.discoveredCheckpoints[cp.id];
      const changedActive = state.activeCheckpointId !== cp.id;
      const needsHeal = state.player.hpQuarters < state.player.hpMaxQuarters;

      if (newlyDiscovered || changedActive || needsHeal) {
        state.discoveredCheckpoints[cp.id] = true;
        state.activeCheckpointId = cp.id;
        state.player.lastSafePos.x = cp.pos.x;
        state.player.lastSafePos.y = cp.pos.y;
        state.player.hpQuarters = state.player.hpMaxQuarters;
        state.player.energy = state.player.energyMax;

        if (newlyDiscovered || changedActive) {
          emit({ type: 'sfx', sfx: 'CheckpointActivation', pos: { ...cp.pos } });
          emit({
            type: 'toast',
            text: `${cp.displayName} — ${UI_STRINGS.checkpointSaved}`,
            tone: 'info',
          });
        }
      }
    }
  }

  // 5. NPC interactions (rescuing crystalized NPCs, shops, healer, Academician, Bard, Turtle, PrimordialScarab)
  for (const npc of state.npcs) {
    npc.wobblePhase += dt * 3.0;
    if (npc.greetTimer > 0) {
      npc.greetTimer = Math.max(0, npc.greetTimer - dt);
    }
    const dist = Math.hypot(state.player.pos.x - npc.pos.x, state.player.pos.y - npc.pos.y);

    // Passive proximity discovery for PrimordialScarab atop TowerSpirit Sanctum
    if (npc.id === 'PrimordialScarab' && dist <= 3.8 && !state.achievements.MeetPrimordialScarab) {
      state.freedNpcs.PrimordialScarab = true;
      unlockAchievement(state, 'MeetPrimordialScarab', emit);
      emit({ type: 'sfx', sfx: 'Secret', pos: { ...npc.pos } });
      checkAchievements(state, emit);
    }

    // Passive listening near the Meadow Bard in Emerald Town
    if (npc.role === 'bard' && !npc.crystalized && !state.achievements.ListenBard) {
      const speed = Math.hypot(state.player.vel.x, state.player.vel.y);
      if (dist <= 4.2 && speed < 1.2) {
        const listened = (bardListenTimers.get(state) ?? 0) + dt;
        bardListenTimers.set(state, listened);
        if (listened >= BARD_LISTEN_DURATION_SEC) {
          state.freedNpcs.Bard = true;
          unlockAchievement(state, 'ListenBard', emit);
          emit({ type: 'sfx', sfx: 'Secret', pos: { ...npc.pos } });
          checkAchievements(state, emit);
        }
      } else {
        bardListenTimers.set(state, 0);
      }
    }

    // Crystalized NPCs shatter free on interaction OR firing near them at close range
    if (npc.crystalized && dist <= 2.6 && (input.interactPressed || input.fireHeld)) {
      npc.crystalized = false;
      state.freedNpcs[npc.id] = true;
      emit({ type: 'npc_freed', npcId: npc.id, pos: { ...npc.pos } });
      emit({ type: 'sfx', sfx: 'NpcFreeJingle', pos: { ...npc.pos } });
      if (npc.id === 'Turtle') {
        unlockAchievement(state, 'WakeUpTurtle', emit);
        emit({ type: 'toast', text: UI_STRINGS.turtleAwakened, tone: 'reward' });
      } else {
        emit({ type: 'toast', text: `${npc.displayName} rescued!`, tone: 'reward' });
      }
      checkAchievements(state, emit);
      continue;
    }

    if (!npc.crystalized && dist <= 2.6 && input.interactPressed) {
      const placement = scene.npcs.find((n) => n.id === npc.id);
      let lines: readonly string[] = placement?.dialogLines ?? [`Hello from ${npc.displayName}!`];
      npc.greetTimer = 1.2;
      state.freedNpcs[npc.id] = true;

      if (npc.role === 'merchant' || npc.role === 'blacksmith') {
        state.activeMerchantNpc = npc.id;
        state.mode = 'Shop';
        emit({ type: 'sfx', sfx: 'NpcGreet', pos: { ...npc.pos } });
        checkAchievements(state, emit);
        break;
      }

      if (npc.role === 'healer') {
        state.player.hpQuarters = state.player.hpMaxQuarters;
        state.player.energy = state.player.energyMax;
        emit({ type: 'sfx', sfx: 'DropHPCollect', pos: { ...npc.pos } });
      } else if (npc.role === 'bard') {
        unlockAchievement(state, 'ListenBard', emit);
      } else if (npc.id === 'PrimordialScarab') {
        unlockAchievement(state, 'MeetPrimordialScarab', emit);
      } else if (npc.id === 'Turtle') {
        unlockAchievement(state, 'WakeUpTurtle', emit);
      } else if (npc.id === 'Academician') {
        const held = state.player.loreTablets;
        if (held >= TOTAL_LORE_TABLETS) {
          unlockAchievement(state, 'ReadAllLore', emit);
          lines = [
            `Magnificent! You brought all ${TOTAL_LORE_TABLETS} ancient Lore Tablets! Every chapter of the starship chronicle is now complete!`,
            'From the Awakening Cavern to the Primordial Architect atop Frostcrown Summit — the entire history shines in starlight.',
          ];
        } else {
          lines = [
            `Ancient Lore Tablets deciphered: ${held} / ${TOTAL_LORE_TABLETS}. Seek the remaining tablets in hidden sanctuaries and merchant stalls!`,
            ...lines,
          ];
        }
      }

      checkAchievements(state, emit);
      state.dialog = {
        npcId: npc.id,
        speakerName: npc.displayName,
        lines,
        lineIndex: 0,
      };
      state.mode = 'Dialog';
      emit({ type: 'sfx', sfx: 'NpcGreet', pos: { ...npc.pos } });
      emit({ type: 'dialog_opened', npcId: npc.id, lines });
      break;
    }
  }

  // 6. Portal traversal (disabled during an active boss fight or active arena wave)
  if (!state.activeBoss && !state.arena.active) {
    for (const portal of scene.portals) {
      const dist = Math.hypot(
        state.player.pos.x - portal.pos.x,
        state.player.pos.y - portal.pos.y,
      );
      if (dist <= portal.radius) {
        if (!canUsePortal(state, portal)) {
          if (state.tick % 50 === 0) {
            emit({ type: 'sfx', sfx: 'Failure', pos: { ...portal.pos } });
            emit({ type: 'toast', text: UI_STRINGS.portalLocked, tone: 'warning' });
          }
          continue;
        }
        const fromScene = state.sceneId;
        if (portal.id === 'portal_tower_f5_drop_to_f1') {
          unlockAchievement(state, 'FallFrom5thFloor', emit);
          emit({ type: 'toast', text: UI_STRINGS.towerFifthFloorFall, tone: 'reward' });
        }
        emit({
          type: 'scene_transition',
          fromScene,
          toScene: portal.toScene,
          portalId: portal.id,
        });
        emit({ type: 'sfx', sfx: 'Teleport', pos: { ...portal.pos } });
        if (portal.toScene === fromScene) {
          teleportWithinScene(state, scene, portal.targetPos, emit);
        } else {
          loadSceneIntoState(state, portal.toScene, portal.targetPos, emit);
        }
        return;
      }
    }
  }
}

/**
 * Clean plug-and-play adapter matching `@simcore`'s `SimWorldHooks` interface
 * without creating any compile-time dependency on unmerged `@simcore` files.
 */
export function createWorldHooks() {
  return {
    getScene: getSceneDef,
    getBiomeProfile,
    getEnemyDef,
    getBossDef,
    getShopItemsForNpc,
    getRaceDef,
    getArenaStage,
    stepEnemies,
    stepBoss,
    stepWorldInteractions,
    loadSceneIntoState,
  };
}
