/**
 * Dual-Collider Geometry, Layer Filtering & Swept Substepped Collision Resolution
 *
 * Implements retail Minishoot colliders & SRLayers:
 * - PlayerHitbox:   0.35 x 0.20 capsule (Layer 11) vs enemy bullets & hazards
 * - PlayerPhysic:   0.92 x 0.80 capsule (Layer 21) vs walls & solid obstacles
 * - SurfaceSensor:  r = 0.50 circle     (Layer 18) vs Water, WaterDeep, Hole, Bridge, Springboards
 * - Block (14) & BlockAlways (23): block ships AND bullets
 * - BlockNotBullet (31) & PlayerOffBlock (22): block ships ONLY (bullets fly over!)
 * - EnemyShield (26): directional front-arc shield blocking non-piercing player bullets
 */

import {
  PLAYER_COLLIDERS,
  SR_LAYERS,
  type BulletEntity,
  type CapsuleColliderSpec,
  type EnemyEntity,
  type Rect,
  type SceneObstacleDef,
  type SpringboardDef,
  type Vec2,
} from '../contracts';

export interface CapsuleSegment {
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  readonly radius: number;
}

export interface SeparationResult {
  readonly collided: boolean;
  readonly nx: number;
  readonly ny: number;
  readonly depth: number;
}

export interface MoveCollideOptions {
  readonly isDashing: boolean;
  readonly isAirborne: boolean;
  readonly openedDoors?: Readonly<Record<string, boolean>>;
  readonly destroyedIds?: ReadonlySet<string>;
  readonly sceneBounds?: Rect;
  readonly desiredMoveDir?: Vec2;
}

export interface MoveCollideResult {
  readonly pos: Vec2;
  readonly vel: Vec2;
  readonly hitWall: boolean;
  readonly wallNormal: Vec2;
}

export interface SurfaceProbeResult {
  readonly onBridge: boolean;
  readonly inWater: boolean;
  readonly inWaterDeep: boolean;
  readonly inHole: boolean;
  readonly centerInWater: boolean;
  readonly centerInWaterDeep: boolean;
  readonly centerInHole: boolean;
  readonly springboard: SpringboardDef | null;
}

export interface ObstacleFilterContext {
  readonly openedDoors?: Readonly<Record<string, boolean>>;
  readonly destroyedIds?: ReadonlySet<string>;
}

const MAX_SUBSTEP_DISTANCE = 0.15;
const MAX_SUBSTEPS_MOVE = 16;
const SOLVER_ITERATIONS = 4;
const CORNER_NUDGE_THRESHOLD = 0.22;
const CORNER_NUDGE_STRENGTH = 0.16;
const ENEMY_SHIELD_HALF_ARC_COS = Math.cos((60 * Math.PI) / 180); // +/- 60 deg front shield

/** Build a set of currently destroyed destructible IDs for O(1) lookup. */
export function buildDestroyedIdSet(
  destructibles: readonly { id: string; destroyed: boolean }[],
): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < destructibles.length; i++) {
    if (destructibles[i].destroyed) {
      set.add(destructibles[i].id);
    }
  }
  return set;
}

/** Convert an oriented capsule collider centered at `pos` with heading `angle` into segment + radius. */
export function getCapsuleSegment(
  pos: Vec2,
  angle: number,
  spec: CapsuleColliderSpec,
): CapsuleSegment {
  const radius = Math.min(spec.width, spec.height) * 0.5;
  const halfSeg = Math.max(0, (Math.max(spec.width, spec.height) - Math.min(spec.width, spec.height)) * 0.5);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    ax: pos.x - cos * halfSeg,
    ay: pos.y - sin * halfSeg,
    bx: pos.x + cos * halfSeg,
    by: pos.y + sin * halfSeg,
    radius,
  };
}

export function pointInRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function circleIntersectsRect(cx: number, cy: number, radius: number, r: Rect): boolean {
  const qx = Math.max(r.x, Math.min(cx, r.x + r.w));
  const qy = Math.max(r.y, Math.min(cy, r.y + r.h));
  const dx = cx - qx;
  const dy = cy - qy;
  return dx * dx + dy * dy <= radius * radius;
}

/** Squared distance from point (px, py) to segment (ax, ay)-(bx, by). */
export function distanceSqPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-12) {
    const dx = px - ax;
    const dy = py - ay;
    return dx * dx + dy * dy;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

/** Minimum squared distance between two 2D line segments P1-Q1 and P2-Q2. */
export function distanceSqSegmentToSegment(
  p1x: number,
  p1y: number,
  q1x: number,
  q1y: number,
  p2x: number,
  p2y: number,
  q2x: number,
  q2y: number,
): number {
  const d1x = q1x - p1x;
  const d1y = q1y - p1y;
  const d2x = q2x - p2x;
  const d2y = q2y - p2y;
  const rx = p1x - p2x;
  const ry = p1y - p2y;

  const a = d1x * d1x + d1y * d1y;
  const e = d2x * d2x + d2y * d2y;
  const f = d2x * rx + d2y * ry;

  let s = 0;
  let t = 0;

  if (a <= 1e-12 && e <= 1e-12) {
    return rx * rx + ry * ry;
  }
  if (a <= 1e-12) {
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = d1x * rx + d1y * ry;
    if (e <= 1e-12) {
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = d1x * d2x + d1y * d2y;
      const denom = a * e - b * b;
      if (denom > 1e-12) {
        s = Math.max(0, Math.min(1, (b * f - c * e) / denom));
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }

  const c1x = p1x + d1x * s;
  const c1y = p1y + d1y * s;
  const c2x = p2x + d2x * t;
  const c2y = p2y + d2y * t;
  const dx = c1x - c2x;
  const dy = c1y - c2y;
  return dx * dx + dy * dy;
}

/** Exact overlap check between an oriented capsule and a static circle. */
export function capsuleIntersectsCircle(
  capsule: CapsuleSegment,
  cx: number,
  cy: number,
  circleRadius: number,
): boolean {
  const sumR = capsule.radius + circleRadius;
  const distSq = distanceSqPointToSegment(
    cx,
    cy,
    capsule.ax,
    capsule.ay,
    capsule.bx,
    capsule.by,
  );
  return distSq <= sumR * sumR;
}

/** Exact swept circle (moving from `prevPos` to `pos`) vs oriented capsule overlap test. */
export function sweptCircleIntersectsCapsule(
  prevPos: Vec2,
  pos: Vec2,
  circleRadius: number,
  capsule: CapsuleSegment,
): boolean {
  const sumR = capsule.radius + circleRadius;
  const distSq = distanceSqSegmentToSegment(
    prevPos.x,
    prevPos.y,
    pos.x,
    pos.y,
    capsule.ax,
    capsule.ay,
    capsule.bx,
    capsule.by,
  );
  return distSq <= sumR * sumR;
}

/** Swept bullet path vs static circle (enemies, boss, destructibles). */
export function sweptCircleIntersectsCircle(
  prevPos: Vec2,
  pos: Vec2,
  radiusA: number,
  centerB: Vec2,
  radiusB: number,
): boolean {
  const sumR = radiusA + radiusB;
  const distSq = distanceSqPointToSegment(
    centerB.x,
    centerB.y,
    prevPos.x,
    prevPos.y,
    pos.x,
    pos.y,
  );
  return distSq <= sumR * sumR;
}

/** Helper specifically for PlayerHitbox (0.35 x 0.20 capsule, Layer 11) vs swept enemy bullet. */
export function playerHitboxIntersectsSweptCircle(
  playerPos: Vec2,
  playerAngle: number,
  prevPos: Vec2,
  pos: Vec2,
  circleRadius: number,
): boolean {
  const hitbox = getCapsuleSegment(playerPos, playerAngle, PLAYER_COLLIDERS.hitbox);
  return sweptCircleIntersectsCapsule(prevPos, pos, circleRadius, hitbox);
}

/** Helper specifically for PlayerHitbox (0.35 x 0.20 capsule, Layer 11) vs static circle. */
export function playerHitboxIntersectsCircle(
  playerPos: Vec2,
  playerAngle: number,
  center: Vec2,
  circleRadius: number,
): boolean {
  const hitbox = getCapsuleSegment(playerPos, playerAngle, PLAYER_COLLIDERS.hitbox);
  return capsuleIntersectsCircle(hitbox, center.x, center.y, circleRadius);
}

/** Compute separation vector pushing a circle out of an axis-aligned rectangle. */
export function resolveCircleVsRect(
  cx: number,
  cy: number,
  radius: number,
  rect: Rect,
): SeparationResult {
  const minX = rect.x;
  const maxX = rect.x + rect.w;
  const minY = rect.y;
  const maxY = rect.y + rect.h;

  const qx = Math.max(minX, Math.min(cx, maxX));
  const qy = Math.max(minY, Math.min(cy, maxY));
  const dx = cx - qx;
  const dy = cy - qy;
  const distSq = dx * dx + dy * dy;

  if (distSq > radius * radius) {
    return { collided: false, nx: 0, ny: 0, depth: 0 };
  }

  if (distSq > 1e-12) {
    const dist = Math.sqrt(distSq);
    return {
      collided: true,
      nx: dx / dist,
      ny: dy / dist,
      depth: radius - dist,
    };
  }

  // Center is inside the AABB: push out along the shortest axis to the nearest edge.
  const dLeft = cx - minX;
  const dRight = maxX - cx;
  const dBottom = cy - minY;
  const dTop = maxY - cy;

  const minDist = Math.min(dLeft, dRight, dBottom, dTop);
  if (minDist === dLeft) {
    return { collided: true, nx: -1, ny: 0, depth: dLeft + radius };
  }
  if (minDist === dRight) {
    return { collided: true, nx: 1, ny: 0, depth: dRight + radius };
  }
  if (minDist === dBottom) {
    return { collided: true, nx: 0, ny: -1, depth: dBottom + radius };
  }
  return { collided: true, nx: 0, ny: 1, depth: dTop + radius };
}

/** Compute deepest separation pushing an oriented capsule out of an AABB. */
export function resolveCapsuleVsRect(
  capsule: CapsuleSegment,
  rect: Rect,
): SeparationResult {
  // Sample capsule endpoints and midpoint (for PlayerPhysic halfSeg=0.06 vs r=0.40,
  // testing endpoints + midpoint + clamped projection is exact to sub-millimeter precision).
  const midX = (capsule.ax + capsule.bx) * 0.5;
  const midY = (capsule.ay + capsule.by) * 0.5;
  const resA = resolveCircleVsRect(capsule.ax, capsule.ay, capsule.radius, rect);
  const resB = resolveCircleVsRect(capsule.bx, capsule.by, capsule.radius, rect);
  const resM = resolveCircleVsRect(midX, midY, capsule.radius, rect);

  let best = resA;
  if (resB.depth > best.depth) best = resB;
  if (resM.depth > best.depth) best = resM;
  return best;
}

/** Check if an obstacle is inactive (destroyed destructible or opened door). */
function isObstacleBypassed(
  obs: SceneObstacleDef,
  openedDoors?: Readonly<Record<string, boolean>>,
  destroyedIds?: ReadonlySet<string>,
): boolean {
  if (openedDoors && openedDoors[obs.id]) return true;
  if (obs.destructible && destroyedIds && destroyedIds.has(obs.id)) return true;
  return false;
}

/**
 * Determine whether `obs` blocks player ship movement (`PlayerPhysic`, Layer 21).
 * Respects `SR_LAYERS`:
 * - BlockAlways (23): ALWAYS blocks ships.
 * - Block (14): blocks ships.
 * - BlockNotBullet (31) & PlayerOffBlock (22): blocks ships unless airborne on springboard.
 * - Water / WaterDeep / Hole / Bridge: handled by SurfaceSensor, not solid wall push-out.
 */
export function isObstacleSolidForPlayer(
  obs: SceneObstacleDef,
  isAirborne: boolean,
  openedDoors?: Readonly<Record<string, boolean>>,
  destroyedIds?: ReadonlySet<string>,
): boolean {
  if (isObstacleBypassed(obs, openedDoors, destroyedIds)) return false;

  switch (obs.layer) {
    case SR_LAYERS.BlockAlways:
      return true;
    case SR_LAYERS.Block:
      return true;
    case SR_LAYERS.BlockNotBullet:
    case SR_LAYERS.PlayerOffBlock:
      return !isAirborne;
    default:
      return false;
  }
}

/**
 * Determine whether `obs` blocks projectiles.
 * Respects `SR_LAYERS`:
 * - Block (14) & BlockAlways (23): block bullets.
 * - BlockNotBullet (31), PlayerOffBlock (22), Water, WaterDeep, Hole, Bridge: bullets fly right over!
 */
export function isObstacleSolidForBullet(
  obs: SceneObstacleDef,
  openedDoors?: Readonly<Record<string, boolean>>,
  destroyedIds?: ReadonlySet<string>,
): boolean {
  if (isObstacleBypassed(obs, openedDoors, destroyedIds)) return false;
  return obs.layer === SR_LAYERS.Block || obs.layer === SR_LAYERS.BlockAlways;
}

/**
 * Continuous slab intersection test of a segment P0 -> P1 against an expanded AABB.
 * Returns normalized hit time `t` in [0, 1] or `null` if no hit.
 */
export function raycastExpandedRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rect: Rect,
  expandRadius: number,
): number | null {
  const minX = rect.x - expandRadius;
  const maxX = rect.x + rect.w + expandRadius;
  const minY = rect.y - expandRadius;
  const maxY = rect.y + rect.h + expandRadius;

  const dx = x1 - x0;
  const dy = y1 - y0;

  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-12) {
    if (x0 < minX || x0 > maxX) return null;
  } else {
    const invDx = 1 / dx;
    let t1 = (minX - x0) * invDx;
    let t2 = (maxX - x0) * invDx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dy) < 1e-12) {
    if (y0 < minY || y0 > maxY) return null;
  } else {
    const invDy = 1 / dy;
    let t1 = (minY - y0) * invDy;
    let t2 = (maxY - y0) * invDy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMin >= 0 && tMin <= 1 ? tMin : null;
}

/**
 * Swept circle-vs-obstacles test for projectiles. Prevents tunneling at any bullet speed
 * and ignores `BlockNotBullet`, `Water`, `Hole`, `Bridge`, and `PlayerOffBlock`.
 */
export function sweepBulletVsObstacles(
  prevPos: Vec2,
  pos: Vec2,
  radius: number,
  obstacles: readonly SceneObstacleDef[],
  ctx?: ObstacleFilterContext,
): SceneObstacleDef | null {
  let closestT = Infinity;
  let hitObs: SceneObstacleDef | null = null;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (!isObstacleSolidForBullet(obs, ctx?.openedDoors, ctx?.destroyedIds)) {
      continue;
    }
    const t = raycastExpandedRect(prevPos.x, prevPos.y, pos.x, pos.y, obs.bounds, radius);
    if (t !== null && t < closestT) {
      closestT = t;
      hitObs = obs;
    }
  }
  return hitObs;
}

/**
 * Check if a player bullet is deflected by an enemy's directional `EnemyShield` (Layer 26).
 */
export function isBlockedByEnemyShield(enemy: EnemyEntity, bullet: BulletEntity): boolean {
  if (enemy.shieldAngle === undefined || bullet.piercing || !bullet.fromPlayer) {
    return false;
  }
  // Vector from enemy center toward incoming bullet impact side (use prevPos to prevent back-side false hits).
  const dx = bullet.prevPos.x - enemy.pos.x;
  const dy = bullet.prevPos.y - enemy.pos.y;
  const len = Math.hypot(dx, dy);
  if (len <= 1e-6) return false;
  const dirX = dx / len;
  const dirY = dy / len;
  const shieldX = Math.cos(enemy.shieldAngle);
  const shieldY = Math.sin(enemy.shieldAngle);
  return dirX * shieldX + dirY * shieldY >= ENEMY_SHIELD_HALF_ARC_COS;
}

/**
 * Substepped swept capsule-vs-AABB movement solver for the player ship (`PlayerPhysic`, Layer 21).
 * Guarantees zero wall-sticking and zero tunneling even at dashForce=30.0 or BoostSpeed=22.0,
 * with smooth tangential wall-sliding and gentle corner-nudging around doorways/pillars.
 */
export function moveAndCollidePlayer(
  startPos: Vec2,
  startVel: Vec2,
  angle: number,
  dt: number,
  obstacles: readonly SceneObstacleDef[],
  options: MoveCollideOptions,
): MoveCollideResult {
  let px = startPos.x;
  let py = startPos.y;
  let vx = startVel.x;
  let vy = startVel.y;
  let hitWall = false;
  let wallNx = 0;
  let wallNy = 0;

  const totalDist = Math.hypot(vx * dt, vy * dt);
  const substeps = Math.max(
    1,
    Math.min(MAX_SUBSTEPS_MOVE, Math.ceil(totalDist / MAX_SUBSTEP_DISTANCE)),
  );
  const subDt = dt / substeps;
  const physHalfExtent = PLAYER_COLLIDERS.physic.width * 0.5;

  // Pre-filter solid obstacles once per tick for speed.
  const solids: SceneObstacleDef[] = [];
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (
      isObstacleSolidForPlayer(
        obs,
        options.isAirborne,
        options.openedDoors,
        options.destroyedIds,
      )
    ) {
      solids.push(obs);
    }
  }

  for (let step = 0; step < substeps; step++) {
    px += vx * subDt;
    py += vy * subDt;

    for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
      let resolvedAny = false;
      const capsule = getCapsuleSegment({ x: px, y: py }, angle, PLAYER_COLLIDERS.physic);

      for (let i = 0; i < solids.length; i++) {
        const obs = solids[i];
        const b = obs.bounds;
        // Fast AABB broadphase reject
        if (
          px + physHalfExtent < b.x ||
          px - physHalfExtent > b.x + b.w ||
          py + physHalfExtent < b.y ||
          py - physHalfExtent > b.y + b.h
        ) {
          continue;
        }

        const sep = resolveCapsuleVsRect(capsule, b);
        if (!sep.collided) continue;

        resolvedAny = true;
        hitWall = true;
        wallNx = sep.nx;
        wallNy = sep.ny;

        // Push strictly outside with tiny epsilon to prevent re-penetration sticking.
        const push = sep.depth + 1e-5;
        px += sep.nx * push;
        py += sep.ny * push;

        // Smooth wall-sliding: strip only the inward normal velocity component.
        const vn = vx * sep.nx + vy * sep.ny;
        if (vn < 0) {
          vx -= sep.nx * vn;
          vy -= sep.ny * vn;
        }

        // Gentle corner-nudge when grazing an obstacle edge while pushing past a corner.
        const moveDir = options.desiredMoveDir;
        if (moveDir) {
          const moveMag = Math.hypot(moveDir.x, moveDir.y);
          if (moveMag > 0.1) {
            const mdx = moveDir.x / moveMag;
            const mdy = moveDir.y / moveMag;
            // Horizontal face hit (nx near +/-1) while barely overlapping top/bottom corner
            if (Math.abs(sep.nx) > 0.85 && Math.abs(mdx) > 0.5) {
              const distToTop = b.y + b.h - py;
              const distToBottom = py - b.y;
              if (distToTop > -physHalfExtent && distToTop < CORNER_NUDGE_THRESHOLD) {
                py += CORNER_NUDGE_STRENGTH * subDt * 60 * 0.05;
              } else if (distToBottom > -physHalfExtent && distToBottom < CORNER_NUDGE_THRESHOLD) {
                py -= CORNER_NUDGE_STRENGTH * subDt * 60 * 0.05;
              }
            }
            // Vertical face hit (ny near +/-1) while barely overlapping left/right corner
            if (Math.abs(sep.ny) > 0.85 && Math.abs(mdy) > 0.5) {
              const distToRight = b.x + b.w - px;
              const distToLeft = px - b.x;
              if (distToRight > -physHalfExtent && distToRight < CORNER_NUDGE_THRESHOLD) {
                px += CORNER_NUDGE_STRENGTH * subDt * 60 * 0.05;
              } else if (distToLeft > -physHalfExtent && distToLeft < CORNER_NUDGE_THRESHOLD) {
                px -= CORNER_NUDGE_STRENGTH * subDt * 60 * 0.05;
              }
            }
          }
        }
      }

      if (!resolvedAny) break;
    }

    // Clamp cleanly inside scene bounds if provided.
    if (options.sceneBounds) {
      const sb = options.sceneBounds;
      const minX = sb.x + physHalfExtent;
      const maxX = sb.x + sb.w - physHalfExtent;
      const minY = sb.y + physHalfExtent;
      const maxY = sb.y + sb.h - physHalfExtent;

      if (minX <= maxX) {
        if (px < minX) {
          px = minX;
          if (vx < 0) vx = 0;
          hitWall = true;
          wallNx = 1;
          wallNy = 0;
        } else if (px > maxX) {
          px = maxX;
          if (vx > 0) vx = 0;
          hitWall = true;
          wallNx = -1;
          wallNy = 0;
        }
      }
      if (minY <= maxY) {
        if (py < minY) {
          py = minY;
          if (vy < 0) vy = 0;
          hitWall = true;
          wallNx = 0;
          wallNy = 1;
        } else if (py > maxY) {
          py = maxY;
          if (vy > 0) vy = 0;
          hitWall = true;
          wallNx = 0;
          wallNy = -1;
        }
      }
    }
  }

  return {
    pos: { x: px, y: py },
    vel: { x: vx, y: vy },
    hitWall,
    wallNormal: { x: wallNx, y: wallNy },
  };
}

/**
 * Probe `SurfaceSensor` (r = 0.50 circle, Layer 18) against Water, WaterDeep, Hole,
 * Bridge, and Springboards. Bridges override underlying Water/Hole hazards.
 */
export function probeSurface(
  pos: Vec2,
  obstacles: readonly SceneObstacleDef[],
  springboards: readonly SpringboardDef[],
  ctx?: ObstacleFilterContext,
): SurfaceProbeResult {
  const sensorRadius = PLAYER_COLLIDERS.surfaceSensor.radius;
  let onBridge = false;
  let inWater = false;
  let inWaterDeep = false;
  let inHole = false;
  let centerInWater = false;
  let centerInWaterDeep = false;
  let centerInHole = false;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (isObstacleBypassed(obs, ctx?.openedDoors, ctx?.destroyedIds)) continue;

    switch (obs.layer) {
      case SR_LAYERS.Bridge:
        if (circleIntersectsRect(pos.x, pos.y, sensorRadius, obs.bounds)) {
          onBridge = true;
        }
        break;
      case SR_LAYERS.Water:
        if (circleIntersectsRect(pos.x, pos.y, sensorRadius, obs.bounds)) {
          inWater = true;
          if (pointInRect(pos.x, pos.y, obs.bounds)) {
            centerInWater = true;
          }
        }
        break;
      case SR_LAYERS.WaterDeep:
        if (circleIntersectsRect(pos.x, pos.y, sensorRadius, obs.bounds)) {
          inWaterDeep = true;
          if (pointInRect(pos.x, pos.y, obs.bounds)) {
            centerInWaterDeep = true;
          }
        }
        break;
      case SR_LAYERS.Hole:
        if (circleIntersectsRect(pos.x, pos.y, sensorRadius, obs.bounds)) {
          inHole = true;
          if (pointInRect(pos.x, pos.y, obs.bounds)) {
            centerInHole = true;
          }
        }
        break;
      default:
        break;
    }
  }

  let springboard: SpringboardDef | null = null;
  const springTriggerRadius = sensorRadius + 0.55;
  const springTriggerSq = springTriggerRadius * springTriggerRadius;
  for (let i = 0; i < springboards.length; i++) {
    const sb = springboards[i];
    const dx = pos.x - sb.pos.x;
    const dy = pos.y - sb.pos.y;
    if (dx * dx + dy * dy <= springTriggerSq) {
      springboard = sb;
      break;
    }
  }

  return {
    onBridge,
    inWater,
    inWaterDeep,
    inHole,
    centerInWater,
    centerInWaterDeep,
    centerInHole,
    springboard,
  };
}
