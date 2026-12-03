/**
 * Weapons, Gun Emitters, Supershot/Primordial/Rage Precedence, Energy & 50 Hz Homing
 *
 * Implements exact retail firing rules:
 * - Suppress fire when dashing (`dashTimer > 0`) or before Cave pickup (`bulletNumberLevel === 0`).
 * - Precedence: Supershot (overrides Primordial & Rage) > Primordial (full HP) > Rage (low HP) > Standard.
 * - Emitters: MAIN_GUN_EMITTERS[0..4], cumulative SUPERSHOT_EXTRA_EMITTERS[0..2] (up to 11 streams),
 *   BURST_EMITTER_CONFIG (14 radial streams, BN*BD*FR*0.7, spd 7.0, range 12.0).
 * - 50 Hz framerate-invariant homing: alpha = computeHomingAlpha50Hz(power) = 1 - (1 - power)^1.2
 * - Control modes: Manual, AimAssist (soft-lock cone), AutoFire (auto-acquire & fire in range).
 * - Energy recharge: reloadDelay 1.0s, reloadSpeed 1.5/s, buffer 1.0, ranOutSupershoting lockout.
 */

import {
  BULLET_RADII,
  BURST_EMITTER_CONFIG,
  CAMERA_JUICE_CONSTANTS,
  COMBAT_CONSTANTS,
  ENERGY_CONSTANTS,
  MAIN_GUN_EMITTERS,
  SUPERSHOT_EXTRA_EMITTERS,
  computeBurstDamage,
  computeHomingAlpha50Hz,
  type BulletEntity,
  type BulletKind,
  type GameOptions,
  type GunBarrelOffset,
  type HexColor,
  type InputFrame,
  type PlayerEmissionKind,
  type SimEvent,
  type SimState,
  type Vec2,
  type WorldSceneDef,
} from '../contracts';
import { buildDestroyedIdSet, sweepBulletVsObstacles } from './collision';
import { isPrimordialCrystalActive, isRageActive } from './modules';
import { allocateUid } from './prng';
import { computeEffectiveStats } from './stats';

const DEG_TO_RAD = Math.PI / 180;

const BULLET_COLORS: Record<BulletKind, HexColor> = {
  player_normal: '#63e2ff',
  player_rage: '#ff5263',
  player_supershot: '#ffdd57',
  player_supershot_extra: '#ffaa3b',
  player_primordial: '#f7d560',
  player_burst: '#7af0ff',
  player_ally: '#7bffb2',
  enemy_small: '#ff4f42',
  enemy_medium: '#ff6f3c',
  enemy_big: '#ff385c',
  enemy_huge: '#d62870',
  enemy_aimed: '#ff9e2c',
  enemy_dark: '#8c3dff',
  enemy_death: '#3b0a45',
};

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

export interface HomingTarget {
  readonly pos: Vec2;
  readonly dist: number;
  readonly angle: number;
}

/**
 * Find the nearest valid hostile target (non-hidden, non-invincibleBlocker enemy or
 * active vulnerable boss) within `maxRange` and `maxHalfAngleRad` around `forwardAngle`.
 */
export function findNearestHostileInCone(
  state: SimState,
  origin: Vec2,
  forwardAngle: number,
  maxRange: number,
  maxHalfAngleRad: number,
): HomingTarget | null {
  const maxRangeSq = maxRange * maxRange;
  let best: HomingTarget | null = null;
  let bestDistSq = maxRangeSq;

  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.hidden || e.hp <= 0 || e.invincibleBlocker) continue;
    const dx = e.pos.x - origin.x;
    const dy = e.pos.y - origin.y;
    const distSq = dx * dx + dy * dy;
    if (distSq > bestDistSq || distSq <= 1e-8) continue;

    const targetAngle = Math.atan2(dy, dx);
    if (Math.abs(wrapAngleRad(targetAngle - forwardAngle)) > maxHalfAngleRad) continue;

    bestDistSq = distSq;
    best = { pos: e.pos, dist: Math.sqrt(distSq), angle: targetAngle };
  }

  const boss = state.activeBoss;
  if (boss && !boss.defeated && !boss.invincibleBetweenPhases && boss.hp > 0) {
    const dx = boss.pos.x - origin.x;
    const dy = boss.pos.y - origin.y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= bestDistSq && distSq > 1e-8) {
      const targetAngle = Math.atan2(dy, dx);
      if (Math.abs(wrapAngleRad(targetAngle - forwardAngle)) <= maxHalfAngleRad) {
        best = { pos: boss.pos, dist: Math.sqrt(distSq), angle: targetAngle };
      }
    }
  }

  return best;
}

/** Recharge player energy with exact reloadDelay (1.0s), reloadSpeed (1.5/s), and ranOutSupershoting recovery (1.0). */
export function stepPlayerEnergy(
  state: SimState,
  options: GameOptions,
  dt: number,
  emit: (ev: SimEvent) => void,
): void {
  const p = state.player;
  if (options.infiniteEnergy) {
    p.energy = p.energyMax;
    p.energyReloadDelayTimer = 0;
    p.ranOutSupershoting = false;
    return;
  }

  if (p.energyReloadDelayTimer > 0) {
    p.energyReloadDelayTimer = Math.max(0, p.energyReloadDelayTimer - dt);
    return;
  }

  if (p.isBoosting) {
    return;
  }

  if (p.energy < p.energyMax) {
    p.energy = Math.min(p.energyMax, p.energy + ENERGY_CONSTANTS.reloadSpeed * dt);
  }

  const recoveryThreshold = Math.min(p.energyMax, ENERGY_CONSTANTS.buffer);
  if (p.ranOutSupershoting && p.energy >= recoveryThreshold) {
    p.ranOutSupershoting = false;
    emit({ type: 'sfx', sfx: 'EnergyRecharged', pos: { ...p.pos } });
  }
}

function spawnBarrelBullet(
  state: SimState,
  origin: Vec2,
  aimAngle: number,
  barrel: GunBarrelOffset,
  kind: BulletKind,
  emission: PlayerEmissionKind,
  damage: number,
  speed: number,
  maxRange: number,
  radius: number,
  homingPower: number,
): BulletEntity {
  const fwdX = Math.cos(aimAngle);
  const fwdY = Math.sin(aimAngle);
  // Lateral perpendicular vector (right of ship heading).
  const rightX = Math.sin(aimAngle);
  const rightY = -Math.cos(aimAngle);

  const spawnX = origin.x + fwdX * barrel.forwardOffset + rightX * barrel.lateralOffset;
  const spawnY = origin.y + fwdY * barrel.forwardOffset + rightY * barrel.lateralOffset;
  const bulletAngle = wrapAngleRad(aimAngle + barrel.angleDeg * DEG_TO_RAD);

  const bullet: BulletEntity = {
    id: allocateUid(state),
    kind,
    emission,
    fromPlayer: true,
    pos: { x: spawnX, y: spawnY },
    prevPos: { x: spawnX, y: spawnY },
    vel: { x: Math.cos(bulletAngle) * speed, y: Math.sin(bulletAngle) * speed },
    angle: bulletAngle,
    radius,
    damage,
    age: 0,
    maxAge: maxRange / Math.max(1, speed) + 0.5,
    maxRange,
    distanceTraveled: 0,
    homingPower,
    bombImmune: false,
    piercing: false,
    color: BULLET_COLORS[kind],
  };

  state.bullets.push(bullet);
  return bullet;
}

/**
 * Fire the canonical 14-stream radial `burstEmitters` wave (`UseBurst`):
 * - 14 evenly spaced radial projectiles
 * - Damage per projectile: `BN * BD * FR * 0.7`
 * - Speed: `7.0` u/s, Range: `12.0` u, Radius: `0.60` u
 * - Emission kind `'PlayerBurst'` (NEVER procs Crit or BlueBullet).
 */
export function useBurst(
  state: SimState,
  emit?: (ev: SimEvent) => void,
): number {
  const p = state.player;
  const effective = computeEffectiveStats(p);
  const bn = Math.max(1, effective.bulletNumber);
  const damage = computeBurstDamage(bn, effective.bulletDamage, effective.fireRate);
  const count = BURST_EMITTER_CONFIG.streamCount;
  const speed = BURST_EMITTER_CONFIG.speed;
  const range = BURST_EMITTER_CONFIG.range;
  const radius = BURST_EMITTER_CONFIG.radius;
  const stepAngle = (Math.PI * 2) / count;

  for (let i = 0; i < count; i++) {
    const angle = wrapAngleRad(p.angle + i * stepAngle);
    state.bullets.push({
      id: allocateUid(state),
      kind: 'player_burst',
      emission: 'PlayerBurst',
      fromPlayer: true,
      pos: { x: p.pos.x, y: p.pos.y },
      prevPos: { x: p.pos.x, y: p.pos.y },
      vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
      angle,
      radius,
      damage,
      age: 0,
      maxAge: range / speed + 0.25,
      maxRange: range,
      distanceTraveled: 0,
      homingPower: 0,
      bombImmune: false,
      piercing: false,
      color: BULLET_COLORS.player_burst,
    });
  }

  emit?.({
    type: 'player_fired',
    emission: 'PlayerBurst',
    pos: { ...p.pos },
    angle: p.angle,
    bulletCount: count,
  });

  return count;
}

export interface WeaponStepResult {
  readonly isActivelyFiring: boolean;
  readonly firedThisTick: boolean;
  readonly emission: PlayerEmissionKind | null;
}

/**
 * Update aim (including AimAssist & AutoFire), recharge energy, and emit player weapons
 * honoring exact retail precedence: Dashing suppresses > Supershot > Primordial > Rage > Normal.
 */
export function stepPlayerWeapons(
  state: SimState,
  input: InputFrame,
  options: GameOptions,
  dt: number,
  emit: (ev: SimEvent) => void,
): WeaponStepResult {
  const p = state.player;
  const effective = computeEffectiveStats(p);

  // Energy recharge & ranOutSupershoting lockout recovery.
  stepPlayerEnergy(state, options, dt, emit);

  // Update fire cooldown.
  if (p.fireCooldown > 0) {
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
  }

  // Compute baseline manual aim angle.
  // Note: `createNeutralInputFrame()` defaults to `aimX = 1, aimY = 0` on `keyboard_mouse`,
  // so treat untouched default `(1, 0)` while moving without firing as movement-steered aim.
  const aimMag = Math.hypot(input.aimX, input.aimY);
  const isNeutralKbDefaultAim =
    input.activeDevice === 'keyboard_mouse' &&
    !input.aimUsingPointer &&
    !input.fireHeld &&
    !input.supershotHeld &&
    input.aimX === 1 &&
    input.aimY === 0;
  const hasStickAim = aimMag > 0.15 && !isNeutralKbDefaultAim;
  const hasMoveInput = Math.hypot(input.moveX, input.moveY) > 0.05;

  if (input.aimUsingPointer) {
    const dx = input.pointerWorldX - p.pos.x;
    const dy = input.pointerWorldY - p.pos.y;
    if (dx * dx + dy * dy > 1e-6) {
      p.aimAngle = Math.atan2(dy, dx);
    }
  } else if (hasStickAim) {
    p.aimAngle = Math.atan2(input.aimY, input.aimX);
  } else if (hasMoveInput) {
    p.aimAngle = Math.atan2(input.moveY, input.moveX);
  }

  // Apply ControlModeType: AimAssist (soft-lock nearest target in cone) or AutoFire.
  let autoFireTriggered = false;
  if (options.controlMode === 'AimAssist') {
    const scanConeRad = Math.max(
      COMBAT_CONSTANTS.weaponTargetScanAngleDeg,
      24,
    ) * DEG_TO_RAD;
    const target = findNearestHostileInCone(
      state,
      p.pos,
      p.aimAngle,
      effective.fireRange + COMBAT_CONSTANTS.mainBulletHomingRadiusBonus,
      scanConeRad,
    );
    if (target) {
      const diff = wrapAngleRad(target.angle - p.aimAngle);
      p.aimAngle = wrapAngleRad(p.aimAngle + diff * 0.45);
    }
  } else if (options.controlMode === 'AutoFire') {
    const target = findNearestHostileInCone(
      state,
      p.pos,
      p.aimAngle,
      effective.fireRange + 2.0,
      Math.PI, // 360-degree scan for AutoFire
    );
    if (target) {
      if (!(input.aimUsingPointer && (input.fireHeld || input.supershotHeld))) {
        p.aimAngle = target.angle;
      }
      autoFireTriggered = true;
    }
  }

  // Dashing ALWAYS suppresses shooting (including initiation tick); BulletNumber Lv 0 suppresses shooting.
  const willInitiateDash =
    input.dashPressed &&
    p.skills.Dash &&
    p.dashCooldownTimer <= 0 &&
    p.springboardTimer <= 0;
  if (p.dashTimer > 0 || willInitiateDash || effective.bulletNumber <= 0) {
    return { isActivelyFiring: false, firedThisTick: false, emission: null };
  }

  const canSupershot =
    p.skills.Supershot &&
    input.supershotHeld &&
    !p.ranOutSupershoting &&
    (options.infiniteEnergy || p.energy > 0);

  const wantsNormalFire = input.fireHeld || autoFireTriggered;
  const isActivelyFiring = canSupershot || wantsNormalFire;

  if (!isActivelyFiring || p.fireCooldown > 0) {
    return { isActivelyFiring, firedThisTick: false, emission: null };
  }

  const bn = effective.bulletNumber; // 1..5
  const mainBarrels = MAIN_GUN_EMITTERS[Math.min(MAIN_GUN_EMITTERS.length - 1, bn - 1)];
  const bulletSpeed = effective.bulletSpeed;
  let emittedCount = 0;
  let emission: PlayerEmissionKind;

  if (canSupershot) {
    // Priority 1: Supershot (overrides Primordial & Rage)
    emission = 'PlayerEmissionSuper';
    const superFireRate = effective.fireRate * COMBAT_CONSTANTS.supershotFirerateMod;
    const superRange = effective.fireRange * COMBAT_CONSTANTS.supershotRangeMod;
    const superDamage = effective.bulletDamage;
    const superRadius = BULLET_RADII.playerSupershot;

    for (let i = 0; i < mainBarrels.length; i++) {
      spawnBarrelBullet(
        state,
        p.pos,
        p.aimAngle,
        mainBarrels[i],
        'player_supershot',
        emission,
        superDamage,
        bulletSpeed,
        superRange,
        superRadius,
        COMBAT_CONSTANTS.homingPowerSupershot,
      );
      emittedCount++;
    }

    const extraLv = effective.supershotExtraLevel;
    if (extraLv > 0) {
      const extraBarrels =
        SUPERSHOT_EXTRA_EMITTERS[Math.min(SUPERSHOT_EXTRA_EMITTERS.length - 1, extraLv - 1)];
      for (let i = 0; i < extraBarrels.length; i++) {
        spawnBarrelBullet(
          state,
          p.pos,
          p.aimAngle,
          extraBarrels[i],
          'player_supershot_extra',
          emission,
          superDamage,
          bulletSpeed,
          superRange,
          BULLET_RADII.playerSupershotExtra,
          COMBAT_CONSTANTS.homingPowerSupershot,
        );
        emittedCount++;
      }
    }

    p.fireCooldown = 1 / Math.max(0.1, superFireRate);

    if (!options.infiniteEnergy) {
      p.energy = Math.max(0, p.energy - ENERGY_CONSTANTS.supershotCostPerBurst);
      p.energyReloadDelayTimer = ENERGY_CONSTANTS.reloadDelay;
      if (p.energy <= 0) {
        p.ranOutSupershoting = true;
        emit({ type: 'sfx', sfx: 'EnergyEmpty', pos: { ...p.pos } });
      }
    }

    emit({ type: 'sfx', sfx: 'PlayerGunSupershot', pos: { ...p.pos } });
    emit({
      type: 'camera_zoom_punch',
      deltaOrtho: CAMERA_JUICE_CONSTANTS.zoomPunches.Supershot.deltaOrtho,
      duration: CAMERA_JUICE_CONSTANTS.zoomPunches.Supershot.duration,
    });
    emit({
      type: 'rumble',
      spec: { durationMs: 45, strongMagnitude: 0.25, weakMagnitude: 0.35 },
    });
  } else if (isPrimordialCrystalActive(p)) {
    // Priority 2: Primordial Crystal (full HP, single central barrel mainGun[0], 19x dmg, 1.8x delay, no homing)
    emission = 'PlayerPrimordial';
    const singleBarrel = MAIN_GUN_EMITTERS[0][0];
    const dmg = effective.bulletDamage * COMBAT_CONSTANTS.primordialDamageMultiplier;
    spawnBarrelBullet(
      state,
      p.pos,
      p.aimAngle,
      singleBarrel,
      'player_primordial',
      emission,
      dmg,
      bulletSpeed,
      effective.fireRange,
      BULLET_RADII.playerPrimordial,
      0, // homingTarget = null (strictly no homing on Primordial!)
    );
    emittedCount = 1;
    p.fireCooldown = (1 / Math.max(0.1, effective.fireRate)) * COMBAT_CONSTANTS.primordialFireDelayMultiplier;

    emit({ type: 'sfx', sfx: 'PlayerGunPrimordial', pos: { ...p.pos } });
    emit({
      type: 'rumble',
      spec: { durationMs: 55, strongMagnitude: 0.3, weakMagnitude: 0.2 },
    });
  } else if (isRageActive(p)) {
    // Priority 3: Rage (low HP, 1.4x dmg, 2.5x crit mod in combat.ts, soft homing 0.07)
    emission = 'PlayerEmission';
    const dmg = effective.bulletDamage * COMBAT_CONSTANTS.rageDamageMultiplier;
    for (let i = 0; i < mainBarrels.length; i++) {
      spawnBarrelBullet(
        state,
        p.pos,
        p.aimAngle,
        mainBarrels[i],
        'player_rage',
        emission,
        dmg,
        bulletSpeed,
        effective.fireRange,
        BULLET_RADII.playerRage,
        COMBAT_CONSTANTS.homingPowerRage,
      );
      emittedCount++;
    }
    p.fireCooldown = 1 / Math.max(0.1, effective.fireRate);
    emit({
      type: 'sfx',
      sfx: state.tick % 2 === 0 ? 'PlayerGunA' : 'PlayerGunB',
      pos: { ...p.pos },
    });
  } else {
    // Priority 4: Standard Main Gun
    emission = 'PlayerEmission';
    const dmg = effective.bulletDamage;
    for (let i = 0; i < mainBarrels.length; i++) {
      spawnBarrelBullet(
        state,
        p.pos,
        p.aimAngle,
        mainBarrels[i],
        'player_normal',
        emission,
        dmg,
        bulletSpeed,
        effective.fireRange,
        BULLET_RADII.playerBullet,
        COMBAT_CONSTANTS.homingPowerNormal,
      );
      emittedCount++;
    }
    p.fireCooldown = 1 / Math.max(0.1, effective.fireRate);
    emit({
      type: 'sfx',
      sfx: state.tick % 2 === 0 ? 'PlayerGunA' : 'PlayerGunB',
      pos: { ...p.pos },
    });
  }

  if (!state.achievements.UseGun) {
    state.achievements.UseGun = true;
    emit({ type: 'achievement_unlocked', achievementId: 'UseGun' });
  }

  emit({
    type: 'player_fired',
    emission,
    pos: { ...p.pos },
    angle: p.aimAngle,
    bulletCount: emittedCount,
  });

  return { isActivelyFiring: true, firedThisTick: true, emission };
}

/**
 * Step all active projectiles at 50 Hz:
 * - Applies framerate-invariant homing `alpha = computeHomingAlpha50Hz(power)` within cone
 *   (16 deg normal/rage, 45 deg supershot/ally; Primordial has homingPower = 0).
 * - Applies `state.slowMoTimeScale` to enemy projectiles.
 * - Sweeps bullets against `Block` / `BlockAlways` walls (flying freely over `BlockNotBullet`!).
 */
export function stepBullets(
  state: SimState,
  dt: number,
  scene: WorldSceneDef | undefined,
): void {
  const obstacles = scene?.obstacles ?? [];
  const destroyedIds = buildDestroyedIdSet(state.destructibles);
  const filterCtx = { openedDoors: state.openedDoors, destroyedIds };
  const bounds = scene?.bounds;

  const remaining: BulletEntity[] = [];

  for (let i = 0; i < state.bullets.length; i++) {
    const b = state.bullets[i];
    const dtEff = b.fromPlayer ? dt : dt * state.slowMoTimeScale;

    // 50 Hz framerate-invariant homing steering for eligible player bullets.
    if (b.fromPlayer && b.homingPower > 0) {
      const coneDeg =
        b.kind === 'player_supershot' ||
        b.kind === 'player_supershot_extra' ||
        b.kind === 'player_ally'
          ? COMBAT_CONSTANTS.supershotHomingConeDeg
          : COMBAT_CONSTANTS.mainBulletHomingMaxAngleDeg;

      const remainingRange = Math.max(
        COMBAT_CONSTANTS.mainBulletHomingRadiusBonus,
        b.maxRange - b.distanceTraveled + COMBAT_CONSTANTS.mainBulletHomingRadiusBonus,
      );

      const target = findNearestHostileInCone(
        state,
        b.pos,
        b.angle,
        remainingRange,
        coneDeg * DEG_TO_RAD,
      );

      if (target) {
        const speed = Math.hypot(b.vel.x, b.vel.y);
        const alpha = computeHomingAlpha50Hz(b.homingPower);
        const diff = wrapAngleRad(target.angle - b.angle);
        b.angle = wrapAngleRad(b.angle + diff * alpha);
        b.vel.x = Math.cos(b.angle) * speed;
        b.vel.y = Math.sin(b.angle) * speed;
      }
    }

    const dx = b.vel.x * dtEff;
    const dy = b.vel.y * dtEff;
    b.pos.x += dx;
    b.pos.y += dy;
    b.distanceTraveled += Math.hypot(dx, dy);
    b.age += dtEff;

    const maxAgeCap = b.fromPlayer
      ? b.maxAge
      : Math.min(b.maxAge, COMBAT_CONSTANTS.enemyBulletLifespanMax);

    if (b.age >= maxAgeCap || (b.maxRange > 0 && b.distanceTraveled >= b.maxRange)) {
      continue;
    }

    // Despawn if well outside scene bounds.
    if (bounds) {
      const pad = 4.0;
      if (
        b.pos.x < bounds.x - pad ||
        b.pos.x > bounds.x + bounds.w + pad ||
        b.pos.y < bounds.y - pad ||
        b.pos.y > bounds.y + bounds.h + pad
      ) {
        continue;
      }
    }

    // Swept wall collision (respects Block & BlockAlways; ignores BlockNotBullet, Water, Hole, Bridge!).
    if (obstacles.length > 0) {
      const hitWall = sweepBulletVsObstacles(b.prevPos, b.pos, b.radius, obstacles, filterCtx);
      if (hitWall !== null) {
        continue;
      }
    }

    remaining.push(b);
  }

  state.bullets = remaining;
}
