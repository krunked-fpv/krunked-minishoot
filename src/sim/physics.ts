/**
 * 50 Hz Ship Physics, 3 Movement Profiles, Dash, Boost, Hover, Springboards & Visual Polish
 *
 * Exact retail movement equations:
 * - vel = lerp(vel, targetVel, accel * speedCoef * dt)
 * - vel *= max(0, 1 - drag * dt)   (Box2D linear drag)
 * - Profiles: baseMove (8..10, accel 9.0, dash 30.0, drag 1.0),
 *             boostMove (18..22, accel 2.2, dash 28.0, drag 0.8),
 *             waterMove (14.0, accel 1.5, dash 7.0, drag 0.0)
 * - Dash: 0.35s duration, 0.45s cooldown, 0 energy cost
 * - Boost: boostHoldTime 0.10s (0.05s pre-Dash)
 * - Ship polish: 7-frame lean (-3..+3) & 5-frame dash barrel-roll (0..4)
 */

import {
  CAMERA_JUICE_CONSTANTS,
  COMBAT_CONSTANTS,
  ENERGY_CONSTANTS,
  MOVEMENT_CONSTANTS,
  MOVEMENT_PROFILES,
  SHIP_VISUAL_CONSTANTS,
  type GameOptions,
  type InputFrame,
  type MovementProfileId,
  type MovementProfileSpec,
  type SimEvent,
  type SimState,
  type WorldSceneDef,
} from '../contracts';
import {
  buildDestroyedIdSet,
  moveAndCollidePlayer,
  probeSurface,
} from './collision';
import { getBoostEnergyCostPerSec, hasModuleEquipped } from './modules';
import { computeEffectiveStats } from './stats';

const RAD_TO_DEG = 180 / Math.PI;

/** Wrap any angle in radians into (-PI, PI]. */
export function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Compute exact 7-frame ship lean index in [-3, +3]:
 * - Non-shooting: driven by angular velocity thresholds `DeltaAngleStep = [1.5, 2.5, 5.0]` deg/tick.
 * - Shooting: driven by lateral strafe `-dot(vel, shipUp)` against `StrafeMagnitude = [2.0, 4.0, 9.0]` u/s.
 */
export function computeShipLeanFrame(
  angle: number,
  prevAngle: number,
  velX: number,
  velY: number,
  isShooting: boolean,
): number {
  if (!isShooting) {
    const deltaDeg = wrapAngle(angle - prevAngle) * RAD_TO_DEG;
    const absDeg = Math.abs(deltaDeg);
    const [s1, s2, s3] = SHIP_VISUAL_CONSTANTS.deltaAngleStep;
    const mag = absDeg >= s3 ? 3 : absDeg >= s2 ? 2 : absDeg >= s1 ? 1 : 0;
    return mag === 0 ? 0 : deltaDeg > 0 ? mag : -mag;
  }

  // shipUp is the perpendicular left vector (-sin(angle), cos(angle)) for facing (cos(angle), sin(angle)).
  const shipUpX = -Math.sin(angle);
  const shipUpY = Math.cos(angle);
  const strafe = -(velX * shipUpX + velY * shipUpY);
  const absStrafe = Math.abs(strafe);
  const [m1, m2, m3] = SHIP_VISUAL_CONSTANTS.strafeMagnitudeStep;
  const mag = absStrafe >= m3 ? 3 : absStrafe >= m2 ? 2 : absStrafe >= m1 ? 1 : 0;
  return mag === 0 ? 0 : strafe > 0 ? mag : -mag;
}

/**
 * Compute exact 5-frame dash barrel roll index in [0, 4] across the 0.35s dash duration.
 */
export function computeDashRollFrame(dashTimer: number): number {
  if (dashTimer <= 0) return 0;
  const progress = Math.max(
    0,
    Math.min(0.9999, 1 - dashTimer / MOVEMENT_CONSTANTS.dashDuration),
  );
  return Math.min(
    SHIP_VISUAL_CONSTANTS.dashBarrelRollFrames - 1,
    Math.floor(progress * SHIP_VISUAL_CONSTANTS.dashBarrelRollFrames),
  );
}

/** Resolve active movement profile (`baseMove`, `boostMove`, `waterMove`). */
export function selectMovementProfile(
  isBoosting: boolean,
  isHoveringWater: boolean,
): MovementProfileSpec {
  const id: MovementProfileId = isBoosting
    ? 'boostMove'
    : isHoveringWater
      ? 'waterMove'
      : 'baseMove';
  return MOVEMENT_PROFILES[id];
}

/**
 * Step player kinematics, boost, dash, hover, springboards, collision, hazard respawn,
 * rotation, and visual lean/roll frames for one fixed 50 Hz tick.
 */
export function stepPlayerPhysics(
  state: SimState,
  input: InputFrame,
  options: GameOptions,
  dt: number,
  scene: WorldSceneDef | undefined,
  emit: (ev: SimEvent) => void,
  isActivelyFiring = false,
): void {
  const p = state.player;
  const effective = computeEffectiveStats(p);
  const obstacles = scene?.obstacles ?? [];
  const springboards = scene?.springboards ?? [];
  const destroyedIds = buildDestroyedIdSet(state.destructibles);
  const filterCtx = { openedDoors: state.openedDoors, destroyedIds };

  // Decrement movement timers.
  const prevDashTimer = p.dashTimer;
  if (p.dashTimer > 0) {
    p.dashTimer = Math.max(0, p.dashTimer - dt);
  }
  if (p.dashCooldownTimer > 0) {
    p.dashCooldownTimer = Math.max(0, p.dashCooldownTimer - dt);
  }
  if (p.springboardLandTimer > 0) {
    p.springboardLandTimer = Math.max(0, p.springboardLandTimer - dt);
  }
  if (p.springboardTimer > 0) {
    p.springboardTimer = Math.max(0, p.springboardTimer - dt);
    if (p.springboardTimer === 0) {
      p.springboardLandTimer = MOVEMENT_CONSTANTS.springboardJumpLandDuration;
      p.springboardBoosted = false;
      emit({ type: 'sfx', sfx: 'JumpLand', pos: { ...p.pos } });
    }
  }

  // Probe surface BEFORE movement to detect hover/water/springboards.
  const preSurface = probeSurface(p.pos, obstacles, springboards, filterCtx);
  const onWaterSurface = (preSurface.inWater || preSurface.inWaterDeep) && !preSurface.onBridge;
  p.isHoveringWater = p.skills.Hover && onWaterSurface && p.springboardTimer <= 0;

  // Normalize movement input vector (magnitude clamped to [0, 1]).
  let moveX = Number.isFinite(input.moveX) ? input.moveX : 0;
  let moveY = Number.isFinite(input.moveY) ? input.moveY : 0;
  const rawMoveMag = Math.hypot(moveX, moveY);
  if (rawMoveMag > 1) {
    moveX /= rawMoveMag;
    moveY /= rawMoveMag;
  }
  const hasMoveInput = rawMoveMag > 0.05;

  // Boost hold detection (`boostHoldTime = 0.10s`, or `0.05s` pre-Dash).
  const wasBoosting = p.isBoosting;
  const holdThreshold = p.skills.Dash
    ? MOVEMENT_CONSTANTS.boostHoldTime
    : MOVEMENT_CONSTANTS.boostHoldTimePreDash;

  if (p.skills.Boost && input.boostHeld && p.dashTimer <= 0 && p.springboardTimer <= 0) {
    p.boostHoldTimer += dt;
    const hasEnergy = options.infiniteEnergy || p.energy > 0;
    if ((p.isBoosting || p.boostHoldTimer >= holdThreshold) && hasEnergy) {
      p.isBoosting = true;
      if (!options.infiniteEnergy) {
        const drain = getBoostEnergyCostPerSec(p) * dt;
        p.energy = Math.max(0, p.energy - drain);
        p.energyReloadDelayTimer = ENERGY_CONSTANTS.reloadDelay;
        if (p.energy <= 0) {
          p.isBoosting = false;
          emit({ type: 'sfx', sfx: 'EnergyEmpty', pos: { ...p.pos } });
        }
      }
    } else {
      p.isBoosting = false;
    }
  } else {
    p.boostHoldTimer = 0;
    p.isBoosting = false;
  }

  if (p.isBoosting && !wasBoosting) {
    emit({ type: 'sfx', sfx: 'BoostStart', pos: { ...p.pos } });
  }

  // Select active movement profile.
  const profile = selectMovementProfile(p.isBoosting, p.isHoveringWater);
  p.activeProfile = profile.id;

  // Trigger Dash (0.35s dur, 0.45s cd, 0 energy cost).
  let justDashed = false;
  if (
    input.dashPressed &&
    p.skills.Dash &&
    p.dashCooldownTimer <= 0 &&
    p.dashTimer <= 0 &&
    p.springboardTimer <= 0
  ) {
    justDashed = true;
    p.dashTimer = MOVEMENT_CONSTANTS.dashDuration;
    p.dashCooldownTimer = MOVEMENT_CONSTANTS.dashCooldown;
    p.isBoosting = false;

    const dashDirX = hasMoveInput ? moveX / Math.min(1, rawMoveMag) : Math.cos(p.angle);
    const dashDirY = hasMoveInput ? moveY / Math.min(1, rawMoveMag) : Math.sin(p.angle);

    if (profile.id === 'waterMove') {
      // Hover/Surf dash adds crisp impulse on top of water glide speed.
      const nextVx = p.vel.x + dashDirX * profile.dashForce;
      const nextVy = p.vel.y + dashDirY * profile.dashForce;
      const speed = Math.hypot(nextVx, nextVy);
      const cap = MOVEMENT_PROFILES.waterMove.speedMax + profile.dashForce;
      if (speed > cap && speed > 1e-6) {
        p.vel.x = (nextVx / speed) * cap;
        p.vel.y = (nextVy / speed) * cap;
      } else {
        p.vel.x = nextVx;
        p.vel.y = nextVy;
      }
    } else {
      p.vel.x = dashDirX * profile.dashForce;
      p.vel.y = dashDirY * profile.dashForce;
    }

    const spiritDash = hasModuleEquipped(p, 'SpiritDash');
    emit({ type: 'player_dashed', pos: { ...p.pos }, spiritDash });
    emit({
      type: 'sfx',
      sfx: spiritDash ? 'PlayerDashSpirit' : 'PlayerDashRoll',
      pos: { ...p.pos },
    });
    emit({ type: 'sfx', sfx: 'PlayerDashSwoosh', pos: { ...p.pos } });
    emit({
      type: 'camera_zoom_punch',
      deltaOrtho: CAMERA_JUICE_CONSTANTS.zoomPunches.Dash.deltaOrtho,
      duration: CAMERA_JUICE_CONSTANTS.zoomPunches.Dash.duration,
    });
    emit({
      type: 'rumble',
      spec: { durationMs: 65, strongMagnitude: 0.25, weakMagnitude: 0.45 },
    });
  }

  // Trigger Springboard launch when crossing pad while grounded.
  if (
    p.springboardTimer <= 0 &&
    p.springboardLandTimer <= 0 &&
    preSurface.springboard !== null &&
    (!preSurface.springboard.requiresBoost || p.isBoosting)
  ) {
    const sb = preSurface.springboard;
    const boosted = p.isBoosting;
    const jumpForce = boosted
      ? MOVEMENT_CONSTANTS.springboardJumpForceBoost
      : MOVEMENT_CONSTANTS.springboardJumpForce;
    const jumpDur = boosted
      ? MOVEMENT_CONSTANTS.springboardJumpOffBoostDuration
      : MOVEMENT_CONSTANTS.springboardJumpOffDuration;

    const dirLen = Math.hypot(sb.dir.x, sb.dir.y);
    const dx = dirLen > 1e-6 ? sb.dir.x / dirLen : Math.cos(p.angle);
    const dy = dirLen > 1e-6 ? sb.dir.y / dirLen : Math.sin(p.angle);
    const currentAlong = Math.max(0, p.vel.x * dx + p.vel.y * dy);
    const launchSpeed = Math.max(jumpForce + 4.0, currentAlong + jumpForce);

    p.vel.x = dx * launchSpeed;
    p.vel.y = dy * launchSpeed;
    p.springboardTimer = jumpDur;
    p.springboardBoosted = boosted;
    p.dashTimer = 0;
    emit({ type: 'sfx', sfx: 'JumpOff', pos: { ...p.pos } });
  }

  // Slow-move focus modifier (0.5x when holding slowMove outside Boost/Dash).
  p.isSlowMoving = input.slowMoveHeld && !p.isBoosting && p.dashTimer <= 0 && p.springboardTimer <= 0;
  const speedCoef = p.isSlowMoving ? MOVEMENT_CONSTANTS.slowMoveFactor : 1.0;

  // Target speed from profile + spendable MoveSpeed / BoostSpeed stats.
  let maxSpeed: number;
  if (profile.id === 'boostMove') {
    maxSpeed = effective.boostSpeed;
  } else if (profile.id === 'waterMove') {
    maxSpeed = MOVEMENT_PROFILES.waterMove.speedMax;
  } else {
    maxSpeed = effective.moveSpeed;
  }

  // Compute target velocity.
  let targetVx = moveX * maxSpeed * speedCoef;
  let targetVy = moveY * maxSpeed * speedCoef;
  if (p.isBoosting && !hasMoveInput) {
    targetVx = Math.cos(p.angle) * maxSpeed;
    targetVy = Math.sin(p.angle) * maxSpeed;
  }

  // Apply 50 Hz acceleration lerp + Box2D linear drag.
  if (p.springboardTimer > 0) {
    // Airborne launch: preserve jump momentum with subtle air drift control.
    const airLerp = Math.min(1, 0.8 * dt);
    p.vel.x += (targetVx - p.vel.x) * airLerp;
    p.vel.y += (targetVy - p.vel.y) * airLerp;
  } else if (justDashed) {
    // Preserve full peak dashForce impulse on initiation tick; apply linear drag only.
    const dragFactor = Math.max(0, 1 - profile.drag * dt);
    p.vel.x *= dragFactor;
    p.vel.y *= dragFactor;
  } else if (p.dashTimer > 0 || prevDashTimer > 0) {
    // Active dash deceleration: gently bleed impulse while honoring drag.
    const dashLerp = Math.min(1, profile.accel * 0.25 * dt);
    p.vel.x += (targetVx - p.vel.x) * dashLerp;
    p.vel.y += (targetVy - p.vel.y) * dashLerp;
    const dragFactor = Math.max(0, 1 - profile.drag * dt);
    p.vel.x *= dragFactor;
    p.vel.y *= dragFactor;
  } else {
    // Exact retail formula: vel = lerp(vel, targetVel, accel * speedCoef * dt), then linear drag.
    const lerpAlpha = Math.min(1, profile.accel * speedCoef * dt);
    p.vel.x += (targetVx - p.vel.x) * lerpAlpha;
    p.vel.y += (targetVy - p.vel.y) * lerpAlpha;
    const dragFactor = Math.max(0, 1 - profile.drag * dt);
    p.vel.x *= dragFactor;
    p.vel.y *= dragFactor;
  }

  // Snap microscopic residual drag velocities cleanly to 0 for determinism.
  if (!hasMoveInput && !p.isBoosting && p.dashTimer <= 0 && p.springboardTimer <= 0) {
    if (p.vel.x * p.vel.x + p.vel.y * p.vel.y < 1e-6) {
      p.vel.x = 0;
      p.vel.y = 0;
    }
  }

  // Substepped swept capsule-vs-AABB collision with smooth wall-sliding & corner nudge.
  const moved = moveAndCollidePlayer(p.pos, p.vel, p.angle, dt, obstacles, {
    isDashing: p.dashTimer > 0,
    isAirborne: p.springboardTimer > 0,
    openedDoors: state.openedDoors,
    destroyedIds,
    sceneBounds: scene?.bounds,
    desiredMoveDir: hasMoveInput ? { x: moveX, y: moveY } : undefined,
  });
  p.pos.x = moved.pos.x;
  p.pos.y = moved.pos.y;
  p.vel.x = moved.vel.x;
  p.vel.y = moved.vel.y;

  // Post-move surface check: update lastSafePos or trigger FallInWater / Hole respawn.
  const postSurface = probeSurface(p.pos, obstacles, springboards, filterCtx);
  const postOnWater = (postSurface.inWater || postSurface.inWaterDeep) && !postSurface.onBridge;
  p.isHoveringWater = p.skills.Hover && postOnWater && p.springboardTimer <= 0;
  if (p.isHoveringWater && !p.isBoosting) {
    p.activeProfile = 'waterMove';
  }

  const isOnSafeGround =
    p.springboardTimer <= 0 &&
    (postSurface.onBridge ||
      (!postSurface.inWater && !postSurface.inWaterDeep && !postSurface.inHole));

  if (isOnSafeGround) {
    p.lastSafePos.x = p.pos.x;
    p.lastSafePos.y = p.pos.y;
  } else if (p.springboardTimer <= 0 && p.dashTimer <= 0 && !postSurface.onBridge) {
    const fellInWater =
      (postSurface.centerInWater || postSurface.centerInWaterDeep) && !p.skills.Hover;
    const fellInHole = postSurface.centerInHole;

    if (fellInWater || fellInHole) {
      if (fellInWater && !state.achievements.FallInWater) {
        state.achievements.FallInWater = true;
        emit({ type: 'achievement_unlocked', achievementId: 'FallInWater' });
      }

      // Respawn at lastSafePos with 1 quarter-heart damage (unless invincibility enabled).
      p.pos.x = p.lastSafePos.x;
      p.pos.y = p.lastSafePos.y;
      p.prevPos.x = p.lastSafePos.x;
      p.prevPos.y = p.lastSafePos.y;
      p.vel.x = 0;
      p.vel.y = 0;
      p.isBoosting = false;

      emit({ type: 'sfx', sfx: 'WaterSplash', pos: { ...p.pos } });

      if (!options.invincibility) {
        const damageQuarters = 1;
        p.hpQuarters = Math.max(0, p.hpQuarters - damageQuarters);
        p.invulnTimer = COMBAT_CONSTANTS.playerInvulnDuration;
        p.hitFlashTimer = 0.25;
        if (state.arena.active) {
          state.arena.tookDamageThisStage = true;
        }
        const lethal = p.hpQuarters <= 0;
        emit({
          type: 'player_damaged',
          amount: damageQuarters,
          remainingQuarters: p.hpQuarters,
          lethal,
        });
        emit({
          type: 'camera_shake',
          strength: CAMERA_JUICE_CONSTANTS.playerShake.strength * 0.6,
          duration: CAMERA_JUICE_CONSTANTS.playerShake.duration * 0.7,
        });
        if (lethal) {
          state.gameStats.playerDeaths += 1;
          state.mode = 'GameOver';
          emit({ type: 'sfx', sfx: 'PlayerDie', pos: { ...p.pos } });
        }
      }
    }
  }

  // Smooth ship rotation toward aim (when firing/explicit aiming) or movement heading (`rotateSpeed = 20.0`).
  const isNeutralKbDefaultAim =
    input.activeDevice === 'keyboard_mouse' &&
    !input.aimUsingPointer &&
    !input.fireHeld &&
    !input.supershotHeld &&
    input.aimX === 1 &&
    input.aimY === 0;
  const hasExplicitAim =
    input.aimUsingPointer ||
    (!isNeutralKbDefaultAim && Math.hypot(input.aimX, input.aimY) > 0.15);
  let desiredAngle = p.angle;
  if (isActivelyFiring || hasExplicitAim) {
    desiredAngle = p.aimAngle;
  } else if (hasMoveInput) {
    desiredAngle = Math.atan2(moveY, moveX);
  }

  const angleDiff = wrapAngle(desiredAngle - p.angle);
  const rotateAlpha = Math.min(1, MOVEMENT_CONSTANTS.rotateSpeed * dt);
  p.angle = wrapAngle(p.angle + angleDiff * rotateAlpha);

  // Compute exact 7-frame lean (-3..+3) and 5-frame dash barrel-roll (0..4).
  p.leanFrame = computeShipLeanFrame(
    p.angle,
    p.prevAngle,
    p.vel.x,
    p.vel.y,
    isActivelyFiring,
  );
  p.dashRollFrame = computeDashRollFrame(p.dashTimer);
}
