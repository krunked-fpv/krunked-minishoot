/**
 * Combat Resolution, Destroyable::GetDamaged Order, Crit/BlueBullet & Loot Drops
 *
 * Exact Player Damage Resolution Order (`Destroyable::GetDamaged`):
 * 1. `options.invincibility` -> ignore
 * 2. `SpiritDash` while `dashTimer > 0` -> ignore (early return)
 * 3. `invulnTimer > 0` -> ignore (early return)
 * 4. `HearthCrystal` 15% proc -> 1.0s i-frames, flash, module_proc, EARLY RETURN (suppresses Retaliation!)
 * 5. Apply damage (4 quarters standard / 8 dark scaled by difficulty; 999 BulletDeath), hitstop (0.5s @ 0.05),
 *    heavy camera shake (0.5, 0.45s), rumble, i-frames (1.0s)
 * 6. If non-lethal (`hpQuarters > 0`) and `Retaliation` equipped -> fire 14-stream `useBurst()`!
 *
 * Enemy / Boss Hit Resolution:
 * - Crit (5x) & BlueBullet (4.3 * SmoothChance %, 1.2s stun) roll ONLY on
 *   `PlayerEmission` or `PlayerEmissionSuper`!
 * - Handles `EnemyShield` deflection, `invincibleBlocker`, Boss phase recovery invincibility,
 *   destructible obstacles, power hit-recharge, and deterministic XP/HP/Crystal drops.
 */

import {
  CAMERA_JUICE_CONSTANTS,
  COMBAT_CONSTANTS,
  DIFFICULTY_MODIFIERS,
  canProcCritOrBlueBullet,
  type BulletEntity,
  type BulletKind,
  type DifficultyId,
  type EnemyArchetypeDef,
  type EnemyEntity,
  type EnemyFamilyId,
  type GameOptions,
  type PickupDropEntity,
  type PickupKind,
  type SimEvent,
  type SimState,
  type Vec2,
} from '../contracts';
import {
  isBlockedByEnemyShield,
  playerHitboxIntersectsCircle,
  playerHitboxIntersectsSweptCircle,
  sweptCircleIntersectsCircle,
} from './collision';
import {
  getHpDropChanceMultiplier,
  hasRetaliation,
  isRageActive,
  isSpiritDashInvulnerable,
  rollBlueBulletStun,
  rollHearthCrystalNegate,
} from './modules';
import { rechargePowersOnHit } from './powers';
import { allocateUid, nextChance, nextRange } from './prng';
import { computeEffectiveStats, grantXp } from './stats';
import { useBurst } from './weapons';

export interface PlayerDamageMeta {
  readonly source: 'bullet' | 'contact' | 'hazard';
  readonly bulletKind?: BulletKind;
}

export interface PlayerDamageResult {
  readonly applied: boolean;
  readonly reason:
    | 'applied'
    | 'invincibility_option'
    | 'spirit_dash'
    | 'invuln_frames'
    | 'hearth_crystal';
  readonly amountQuarters: number;
  readonly lethal: boolean;
  readonly triggeredRetaliation: boolean;
}

export interface CombatHooks {
  readonly getEnemyDef?: (family: EnemyFamilyId) => EnemyArchetypeDef | undefined;
}

const BASE_HP_DROP_CHANCE = 0.18;
const DEFAULT_CRYSTAL_DROP_CHANCE = 0.25;
const DROP_MAGNET_RADIUS = 4.5;
const DROP_COLLECT_RADIUS = 0.78;
const DROP_MAX_AGE = 25.0;
const BIG_ENEMY_ACHIEVEMENT_COUNT = 10;
const COCONUT_ACHIEVEMENT_COUNT = 10;

/**
 * Compute exact player damage in quarter-hearts for an enemy projectile.
 * - `enemy_death` (or damage >= 999): `999` (instant kill, ignores difficulty scaling)
 * - `enemy_dark`: 2 hearts (`8` quarters) * difficulty multiplier (`4` Explorer, `8` Original/Advanced)
 * - standard enemy bullets: 1 heart (`4` quarters) * difficulty multiplier (`2` Explorer, `4` Original/Advanced)
 */
export function computeEnemyBulletDamageQuarters(
  bullet: Pick<BulletEntity, 'kind' | 'damage'>,
  difficulty: DifficultyId,
): number {
  if (
    bullet.kind === 'enemy_death' ||
    bullet.damage >= COMBAT_CONSTANTS.bulletDeathDamage
  ) {
    return COMBAT_CONSTANTS.bulletDeathDamage;
  }
  const mult = DIFFICULTY_MODIFIERS[difficulty].playerDamageMultiplier;
  const baseQuarters = bullet.kind === 'enemy_dark' ? 8 : 4;
  return Math.max(1, Math.round(baseQuarters * mult));
}

/**
 * Resolve incoming player damage following the exact retail `Destroyable::GetDamaged` sequence.
 */
export function damagePlayer(
  state: SimState,
  damageQuarters: number,
  options: GameOptions,
  emit: (ev: SimEvent) => void,
  _meta?: PlayerDamageMeta,
): PlayerDamageResult {
  const p = state.player;
  if (damageQuarters <= 0 || state.mode === 'GameOver') {
    return {
      applied: false,
      reason: 'invuln_frames',
      amountQuarters: 0,
      lethal: false,
      triggeredRetaliation: false,
    };
  }

  // 1. Accessibility Invincibility option
  if (options.invincibility) {
    return {
      applied: false,
      reason: 'invincibility_option',
      amountQuarters: 0,
      lethal: false,
      triggeredRetaliation: false,
    };
  }

  // 2. SpiritDash immunity while dashing
  if (isSpiritDashInvulnerable(p)) {
    emit({ type: 'module_proc', module: 'SpiritDash', pos: { ...p.pos } });
    return {
      applied: false,
      reason: 'spirit_dash',
      amountQuarters: 0,
      lethal: false,
      triggeredRetaliation: false,
    };
  }

  // 3. Invulnerability frames (1.0 s)
  if (p.invulnTimer > 0) {
    return {
      applied: false,
      reason: 'invuln_frames',
      amountQuarters: 0,
      lethal: false,
      triggeredRetaliation: false,
    };
  }

  // 4. HearthCrystal 15% negate roll -> 1.0s i-frames, flash, module_proc,
  //    RETURNS EARLY explicitly suppressing Retaliation!
  if (rollHearthCrystalNegate(state)) {
    const preventedDeath = damageQuarters >= p.hpQuarters;
    p.invulnTimer = COMBAT_CONSTANTS.playerInvulnDuration;
    p.hitFlashTimer = 0.25;

    emit({ type: 'module_proc', module: 'HearthCrystal', pos: { ...p.pos } });
    emit({ type: 'sfx', sfx: 'ModuleProc', pos: { ...p.pos } });
    if (preventedDeath) {
      emit({
        type: 'camera_zoom_punch',
        deltaOrtho: CAMERA_JUICE_CONSTANTS.zoomPunches.PreventDeath.deltaOrtho,
        duration: CAMERA_JUICE_CONSTANTS.zoomPunches.PreventDeath.duration,
      });
    }

    return {
      applied: false,
      reason: 'hearth_crystal',
      amountQuarters: 0,
      lethal: false,
      triggeredRetaliation: false,
    };
  }

  // 5. Apply damage, i-frames, hitstop (0.5s @ 0.05), heavy shake (0.5, 0.45s), rumble
  const wasRageActive = isRageActive(p);
  const applied = Math.min(p.hpQuarters, damageQuarters);
  p.hpQuarters = Math.max(0, p.hpQuarters - damageQuarters);
  p.invulnTimer = COMBAT_CONSTANTS.playerInvulnDuration;
  p.hitFlashTimer = 0.25;

  if (state.arena.active) {
    state.arena.tookDamageThisStage = true;
  }

  const lethal = p.hpQuarters <= 0;

  state.hitstopTimer = Math.max(state.hitstopTimer, CAMERA_JUICE_CONSTANTS.hitstopDuration);
  emit({ type: 'hitstop', duration: CAMERA_JUICE_CONSTANTS.hitstopDuration });
  emit({
    type: 'camera_shake',
    strength: CAMERA_JUICE_CONSTANTS.playerShake.strength,
    duration: CAMERA_JUICE_CONSTANTS.playerShake.duration,
  });
  emit({
    type: 'rumble',
    spec: { durationMs: 280, strongMagnitude: 0.9, weakMagnitude: 0.6 },
  });
  emit({
    type: 'player_damaged',
    amount: applied,
    remainingQuarters: p.hpQuarters,
    lethal,
  });

  if (lethal) {
    p.hpQuarters = 0;
    state.gameStats.playerDeaths += 1;
    state.mode = 'GameOver';
    emit({ type: 'sfx', sfx: 'PlayerDie', pos: { ...p.pos } });
    return {
      applied: true,
      reason: 'applied',
      amountQuarters: applied,
      lethal: true,
      triggeredRetaliation: false,
    };
  }

  emit({ type: 'sfx', sfx: 'PlayerGetHit', pos: { ...p.pos } });

  if (!wasRageActive && isRageActive(p)) {
    emit({ type: 'sfx', sfx: 'Rage', pos: { ...p.pos } });
  }

  // 6. Non-lethal Retaliation: fire 14-stream radial UseBurst()
  let triggeredRetaliation = false;
  if (hasRetaliation(p)) {
    triggeredRetaliation = true;
    useBurst(state, emit);
    emit({ type: 'module_proc', module: 'Retaliation', pos: { ...p.pos } });
    emit({ type: 'sfx', sfx: 'ModuleProc', pos: { ...p.pos } });
  }

  return {
    applied: true,
    reason: 'applied',
    amountQuarters: applied,
    lethal: false,
    triggeredRetaliation,
  };
}

/** Spawn a combat pickup drop with a deterministic radial pop velocity. */
export function spawnCombatDrop(
  state: SimState,
  kind: PickupKind,
  pos: Vec2,
  amount: number,
): PickupDropEntity {
  const angle = nextRange(state, 0, Math.PI * 2);
  const speed = nextRange(state, 1.8, 3.6);
  const drop: PickupDropEntity = {
    id: `drop_${allocateUid(state)}`,
    kind,
    amount,
    pos: { x: pos.x, y: pos.y },
    vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
    magnetized: false,
    age: 0,
  };
  state.pickups.push(drop);
  return drop;
}

/** Handle enemy death: stats, achievements, explosion FX, and XP/HP/Crystal drops. */
export function finalizeEnemyKill(
  state: SimState,
  enemy: EnemyEntity,
  hooks: CombatHooks | undefined,
  emit: (ev: SimEvent) => void,
): void {
  const def = hooks?.getEnemyDef?.(enemy.family);
  const xpReward =
    def?.xpReward ??
    (enemy.size === 'Big' ? 24 : enemy.size === 'Medium' ? 12 : 6);

  state.gameStats.enemiesDestroyed += 1;
  if (enemy.size === 'Big') {
    state.gameStats.size3Destroyed += 1;
    if (
      state.gameStats.size3Destroyed >= BIG_ENEMY_ACHIEVEMENT_COUNT &&
      !state.achievements.DestroyBigEnemies
    ) {
      state.achievements.DestroyBigEnemies = true;
      emit({ type: 'achievement_unlocked', achievementId: 'DestroyBigEnemies' });
    }
  }

  emit({
    type: 'enemy_killed',
    enemyId: enemy.id,
    family: enemy.family,
    size: enemy.size,
    pos: { ...enemy.pos },
    xp: xpReward,
  });
  emit({ type: 'sfx', sfx: 'ExplosionEnemy', pos: { ...enemy.pos } });
  emit({
    type: 'camera_shake',
    strength: CAMERA_JUICE_CONSTANTS.enemyShake.strength,
    duration: CAMERA_JUICE_CONSTANTS.enemyShake.duration,
  });
  emit({
    type: 'rumble',
    spec: { durationMs: 90, strongMagnitude: 0.35, weakMagnitude: 0.45 },
  });

  // Always drop XP crystal.
  if (xpReward > 0) {
    spawnCombatDrop(state, 'XpCrystal', enemy.pos, xpReward);
  }

  // Conditional HP drop (1.5x chance with HpDrop module) when player is missing HP.
  if (state.player.hpQuarters < state.player.hpMaxQuarters) {
    const hpChance = BASE_HP_DROP_CHANCE * getHpDropChanceMultiplier(state.player);
    if (nextChance(state, hpChance)) {
      spawnCombatDrop(state, 'HpDrop', enemy.pos, 4);
    }
  }

  // Deterministic SuperCrystal drop.
  const crystalChance = def?.crystalDropChance ?? DEFAULT_CRYSTAL_DROP_CHANCE;
  if (nextChance(state, crystalChance)) {
    spawnCombatDrop(state, 'SuperCrystal', enemy.pos, 1);
  }
}

interface HitRollResult {
  readonly damage: number;
  readonly crit: boolean;
  readonly stunned: boolean;
}

/**
 * Roll Crit (5x) & BlueBullet (4.3 * SmoothChance %, 1.2s stun).
 * Strictly gated by `canProcCritOrBlueBullet` -> ONLY `PlayerEmission` & `PlayerEmissionSuper`!
 */
export function rollPlayerBulletHitMods(
  state: SimState,
  bullet: BulletEntity,
): HitRollResult {
  let damage = bullet.damage;
  let crit = false;
  let stunned = false;

  const emission = bullet.emission;
  if (emission && canProcCritOrBlueBullet(emission)) {
    const effective = computeEffectiveStats(state.player);
    let critChancePct = effective.criticChance;
    if (bullet.kind === 'player_rage') {
      critChancePct *= COMBAT_CONSTANTS.rageCritChanceMultiplier;
    }
    if (critChancePct > 0 && nextChance(state, critChancePct / 100)) {
      crit = true;
      damage *= COMBAT_CONSTANTS.critDamageMultiplier;
      bullet.crit = true;
    }

    if (rollBlueBulletStun(state, false)) {
      stunned = true;
      bullet.blueBullet = true;
    }
  }

  return { damage, crit, stunned };
}

function getImpactSfx(bullet: BulletEntity, crit: boolean): 'ImpactCritic' | 'ImpactPrimordial' | 'ImpactSupershot' | 'ImpactDamageEnemy' {
  if (crit) return 'ImpactCritic';
  if (bullet.kind === 'player_primordial') return 'ImpactPrimordial';
  if (bullet.kind === 'player_supershot' || bullet.kind === 'player_supershot_extra') {
    return 'ImpactSupershot';
  }
  return 'ImpactDamageEnemy';
}

/**
 * Step combat pickups: magnetize & collect transient combat drops (`!persistentWorldId`).
 * Persistent world pickups are left to `hooks.stepWorldInteractions` (or default fallback in `step.ts`).
 */
export function stepCombatDrops(
  state: SimState,
  dt: number,
  emit: (ev: SimEvent) => void,
): void {
  if (state.pickups.length === 0) return;

  const p = state.player;
  const magnetSq = DROP_MAGNET_RADIUS * DROP_MAGNET_RADIUS;
  const collectSq = DROP_COLLECT_RADIUS * DROP_COLLECT_RADIUS;
  const remaining: PickupDropEntity[] = [];

  for (let i = 0; i < state.pickups.length; i++) {
    const pk = state.pickups[i];
    // Skip persistent world pickups; those are handled by world interactions.
    if (pk.persistentWorldId) {
      remaining.push(pk);
      continue;
    }

    pk.age += dt;
    if (pk.age >= DROP_MAX_AGE) {
      continue;
    }

    const dx = p.pos.x - pk.pos.x;
    const dy = p.pos.y - pk.pos.y;
    const distSq = dx * dx + dy * dy;

    if (distSq <= magnetSq) {
      pk.magnetized = true;
    }

    if (pk.magnetized && distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const pullSpeed = 13.5;
      pk.vel.x = (dx / dist) * pullSpeed;
      pk.vel.y = (dy / dist) * pullSpeed;
    } else {
      const damp = Math.max(0, 1 - 6.0 * dt);
      pk.vel.x *= damp;
      pk.vel.y *= damp;
    }

    pk.pos.x += pk.vel.x * dt;
    pk.pos.y += pk.vel.y * dt;

    const postDx = p.pos.x - pk.pos.x;
    const postDy = p.pos.y - pk.pos.y;
    if (postDx * postDx + postDy * postDy <= collectSq) {
      if (pk.kind === 'XpCrystal') {
        grantXp(state, pk.amount, emit);
        emit({ type: 'sfx', sfx: 'DropXpCollect', pos: { ...pk.pos } });
      } else if (pk.kind === 'HpDrop') {
        const healQuarters = pk.amount <= 2 ? pk.amount * 4 : pk.amount;
        p.hpQuarters = Math.min(p.hpMaxQuarters, p.hpQuarters + healQuarters);
        emit({ type: 'sfx', sfx: 'DropHPCollect', pos: { ...pk.pos } });
      } else if (pk.kind === 'EnergyDrop') {
        p.energy = Math.min(p.energyMax, p.energy + pk.amount);
        emit({ type: 'sfx', sfx: 'DropEnergyCollect', pos: { ...pk.pos } });
      } else if (pk.kind === 'SuperCrystal') {
        p.superCrystals += pk.amount;
        emit({ type: 'sfx', sfx: 'DropSuperCrystalCollect', pos: { ...pk.pos } });
      } else if (pk.kind === 'Scarab') {
        p.scarabs += pk.amount;
        state.gameStats.scarabsCaught += pk.amount;
        emit({ type: 'sfx', sfx: 'ScarabCaught', pos: { ...pk.pos } });
      }
      emit({
        type: 'pickup_collected',
        kind: pk.kind,
        id: pk.id,
        amount: pk.amount,
        pos: { ...pk.pos },
      });
      continue;
    }

    remaining.push(pk);
  }

  state.pickups = remaining;
}

/**
 * Resolve all projectile & contact combat for a single 50 Hz fixed tick.
 */
export function stepCombat(
  state: SimState,
  options: GameOptions,
  dt: number,
  hooks: CombatHooks | undefined,
  emit: (ev: SimEvent) => void,
): void {
  const p = state.player;
  const survivingBullets: BulletEntity[] = [];
  const deadEnemyIndices = new Set<number>();

  // 1. Resolve all bullets (player vs enemies/boss/destructibles; enemy vs PlayerHitbox)
  for (let bIdx = 0; bIdx < state.bullets.length; bIdx++) {
    const bullet = state.bullets[bIdx];
    let consumed = false;

    if (bullet.fromPlayer) {
      // 1a. Player bullet vs Enemies (incl. EnemyShield & invincibleBlocker)
      for (let eIdx = 0; eIdx < state.enemies.length; eIdx++) {
        if (deadEnemyIndices.has(eIdx)) continue;
        const enemy = state.enemies[eIdx];
        if (enemy.hidden || enemy.hp <= 0) continue;

        if (
          !sweptCircleIntersectsCircle(
            bullet.prevPos,
            bullet.pos,
            bullet.radius,
            enemy.pos,
            enemy.radius,
          )
        ) {
          continue;
        }

        // Invincible blocker (Dungeon5BulletBlocker) absorbs non-piercing bullets cleanly.
        if (enemy.invincibleBlocker) {
          emit({ type: 'sfx', sfx: 'BulletBlocked', pos: { ...bullet.pos } });
          if (!bullet.piercing) {
            consumed = true;
            break;
          }
          continue;
        }

        // Directional EnemyShield (Layer 26) blocks non-piercing player bullets from front arc.
        if (isBlockedByEnemyShield(enemy, bullet)) {
          emit({ type: 'sfx', sfx: 'BulletBlocked', pos: { ...bullet.pos } });
          consumed = true;
          break;
        }

        const roll = rollPlayerBulletHitMods(state, bullet);
        enemy.hp -= roll.damage;
        enemy.hitFlashTimer = 0.12;
        if (roll.stunned) {
          enemy.stunTimer = Math.max(enemy.stunTimer, COMBAT_CONSTANTS.blueBulletStunDuration);
          emit({ type: 'sfx', sfx: 'Stun', pos: { ...enemy.pos } });
          emit({ type: 'module_proc', module: 'BlueBullet', pos: { ...enemy.pos } });
        }

        rechargePowersOnHit(state);

        emit({
          type: 'enemy_hit',
          enemyId: enemy.id,
          damage: roll.damage,
          crit: roll.crit,
          stunned: roll.stunned,
          pos: { ...enemy.pos },
        });
        emit({ type: 'sfx', sfx: getImpactSfx(bullet, roll.crit), pos: { ...enemy.pos } });

        if (enemy.hp <= 0) {
          deadEnemyIndices.add(eIdx);
          finalizeEnemyKill(state, enemy, hooks, emit);
        }

        if (!bullet.piercing) {
          consumed = true;
          break;
        }
      }

      // 1b. Player bullet vs Active Boss (destructible parts & hull, respecting phase recovery invincibility)
      if (!consumed && state.activeBoss && !state.activeBoss.defeated) {
        const boss = state.activeBoss;
        let hitBossPart = false;

        for (let partIdx = 0; partIdx < boss.parts.length; partIdx++) {
          const part = boss.parts[partIdx];
          if (part.destroyed) continue;
          const partPos = {
            x: boss.pos.x + part.localOffset.x,
            y: boss.pos.y + part.localOffset.y,
          };
          if (
            sweptCircleIntersectsCircle(
              bullet.prevPos,
              bullet.pos,
              bullet.radius,
              partPos,
              part.radius,
            )
          ) {
            hitBossPart = true;
            if (boss.invincibleBetweenPhases || boss.phaseRecoveryTimer > 0) {
              emit({ type: 'sfx', sfx: 'BulletBlocked', pos: { ...bullet.pos } });
            } else {
              const roll = rollPlayerBulletHitMods(state, bullet);
              part.hp = Math.max(0, part.hp - roll.damage);
              if (part.hp <= 0) {
                part.destroyed = true;
                emit({ type: 'sfx', sfx: 'ExplosionCrystal', pos: partPos });
              }
              boss.hp = Math.max(0, boss.hp - roll.damage);
              boss.hitFlashTimer = 0.12;
              if (roll.stunned) {
                boss.stunTimer = Math.max(boss.stunTimer, COMBAT_CONSTANTS.blueBulletStunDuration);
                emit({ type: 'sfx', sfx: 'Stun', pos: { ...boss.pos } });
                emit({ type: 'module_proc', module: 'BlueBullet', pos: { ...boss.pos } });
              }
              rechargePowersOnHit(state);
              emit({
                type: 'enemy_hit',
                enemyId: boss.bossId,
                damage: roll.damage,
                crit: roll.crit,
                stunned: roll.stunned,
                pos: partPos,
              });
              emit({ type: 'sfx', sfx: getImpactSfx(bullet, roll.crit), pos: partPos });
            }
            if (!bullet.piercing) {
              consumed = true;
            }
            break;
          }
        }

        if (
          !hitBossPart &&
          !consumed &&
          sweptCircleIntersectsCircle(
            bullet.prevPos,
            bullet.pos,
            bullet.radius,
            boss.pos,
            boss.radius,
          )
        ) {
          if (boss.invincibleBetweenPhases || boss.phaseRecoveryTimer > 0) {
            emit({ type: 'sfx', sfx: 'BulletBlocked', pos: { ...bullet.pos } });
          } else {
            const roll = rollPlayerBulletHitMods(state, bullet);
            boss.hp = Math.max(0, boss.hp - roll.damage);
            boss.hitFlashTimer = 0.12;
            if (roll.stunned) {
              boss.stunTimer = Math.max(boss.stunTimer, COMBAT_CONSTANTS.blueBulletStunDuration);
              emit({ type: 'sfx', sfx: 'Stun', pos: { ...boss.pos } });
              emit({ type: 'module_proc', module: 'BlueBullet', pos: { ...boss.pos } });
            }
            rechargePowersOnHit(state);
            emit({
              type: 'enemy_hit',
              enemyId: boss.bossId,
              damage: roll.damage,
              crit: roll.crit,
              stunned: roll.stunned,
              pos: { ...boss.pos },
            });
            emit({ type: 'sfx', sfx: getImpactSfx(bullet, roll.crit), pos: { ...boss.pos } });
          }

          if (!bullet.piercing) {
            consumed = true;
          }
        }
      }

      // 1c. Player bullet vs Destructibles
      if (!consumed && state.destructibles.length > 0) {
        for (let dIdx = 0; dIdx < state.destructibles.length; dIdx++) {
          const d = state.destructibles[dIdx];
          if (d.destroyed) continue;
          if (
            !sweptCircleIntersectsCircle(
              bullet.prevPos,
              bullet.pos,
              bullet.radius,
              d.pos,
              d.radius,
            )
          ) {
            continue;
          }

          d.hp -= bullet.damage;
          d.hitFlashTimer = 0.12;
          if (d.hp <= 0) {
            d.destroyed = true;
            emit({ type: 'sfx', sfx: 'ExplosionCrystal', pos: { ...d.pos } });
            if (d.kind === 'coconut') {
              state.gameStats.coconutsDestroyed += 1;
              if (
                state.gameStats.coconutsDestroyed >= COCONUT_ACHIEVEMENT_COUNT &&
                !state.achievements.DestroyCoconuts
              ) {
                state.achievements.DestroyCoconuts = true;
                emit({ type: 'achievement_unlocked', achievementId: 'DestroyCoconuts' });
              }
            }
            if (d.dropKind) {
              const amount = d.dropKind === 'HpDrop' ? 4 : d.dropKind === 'XpCrystal' ? 8 : 1;
              spawnCombatDrop(state, d.dropKind, d.pos, amount);
            } else if (d.kind === 'crystal') {
              spawnCombatDrop(state, 'SuperCrystal', d.pos, 1);
            } else if (d.kind === 'jar' && nextChance(state, 0.35)) {
              spawnCombatDrop(state, 'XpCrystal', d.pos, 5);
            }
          }

          if (!bullet.piercing) {
            consumed = true;
            break;
          }
        }
      }
    } else {
      // 1d. Enemy bullet vs Player (`PlayerHitbox` 0.35 x 0.20 capsule, Layer 11)
      if (
        playerHitboxIntersectsSweptCircle(
          p.pos,
          p.angle,
          bullet.prevPos,
          bullet.pos,
          bullet.radius,
        )
      ) {
        const dmgQuarters = computeEnemyBulletDamageQuarters(bullet, state.difficulty);
        const res = damagePlayer(state, dmgQuarters, options, emit, {
          source: 'bullet',
          bulletKind: bullet.kind,
        });
        // SpiritDash phases cleanly through bullets; all other hits consume the bullet.
        if (res.reason !== 'spirit_dash') {
          consumed = true;
        }
      }
    }

    if (!consumed) {
      survivingBullets.push(bullet);
    }
  }

  state.bullets = survivingBullets;

  // Compact defeated enemies.
  if (deadEnemyIndices.size > 0) {
    state.enemies = state.enemies.filter((_, idx) => !deadEnemyIndices.has(idx));
  }

  // 2. Enemy / Boss body contact vs Player (`PlayerHitbox`)
  if (state.mode === 'Playing' && p.hpQuarters > 0) {
    const contactQuarters = Math.max(
      1,
      Math.round(4 * DIFFICULTY_MODIFIERS[state.difficulty].playerDamageMultiplier),
    );

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.hidden || e.invincibleBlocker || e.hp <= 0 || e.stunTimer > 0) continue;
      if (playerHitboxIntersectsCircle(p.pos, p.angle, e.pos, e.radius * 0.85)) {
        damagePlayer(state, contactQuarters, options, emit, { source: 'contact' });
        break;
      }
    }

    const boss = state.activeBoss;
    if (
      state.mode === 'Playing' &&
      boss &&
      !boss.defeated &&
      !boss.invincibleBetweenPhases &&
      boss.phaseRecoveryTimer <= 0 &&
      boss.stunTimer <= 0
    ) {
      if (playerHitboxIntersectsCircle(p.pos, p.angle, boss.pos, boss.radius * 0.85)) {
        damagePlayer(state, contactQuarters, options, emit, { source: 'contact' });
      }
    }
  }

  // 3. Step transient combat drops (XP, HP, Energy, SuperCrystals).
  stepCombatDrops(state, dt, emit);
}
