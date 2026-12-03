/**
 * Powers (Bomb, Slow, Ally), Idols, Power Reloading & FreePower
 *
 * Exact retail mechanics:
 * - Overcharge: 0.03 vs 0.023 base reload rate
 * - FreePower: 15% zero-cost activation
 * - powerReloadIntervalMin = 0.35s, reloadRateMod = { Bomb: 0.58, Slow: 0.38, Ally: 0.25 }
 * - Bomb: radii [7, 9, 11, 13], damage = 10 + floor(BN * Lv * FR * 0.5) on tick 1,
 *         3.0s stun w/ IdolBomb, continuously clears non-BulletDeath enemy bullets for 0.5s
 *         (`bombImmune === true` is NEVER cleared!)
 * - Slow: 0.5 (0.25 w/ IdolSlow), duration = 2.25 + 2 * Lv, updates SlowFirerateMod & SlowPhysicMod
 * - Ally: ammo = 20 + 18 * Lv, dmg = BD * (0.5 + 0.2 * Lv), BN = Lv + 1,
 *         FR = playerFR * (0.3 + 0.12 * Lv) * (IdolAlly ? 0.75 : 1),
 *         spawns 2nd ally 0.4s later w/ IdolAlly
 */

import {
  BULLET_RADII,
  CAMERA_JUICE_CONSTANTS,
  COMBAT_CONSTANTS,
  MAIN_GUN_EMITTERS,
  POWER_CONSTANTS,
  POWER_IDS,
  computeAllyAmmo,
  computeBombRadius,
  computeSlowDuration,
  type ActiveBombEntity,
  type AllyDroneEntity,
  type EnemyEntity,
  type InputFrame,
  type PowerId,
  type SimEvent,
  type SimState,
} from '../contracts';
import {
  getPowerReloadBaseRate,
  hasIdolAlly,
  hasIdolBomb,
  hasIdolSlow,
  rollFreePowerProc,
} from './modules';
import { allocateUid } from './prng';
import { computeEffectiveStats } from './stats';

const DEG_TO_RAD = Math.PI / 180;
const HIT_RECHARGE_MULTIPLIER = 3.5;
const ALLY_ORBIT_RADIUS = 1.6;
const ALLY_ORBIT_ANGULAR_SPEED = 2.2;
const MAX_ACTIVE_ALLIES = 3;

interface PendingAllySpawn {
  delay: number;
  slotIndex: number;
  level: number;
}

const pendingAllySpawns = new WeakMap<SimState, PendingAllySpawn[]>();

function getPendingAllies(state: SimState): PendingAllySpawn[] {
  let list = pendingAllySpawns.get(state);
  if (!list) {
    list = [];
    pendingAllySpawns.set(state, list);
  }
  return list;
}

export function getPendingAllySpawnCount(state: SimState): number {
  return pendingAllySpawns.get(state)?.length ?? 0;
}

export function clearPendingAllySpawns(state: SimState): void {
  pendingAllySpawns.delete(state);
}

/** Exact retail Bomb damage on tick 1: `10 + Math.floor(BN * Lv * FR * 0.5)`. */
export function computeBombDamage(
  bulletNumber: number,
  bombLevel: number,
  fireRate: number,
): number {
  const bn = Math.max(1, Math.floor(bulletNumber));
  const lv = Math.max(1, Math.floor(bombLevel));
  return 10 + Math.floor(bn * lv * fireRate * 0.5);
}

/** Exact retail Ally drone stats for a given player state and ally level (1..3). */
export function computeAllyStats(state: SimState, allyLevel: number): {
  readonly ammo: number;
  readonly damage: number;
  readonly bulletNumber: number;
  readonly fireRate: number;
} {
  const lv = Math.max(1, Math.min(3, Math.round(allyLevel)));
  const effective = computeEffectiveStats(state.player);
  const idolMod = hasIdolAlly(state.player) ? 0.75 : 1.0;
  return {
    ammo: computeAllyAmmo(lv),
    damage: effective.bulletDamage * (0.5 + 0.2 * lv),
    bulletNumber: lv + 1,
    fireRate: effective.fireRate * (0.3 + 0.12 * lv) * idolMod,
  };
}

/** Current Slow power enemy fire-rate multiplier (`1.0` normally, `0.5` or `0.25` during Slow). */
export function getSlowFirerateMod(state: SimState): number {
  return state.player.slowMoTimer > 0 ? state.slowMoTimeScale : 1.0;
}

/** Current Slow power enemy physics/velocity multiplier (`1.0` normally, `0.5` or `0.25` during Slow). */
export function getSlowPhysicMod(state: SimState): number {
  return state.player.slowMoTimer > 0 ? state.slowMoTimeScale : 1.0;
}

/** Passive power recharge tick (respects Overcharge `0.03` vs `0.023` and per-power `reloadRateMod`). */
export function stepPowerPassiveReload(state: SimState, dt: number): void {
  const p = state.player;
  if (p.powerReloadCooldown > 0) {
    p.powerReloadCooldown = Math.max(0, p.powerReloadCooldown - dt);
  }

  const baseRate = getPowerReloadBaseRate(p);
  for (const powerId of POWER_IDS) {
    if (!p.powersUnlocked[powerId]) continue;
    if (p.powerCharge[powerId] >= 1.0) continue;
    const mod = POWER_CONSTANTS.reloadRateMod[powerId];
    p.powerCharge[powerId] = Math.min(1.0, p.powerCharge[powerId] + baseRate * mod * dt);
  }
}

/**
 * Combat hit recharge for unlocked powers, rate-limited by `powerReloadIntervalMin = 0.35s`.
 * Uses `Overcharge` (0.03 vs 0.023) and `reloadRateMod` ({ Bomb: 0.58, Slow: 0.38, Ally: 0.25 }).
 */
export function rechargePowersOnHit(state: SimState): boolean {
  const p = state.player;
  if (p.powerReloadCooldown > 0) {
    return false;
  }

  p.powerReloadCooldown = POWER_CONSTANTS.powerReloadIntervalMin;
  const baseRate = getPowerReloadBaseRate(p);

  for (const powerId of POWER_IDS) {
    if (!p.powersUnlocked[powerId]) continue;
    if (p.powerCharge[powerId] >= 1.0) continue;
    const mod = POWER_CONSTANTS.reloadRateMod[powerId];
    p.powerCharge[powerId] = Math.min(
      1.0,
      p.powerCharge[powerId] + baseRate * mod * HIT_RECHARGE_MULTIPLIER,
    );
  }
  return true;
}

function createAllyDrone(state: SimState, slotIndex: number, level: number): AllyDroneEntity {
  const stats = computeAllyStats(state, level);
  const orbitAngle = (slotIndex * Math.PI * 2) / MAX_ACTIVE_ALLIES;
  const x = state.player.pos.x + Math.cos(orbitAngle) * ALLY_ORBIT_RADIUS;
  const y = state.player.pos.y + Math.sin(orbitAngle) * ALLY_ORBIT_RADIUS;
  const totalSeconds = stats.ammo / Math.max(0.1, stats.fireRate);

  return {
    id: allocateUid(state),
    slotIndex,
    pos: { x, y },
    prevPos: { x, y },
    angle: state.player.aimAngle,
    orbitAngle,
    fireCooldown: 0,
    remainingSeconds: totalSeconds,
  };
}

function pushAllyDrone(state: SimState, drone: AllyDroneEntity): void {
  if (state.allies.length >= MAX_ACTIVE_ALLIES) {
    // Replace the drone with the least remaining ammo/duration.
    let minIdx = 0;
    for (let i = 1; i < state.allies.length; i++) {
      if (state.allies[i].remainingSeconds < state.allies[minIdx].remainingSeconds) {
        minIdx = i;
      }
    }
    state.allies.splice(minIdx, 1);
  }
  state.allies.push(drone);
}

/**
 * Activate one of the 3 powers (`Bomb`, `Slow`, `Ally`) if unlocked and charged (`>= 1.0`).
 * Honors `FreePower` (15% zero-cost proc) and all 3 Idol modules.
 */
export function activatePower(
  state: SimState,
  powerId: PowerId,
  emit?: (ev: SimEvent) => void,
  onEnemyKilled?: (enemy: EnemyEntity) => void,
): boolean {
  const p = state.player;
  const effective = computeEffectiveStats(p);

  const level =
    powerId === 'Bomb'
      ? effective.powerBombLevel
      : powerId === 'Slow'
        ? effective.powerSlowLevel
        : effective.powerAllyLevel;

  if ((!p.powersUnlocked[powerId] && level <= 0) || p.powerCharge[powerId] < POWER_CONSTANTS.powerUseCost) {
    return false;
  }

  // FreePower 15% zero-cost proc.
  if (rollFreePowerProc(state)) {
    emit?.({ type: 'module_proc', module: 'FreePower', pos: { ...p.pos } });
    emit?.({ type: 'sfx', sfx: 'ModuleProc', pos: { ...p.pos } });
  } else {
    p.powerCharge[powerId] = Math.max(0, p.powerCharge[powerId] - POWER_CONSTANTS.powerUseCost);
  }

  if (powerId === 'Bomb') {
    const bombLv = Math.max(1, level);
    const maxRadius = computeBombRadius(bombLv);
    const damage = computeBombDamage(
      Math.max(1, effective.bulletNumber),
      bombLv,
      effective.fireRate,
    );
    const stunDuration = hasIdolBomb(p) ? POWER_CONSTANTS.idolBombStunDuration : 0;

    const bomb: ActiveBombEntity = {
      id: allocateUid(state),
      pos: { x: p.pos.x, y: p.pos.y },
      radius: maxRadius * 0.35,
      maxRadius,
      elapsed: 0,
      duration: POWER_CONSTANTS.bombColliderDuration,
      damage,
      stunDuration,
      hitEnemyIds: [],
    };
    state.activeBombs.push(bomb);

    // Tick-1 immediate bullet erase & impact pulse.
    applyBombTick(state, bomb, emit, onEnemyKilled);

    emit?.({ type: 'sfx', sfx: 'PlayerBomb', pos: { ...p.pos } });
    emit?.({
      type: 'camera_zoom_punch',
      deltaOrtho: CAMERA_JUICE_CONSTANTS.zoomPunches.Bomb.deltaOrtho,
      duration: CAMERA_JUICE_CONSTANTS.zoomPunches.Bomb.duration,
    });
    emit?.({
      type: 'camera_shake',
      strength: 0.42,
      duration: 0.45,
    });
    emit?.({
      type: 'rumble',
      spec: { durationMs: 220, strongMagnitude: 0.85, weakMagnitude: 0.5 },
    });
    return true;
  }

  if (powerId === 'Slow') {
    const slowLv = Math.max(1, level);
    const duration = computeSlowDuration(slowLv);
    const factor = hasIdolSlow(p)
      ? POWER_CONSTANTS.slowPowerIdol
      : POWER_CONSTANTS.slowPowerBase;

    p.slowMoTimer = duration;
    state.slowMoTimeScale = factor;

    emit?.({ type: 'sfx', sfx: 'SlowMotionIn', pos: { ...p.pos } });
    emit?.({
      type: 'camera_zoom_punch',
      deltaOrtho: CAMERA_JUICE_CONSTANTS.zoomPunches.Slow.deltaOrtho,
      duration: CAMERA_JUICE_CONSTANTS.zoomPunches.Slow.duration,
    });
    return true;
  }

  // Ally power
  const allyLv = Math.max(1, level);
  const slot0 = state.allies.length % MAX_ACTIVE_ALLIES;
  pushAllyDrone(state, createAllyDrone(state, slot0, allyLv));

  if (hasIdolAlly(p)) {
    const slot1 = (slot0 + 1) % MAX_ACTIVE_ALLIES;
    getPendingAllies(state).push({
      delay: POWER_CONSTANTS.idolSecondAllyDelay,
      slotIndex: slot1,
      level: allyLv,
    });
  }

  emit?.({ type: 'sfx', sfx: 'PickupMajor', pos: { ...p.pos } });
  return true;
}

/**
 * Apply active bomb shockwave:
 * - Damages enemies/boss/destructibles inside `maxRadius` once (tick 1) + 3.0s stun w/ IdolBomb.
 * - Continuously clears all non-`BulletDeath` enemy bullets inside `maxRadius` (`bombImmune === true` NEVER cleared!).
 */
export function applyBombTick(
  state: SimState,
  bomb: ActiveBombEntity,
  emit?: (ev: SimEvent) => void,
  onEnemyKilled?: (enemy: EnemyEntity) => void,
): void {
  const maxR = bomb.maxRadius;
  const maxRSq = maxR * maxR;

  // Continuously clear all non-bombImmune enemy bullets inside bomb radius.
  state.bullets = state.bullets.filter((b) => {
    if (b.fromPlayer) return true;
    if (b.bombImmune || b.kind === 'enemy_death') return true;
    const dx = b.pos.x - bomb.pos.x;
    const dy = b.pos.y - bomb.pos.y;
    return dx * dx + dy * dy > maxRSq;
  });

  // Apply bomb damage & IdolBomb stun once per enemy (primarily on tick 1).
  const survivingEnemies: EnemyEntity[] = [];
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.hidden || e.invincibleBlocker || e.hp <= 0) {
      survivingEnemies.push(e);
      continue;
    }

    const dx = e.pos.x - bomb.pos.x;
    const dy = e.pos.y - bomb.pos.y;
    const hitR = maxR + e.radius;
    if (dx * dx + dy * dy <= hitR * hitR && !bomb.hitEnemyIds.includes(e.id)) {
      bomb.hitEnemyIds.push(e.id);
      e.hp -= bomb.damage;
      e.hitFlashTimer = 0.16;
      const stunned = bomb.stunDuration > 0;
      if (stunned) {
        e.stunTimer = Math.max(e.stunTimer, bomb.stunDuration);
        emit?.({ type: 'sfx', sfx: 'Stun', pos: { ...e.pos } });
      }
      emit?.({
        type: 'enemy_hit',
        enemyId: e.id,
        damage: bomb.damage,
        crit: false,
        stunned,
        pos: { ...e.pos },
      });

      if (e.hp <= 0) {
        if (onEnemyKilled) {
          onEnemyKilled(e);
        } else {
          state.gameStats.enemiesDestroyed += 1;
          if (e.size === 'Big') {
            state.gameStats.size3Destroyed += 1;
          }
          emit?.({
            type: 'enemy_killed',
            enemyId: e.id,
            family: e.family,
            size: e.size,
            pos: { ...e.pos },
            xp: e.size === 'Big' ? 24 : e.size === 'Medium' ? 12 : 6,
          });
          emit?.({ type: 'sfx', sfx: 'ExplosionEnemy', pos: { ...e.pos } });
        }
        continue;
      }
    }
    survivingEnemies.push(e);
  }
  state.enemies = survivingEnemies;

  // Apply bomb damage to active boss if in range & vulnerable.
  const boss = state.activeBoss;
  if (
    boss &&
    !boss.defeated &&
    !boss.invincibleBetweenPhases &&
    boss.phaseRecoveryTimer <= 0 &&
    !bomb.hitEnemyIds.includes(boss.bossId)
  ) {
    const dx = boss.pos.x - bomb.pos.x;
    const dy = boss.pos.y - bomb.pos.y;
    const hitR = maxR + boss.radius;
    if (dx * dx + dy * dy <= hitR * hitR) {
      bomb.hitEnemyIds.push(boss.bossId);
      boss.hp = Math.max(0, boss.hp - bomb.damage);
      boss.hitFlashTimer = 0.16;
      const stunned = bomb.stunDuration > 0;
      if (stunned) {
        boss.stunTimer = Math.max(boss.stunTimer, bomb.stunDuration);
        emit?.({ type: 'sfx', sfx: 'Stun', pos: { ...boss.pos } });
      }
      emit?.({
        type: 'enemy_hit',
        enemyId: boss.bossId,
        damage: bomb.damage,
        crit: false,
        stunned,
        pos: { ...boss.pos },
      });
    }
  }

  // Damage destructibles inside bomb radius once.
  for (let i = 0; i < state.destructibles.length; i++) {
    const d = state.destructibles[i];
    if (d.destroyed || bomb.hitEnemyIds.includes(d.id)) continue;
    const dx = d.pos.x - bomb.pos.x;
    const dy = d.pos.y - bomb.pos.y;
    const hitR = maxR + d.radius;
    if (dx * dx + dy * dy <= hitR * hitR) {
      bomb.hitEnemyIds.push(d.id);
      d.hp -= bomb.damage;
      d.hitFlashTimer = 0.14;
      if (d.hp <= 0) {
        d.destroyed = true;
        if (d.kind === 'coconut') {
          state.gameStats.coconutsDestroyed += 1;
        }
        emit?.({ type: 'sfx', sfx: 'ExplosionCrystal', pos: { ...d.pos } });
      }
    }
  }
}

function findAllyTarget(state: SimState, origin: { x: number; y: number }, maxRange: number): { x: number; y: number } | null {
  let bestDistSq = maxRange * maxRange;
  let bestPos: { x: number; y: number } | null = null;

  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.hidden || e.hp <= 0 || e.invincibleBlocker) continue;
    const dx = e.pos.x - origin.x;
    const dy = e.pos.y - origin.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestPos = e.pos;
    }
  }

  const boss = state.activeBoss;
  if (boss && !boss.defeated && !boss.invincibleBetweenPhases && boss.hp > 0) {
    const dx = boss.pos.x - origin.x;
    const dy = boss.pos.y - origin.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDistSq) {
      bestPos = boss.pos;
    }
  }

  return bestPos;
}

/** Step all active powers, Slow timer, Bombs, delayed IdolAlly spawns, and Ally drones. */
export function stepPowers(
  state: SimState,
  input: InputFrame,
  dt: number,
  emit: (ev: SimEvent) => void,
  onEnemyKilled?: (enemy: EnemyEntity) => void,
): void {
  const p = state.player;

  // 1. Passive power reload.
  stepPowerPassiveReload(state, dt);

  // 2. Process power activations on input press.
  if (input.powerBombPressed) {
    activatePower(state, 'Bomb', emit, onEnemyKilled);
  }
  if (input.powerSlowPressed) {
    activatePower(state, 'Slow', emit);
  }
  if (input.powerAllyPressed) {
    activatePower(state, 'Ally', emit);
  }

  // 3. Step Slow power timer & slowMoTimeScale.
  if (p.slowMoTimer > 0) {
    p.slowMoTimer = Math.max(0, p.slowMoTimer - dt);
    if (p.slowMoTimer > 0) {
      state.slowMoTimeScale = hasIdolSlow(p)
        ? POWER_CONSTANTS.slowPowerIdol
        : POWER_CONSTANTS.slowPowerBase;
    } else {
      state.slowMoTimeScale = 1.0;
      emit({ type: 'sfx', sfx: 'SlowMotionOut', pos: { ...p.pos } });
    }
  } else {
    state.slowMoTimeScale = 1.0;
  }

  // 4. Step Active Bombs (continuous bullet erase for full 0.5s duration!).
  if (state.activeBombs.length > 0) {
    const nextBombs: ActiveBombEntity[] = [];
    for (let i = 0; i < state.activeBombs.length; i++) {
      const bomb = state.activeBombs[i];
      bomb.elapsed += dt;
      const expandProgress = Math.min(1, bomb.elapsed / 0.14);
      bomb.radius = bomb.maxRadius * (0.35 + 0.65 * expandProgress);

      applyBombTick(state, bomb, emit, onEnemyKilled);

      if (bomb.elapsed < bomb.duration) {
        nextBombs.push(bomb);
      }
    }
    state.activeBombs = nextBombs;
  }

  // 5. Step delayed 2nd Ally spawns (IdolAlly: 0.4s delay).
  const pending = pendingAllySpawns.get(state);
  if (pending && pending.length > 0) {
    const stillPending: PendingAllySpawn[] = [];
    for (let i = 0; i < pending.length; i++) {
      const item = pending[i];
      item.delay -= dt;
      if (item.delay <= 1e-6) {
        pushAllyDrone(state, createAllyDrone(state, item.slotIndex, item.level));
      } else {
        stillPending.push(item);
      }
    }
    if (stillPending.length === 0) {
      pendingAllySpawns.delete(state);
    } else {
      pendingAllySpawns.set(state, stillPending);
    }
  }

  // 6. Step active Ally drones.
  if (state.allies.length > 0) {
    const effective = computeEffectiveStats(p);
    const allyLv = Math.max(1, effective.powerAllyLevel);
    const allyStats = computeAllyStats(state, allyLv);
    const fireInterval = 1 / Math.max(0.1, allyStats.fireRate);
    const barrels =
      MAIN_GUN_EMITTERS[Math.min(MAIN_GUN_EMITTERS.length - 1, Math.max(0, allyStats.bulletNumber - 1))];
    const scanRange = effective.fireRange + 4.5;
    const bulletRange = effective.fireRange * 1.15;

    const nextAllies: AllyDroneEntity[] = [];
    for (let i = 0; i < state.allies.length; i++) {
      const ally = state.allies[i];
      ally.orbitAngle += ALLY_ORBIT_ANGULAR_SPEED * dt;
      const targetX = p.pos.x + Math.cos(ally.orbitAngle) * ALLY_ORBIT_RADIUS;
      const targetY = p.pos.y + Math.sin(ally.orbitAngle) * ALLY_ORBIT_RADIUS;
      const followAlpha = Math.min(1, 10.0 * dt);
      ally.pos.x += (targetX - ally.pos.x) * followAlpha;
      ally.pos.y += (targetY - ally.pos.y) * followAlpha;

      if (ally.fireCooldown > 0) {
        ally.fireCooldown = Math.max(0, ally.fireCooldown - dt);
      }

      const target = findAllyTarget(state, ally.pos, scanRange);
      if (target) {
        ally.angle = Math.atan2(target.y - ally.pos.y, target.x - ally.pos.x);
        if (ally.fireCooldown <= 0 && ally.remainingSeconds > 1e-5) {
          for (let bIdx = 0; bIdx < barrels.length; bIdx++) {
            const barrel = barrels[bIdx];
            const bAngle = ally.angle + barrel.angleDeg * DEG_TO_RAD;
            state.bullets.push({
              id: allocateUid(state),
              kind: 'player_ally',
              emission: 'PlayerAlly',
              fromPlayer: true,
              pos: { x: ally.pos.x, y: ally.pos.y },
              prevPos: { x: ally.pos.x, y: ally.pos.y },
              vel: {
                x: Math.cos(bAngle) * effective.bulletSpeed,
                y: Math.sin(bAngle) * effective.bulletSpeed,
              },
              angle: bAngle,
              radius: BULLET_RADII.playerAlly,
              damage: allyStats.damage,
              age: 0,
              maxAge: bulletRange / Math.max(1, effective.bulletSpeed) + 0.4,
              maxRange: bulletRange,
              distanceTraveled: 0,
              homingPower: COMBAT_CONSTANTS.homingPowerSupershot, // 45 deg cone in stepBullets
              bombImmune: false,
              piercing: false,
              color: '#7bffb2',
            });
          }
          ally.fireCooldown = fireInterval;
          // Exact ammo consumption: 1 volley consumes 1 / fireRate seconds out of ammo / fireRate.
          ally.remainingSeconds = Math.max(0, ally.remainingSeconds - fireInterval);

          emit({
            type: 'player_fired',
            emission: 'PlayerAlly',
            pos: { ...ally.pos },
            angle: ally.angle,
            bulletCount: barrels.length,
          });
        }
      } else {
        ally.angle = p.aimAngle;
      }

      if (ally.remainingSeconds > 1e-4) {
        nextAllies.push(ally);
      }
    }
    state.allies = nextAllies;
  }
}
