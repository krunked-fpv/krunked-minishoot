/**
 * Retail CameraManager — Smooth Follow, Forward Lookahead, Dynamic Zoom, 5 Zoom Punches & Shake
 *
 * Exact constants from `CAMERA_JUICE_CONSTANTS`:
 * - smoothFollow = 0.10
 * - offsetForwards = 2.4, smoothForwards = 2.0, velOnTime = 0.5
 * - orthoSize = 9.0 .. 13.5 (default 10.5), smoothZoom = 1.8
 * - 5 Zoom Punches:
 *     Bomb:         +1.5 / 0.6s
 *     Dash:         -0.15 / 0.4s
 *     Slow:         -2.0 / 10.05s
 *     Supershot:    -0.1 / 0.065s
 *     PreventDeath: -3.0 / 1.0s
 * - Deterministic damped screen shake scaled by `options.render.screenShake` without perturbing `rngState`.
 */

import {
  CAMERA_JUICE_CONSTANTS,
  MOVEMENT_PROFILES,
  type CameraRuntimeState,
  type GameOptions,
  type InputFrame,
  type SimEvent,
  type SimState,
  type Vec2,
  type WorldSceneDef,
} from '../contracts';

export type ZoomPunchKind = keyof typeof CAMERA_JUICE_CONSTANTS.zoomPunches;

export function createInitialCameraState(pos: Vec2): CameraRuntimeState {
  return {
    pos: { x: pos.x, y: pos.y },
    prevPos: { x: pos.x, y: pos.y },
    orthoSize: CAMERA_JUICE_CONSTANTS.orthoDefault,
    prevOrthoSize: CAMERA_JUICE_CONSTANTS.orthoDefault,
    forwardOffset: { x: 0, y: 0 },
    shakeOffset: { x: 0, y: 0 },
    shakeAngle: 0,
    shakeTimer: 0,
    shakeDuration: 0,
    shakeStrength: 0,
    shakeAngleStrength: 0,
    zoomPunchOffset: 0,
    zoomPunchTimer: 0,
  };
}

/** Trigger damped screen shake (preserves stronger active shake rather than downgrading). */
export function triggerCameraShake(
  camera: CameraRuntimeState,
  strength: number,
  duration: number,
  angleStrength = 0,
): void {
  if (strength <= 0 || duration <= 0) return;
  if (strength >= camera.shakeStrength || camera.shakeTimer <= 0) {
    camera.shakeStrength = strength;
    camera.shakeDuration = duration;
    camera.shakeTimer = duration;
    camera.shakeAngleStrength = angleStrength;
  } else {
    camera.shakeTimer = Math.max(camera.shakeTimer, duration);
    camera.shakeDuration = Math.max(camera.shakeDuration, camera.shakeTimer);
  }
}

/** Trigger an orthographic zoom punch spring impulse. */
export function triggerCameraZoomPunch(
  camera: CameraRuntimeState,
  deltaOrtho: number,
  duration: number,
): void {
  if (duration <= 0) return;
  // Recover un-punched base ortho before replacing the active punch offset.
  const baseOrtho = camera.orthoSize - camera.zoomPunchOffset;
  camera.zoomPunchOffset = deltaOrtho;
  camera.zoomPunchTimer = duration;
  camera.orthoSize = Math.max(6.0, Math.min(16.0, baseOrtho + camera.zoomPunchOffset));
}

/** Trigger one of the 5 canonical retail zoom punches by name. */
export function triggerNamedZoomPunch(
  camera: CameraRuntimeState,
  kind: ZoomPunchKind,
): void {
  const spec = CAMERA_JUICE_CONSTANTS.zoomPunches[kind];
  triggerCameraZoomPunch(camera, spec.deltaOrtho, spec.duration);
}

/** Apply all `camera_shake` and `camera_zoom_punch` events emitted during the current tick. */
export function applyCameraEvents(
  camera: CameraRuntimeState,
  events: readonly SimEvent[],
): void {
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.type === 'camera_shake') {
      triggerCameraShake(camera, ev.strength, ev.duration, ev.angleStrength ?? 0);
    } else if (ev.type === 'camera_zoom_punch') {
      triggerCameraZoomPunch(camera, ev.deltaOrtho, ev.duration);
    }
  }
}

/**
 * Step camera follow, forward aim/velocity lookahead, speed-reactive orthographic zoom,
 * zoom punch spring-back, and deterministic damped screen shake.
 */
export function stepCamera(
  state: SimState,
  input: InputFrame,
  options: GameOptions,
  dt: number,
  scene?: WorldSceneDef,
): void {
  const cam = state.camera;
  const p = state.player;

  cam.prevPos.x = cam.pos.x;
  cam.prevPos.y = cam.pos.y;
  cam.prevOrthoSize = cam.orthoSize;

  // 1. Forward lookahead (`offsetForwards = 2.4`, `smoothForwards = 2.0`, `velOnTime = 0.5`).
  const maxOffset = CAMERA_JUICE_CONSTANTS.offsetForwards;
  const velLeadX = p.vel.x * CAMERA_JUICE_CONSTANTS.velOnTime;
  const velLeadY = p.vel.y * CAMERA_JUICE_CONSTANTS.velOnTime;
  const velLeadMag = Math.hypot(velLeadX, velLeadY);
  const clampedVelX = velLeadMag > maxOffset ? (velLeadX / velLeadMag) * maxOffset : velLeadX;
  const clampedVelY = velLeadMag > maxOffset ? (velLeadY / velLeadMag) * maxOffset : velLeadY;

  const hasExplicitAim =
    input.aimUsingPointer ||
    input.fireHeld ||
    input.supershotHeld ||
    Math.hypot(input.aimX, input.aimY) > 0.15;

  let targetFwdX: number;
  let targetFwdY: number;
  if (hasExplicitAim) {
    const aimX = Math.cos(p.aimAngle) * maxOffset;
    const aimY = Math.sin(p.aimAngle) * maxOffset;
    targetFwdX = aimX * 0.65 + clampedVelX * 0.35;
    targetFwdY = aimY * 0.65 + clampedVelY * 0.35;
  } else {
    targetFwdX = clampedVelX;
    targetFwdY = clampedVelY;
  }

  const fwdMag = Math.hypot(targetFwdX, targetFwdY);
  if (fwdMag > maxOffset) {
    targetFwdX = (targetFwdX / fwdMag) * maxOffset;
    targetFwdY = (targetFwdY / fwdMag) * maxOffset;
  }

  const fwdAlpha = 1 - Math.exp(-CAMERA_JUICE_CONSTANTS.smoothForwards * dt);
  cam.forwardOffset.x += (targetFwdX - cam.forwardOffset.x) * fwdAlpha;
  cam.forwardOffset.y += (targetFwdY - cam.forwardOffset.y) * fwdAlpha;

  // 2. Smooth follow (`smoothFollow = 0.10`) with subtle BossCameraManager framing.
  let targetX = p.pos.x + cam.forwardOffset.x;
  let targetY = p.pos.y + cam.forwardOffset.y;

  const boss = state.activeBoss;
  const hasLiveBoss = Boolean(boss && !boss.defeated);
  if (hasLiveBoss && boss) {
    targetX = targetX * 0.75 + boss.pos.x * 0.25;
    targetY = targetY * 0.75 + boss.pos.y * 0.25;
  }

  const followAlpha = 1 - Math.exp(-dt / Math.max(0.01, CAMERA_JUICE_CONSTANTS.smoothFollow));
  cam.pos.x += (targetX - cam.pos.x) * followAlpha;
  cam.pos.y += (targetY - cam.pos.y) * followAlpha;

  // Gently keep camera within oversized scene bounds if bounds are wider than viewport.
  if (scene) {
    const sb = scene.bounds;
    const marginX = Math.min(sb.w * 0.45, cam.orthoSize * 0.9);
    const marginY = Math.min(sb.h * 0.45, cam.orthoSize * 0.55);
    const minX = sb.x + marginX;
    const maxX = sb.x + sb.w - marginX;
    const minY = sb.y + marginY;
    const maxY = sb.y + sb.h - marginY;
    if (minX <= maxX) {
      cam.pos.x = Math.max(minX, Math.min(maxX, cam.pos.x));
    }
    if (minY <= maxY) {
      cam.pos.y = Math.max(minY, Math.min(maxY, cam.pos.y));
    }
  }

  // 3. Speed-reactive orthographic zoom (`9.0 .. 13.5`, `smoothZoom = 1.8`) + zoom punch spring-back.
  const prevPunch = cam.zoomPunchOffset;
  let baseOrtho = Math.max(
    CAMERA_JUICE_CONSTANTS.orthoMin,
    Math.min(CAMERA_JUICE_CONSTANTS.orthoMax, cam.orthoSize - prevPunch),
  );

  const speed = Math.hypot(p.vel.x, p.vel.y);
  const speedRatio = Math.max(0, Math.min(1, speed / MOVEMENT_PROFILES.boostMove.speedMax));
  let targetOrtho =
    CAMERA_JUICE_CONSTANTS.orthoMin +
    (CAMERA_JUICE_CONSTANTS.orthoMax - CAMERA_JUICE_CONSTANTS.orthoMin) *
      (0.2 + 0.8 * speedRatio);

  if (p.isSlowMoving) {
    targetOrtho = CAMERA_JUICE_CONSTANTS.orthoMin;
  }
  if (hasLiveBoss) {
    targetOrtho = Math.max(targetOrtho, 12.2);
  }
  targetOrtho = Math.max(
    CAMERA_JUICE_CONSTANTS.orthoMin,
    Math.min(CAMERA_JUICE_CONSTANTS.orthoMax, targetOrtho),
  );

  const zoomAlpha = 1 - Math.exp(-CAMERA_JUICE_CONSTANTS.smoothZoom * dt);
  baseOrtho += (targetOrtho - baseOrtho) * zoomAlpha;

  if (cam.zoomPunchTimer > 0) {
    const prevTimer = cam.zoomPunchTimer;
    cam.zoomPunchTimer = Math.max(0, cam.zoomPunchTimer - dt);
    if (cam.zoomPunchTimer <= 0 || prevTimer <= 0) {
      cam.zoomPunchOffset = 0;
    } else {
      // Smooth spring-back toward zero over the remaining punch duration.
      cam.zoomPunchOffset *= cam.zoomPunchTimer / prevTimer;
    }
  } else {
    cam.zoomPunchOffset = 0;
  }

  cam.orthoSize = Math.max(6.0, Math.min(16.0, baseOrtho + cam.zoomPunchOffset));

  // 4. Deterministic damped screen shake (purely trig-derived from tick/timer, never mutating rngState!).
  if (cam.shakeTimer > 0) {
    cam.shakeTimer = Math.max(0, cam.shakeTimer - dt);
    const ratio = cam.shakeDuration > 0 ? cam.shakeTimer / cam.shakeDuration : 0;
    const shakeScale = Math.max(0, Math.min(1, options.render.screenShake));
    const mag = cam.shakeStrength * ratio * ratio * shakeScale;
    const phase = state.tick * 1.61803398875;
    cam.shakeOffset.x = Math.sin(phase * 11.3) * mag;
    cam.shakeOffset.y = Math.cos(phase * 17.7) * mag;
    cam.shakeAngle = Math.sin(phase * 7.1) * cam.shakeAngleStrength * ratio * shakeScale;

    if (cam.shakeTimer <= 0) {
      cam.shakeStrength = 0;
      cam.shakeDuration = 0;
      cam.shakeAngleStrength = 0;
      cam.shakeOffset.x = 0;
      cam.shakeOffset.y = 0;
      cam.shakeAngle = 0;
    }
  } else {
    cam.shakeOffset.x = 0;
    cam.shakeOffset.y = 0;
    cam.shakeAngle = 0;
  }
}
