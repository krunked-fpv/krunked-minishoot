import type {
  EncounterSpawnDef,
  EnemyEntity,
  SimEvent,
  SimState,
} from '../contracts';
import { getSceneDef } from '../data/scenes';
import { createEnemyEntity } from './enemies';

/**
 * Spawns an encounter wave cleanly into `state.enemies` with difficulty-scaled HP.
 */
export function spawnEncounterWave(
  state: SimState,
  spawns: readonly EncounterSpawnDef[],
  emit: (ev: SimEvent) => void = () => {},
): EnemyEntity[] {
  const created: EnemyEntity[] = [];
  for (const spawn of spawns) {
    const entity = createEnemyEntity(spawn, state.difficulty);
    state.enemies.push(entity);
    created.push(entity);
  }
  if (created.length > 0) {
    emit({ type: 'sfx', sfx: 'PlayerSpawn', pos: { ...created[0].pos }, volume: 0.55 });
  }
  return created;
}

export function getActiveEncounterGroupEnemies(
  state: SimState,
  groupId: string,
): EnemyEntity[] {
  return state.enemies.filter((e) => e.arenaGroup === groupId && !e.invincibleBlocker);
}

export function isEncounterGroupCleared(state: SimState, groupId: string): boolean {
  return getActiveEncounterGroupEnemies(state, groupId).length === 0;
}

/**
 * Checks whether a scene's boss room door has been unlocked or broken open.
 */
export function isBossRoomLocked(state: SimState, doorId: string): boolean {
  return !state.openedDoors[doorId];
}

/**
 * Steps scene destructible barriers (crystal walls, boss doors) and room-clear rewards
 * across Dungeons 1–5, Temples 1–3, Snow, and Overworld/Caves.
 * When combat destroys a `DestructibleEntity`, marks `state.openedDoors[id] = true` so
 * collision and rendering treat the path as permanently open.
 */
export function stepEncounters(
  state: SimState,
  dt: number,
  emit: (ev: SimEvent) => void = () => {},
): void {
  // 1. Sync destroyed destructible walls/doors into persistent `openedDoors` & drop bonus crystals
  for (let i = state.destructibles.length - 1; i >= 0; i--) {
    const dest = state.destructibles[i];
    if (dest.hitFlashTimer > 0) {
      dest.hitFlashTimer = Math.max(0, dest.hitFlashTimer - dt);
    }
    if (dest.destroyed || dest.hp <= 0) {
      dest.destroyed = true;
      if (!state.openedDoors[dest.id]) {
        state.openedDoors[dest.id] = true;
        const isBossDoor = dest.id.includes('boss_door');
        emit({
          type: 'sfx',
          sfx: isBossDoor ? 'BossDoorOpen' : 'ExplosionCrystal',
          pos: { ...dest.pos },
        });
        emit({ type: 'camera_shake', strength: isBossDoor ? 0.35 : 0.22, duration: 0.3 });

        if (dest.kind === 'coconut') {
          state.gameStats.coconutsDestroyed += 1;
        }
        if (dest.dropKind) {
          state.pickups.push({
            id: `dest_drop_${++state.nextEntityUid}`,
            kind: dest.dropKind,
            amount: dest.dropKind === 'SuperCrystal' ? 2 : 1,
            pos: { ...dest.pos },
            vel: { x: 0, y: 0 },
            magnetized: false,
            age: 0,
          });
        }
      }
      state.destructibles.splice(i, 1);
    }
  }

  // 2. Check encounter group room clears (Dungeons 1–5, Temples 1–3, Snow ascent)
  const scene = getSceneDef(state.sceneId);
  const groupIds = new Set<string>();
  for (const spawn of scene.enemies) {
    if (spawn.arenaGroup) groupIds.add(spawn.arenaGroup);
  }

  for (const groupId of groupIds) {
    const clearFlag = `encounter_clear_${state.sceneId}_${groupId}`;
    if (state.openedDoors[clearFlag]) continue;
    if (isEncounterGroupCleared(state, groupId)) {
      state.openedDoors[clearFlag] = true;
      emit({ type: 'sfx', sfx: 'Secret', pos: { ...state.player.pos } });
      state.pickups.push({
        id: `enc_reward_${++state.nextEntityUid}`,
        kind: 'SuperCrystal',
        amount: 3,
        pos: { x: state.player.pos.x, y: state.player.pos.y + 1.5 },
        vel: { x: 0, y: 1.5 },
        magnetized: false,
        age: 0,
      });
    }
  }
}
