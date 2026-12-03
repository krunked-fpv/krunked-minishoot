import {
  BULLET_RADII,
  COMBAT_CONSTANTS,
  DIFFICULTY_MODIFIERS,
  SR_LAYERS,
  computeEnemyRuntimeHp,
  type BulletEntity,
  type BulletKind,
  type DifficultyId,
  type EncounterSpawnDef,
  type EnemyEntity,
  type HexColor,
  type SimEvent,
  type SimState,
  type WorldSceneDef,
} from '../contracts';
import {
  ENEMY_AI_CONSTANTS,
  getEnemyCombatProfile,
  getEnemyDef,
  getEnemyRadius,
  getEnemyTierColors,
} from '../data/enemies';
import { getSceneDef } from '../data/scenes';

/**
 * Deterministic trajectory modifiers for advanced enemy & boss projectiles
 * (ScarabB boomerang -13.5 curve, ScarabC 40-shot curving rings, Blober sine streams,
 * Boss2 delayed rings, Squider tentacle curls, BossTrueLast celestial ribbons).
 * Stored in a WeakMap keyed by live BulletEntity so zero contract mutations or leaks occur.
 */
export interface BulletCurveSpec {
  readonly owner: 'enemy' | 'boss';
  /** Radians/sec angular velocity (e.g. curving rings, spirals, tentacle curls). */
  angularVelRad?: number;
  /** Linear speed acceleration (units/s^2, e.g. ScarabB boomerang -13.5 deceleration & return!). */
  linearAccel?: number;
  /** Minimum clamped signed speed along initial heading (allows negative boomerang return!). */
  minSignedSpeed?: number;
  /** Maximum clamped speed magnitude. */
  maxSpeed?: number;
  /** Initial delay before bullet accelerates to releaseSpeed (Boss2 delayed rings!). */
  delaySeconds?: number;
  releaseSpeed?: number;
  /** Sinusoidal perpendicular wave amplitude (units/s) & angular frequency (rad/s) (Blober!). */
  sineAmp?: number;
  sineFreq?: number;
  sinePhase?: number;
  /** Internal deterministic heading & signed speed state */
  baseAngle: number;
  signedSpeed: number;
  elapsed: number;
  released?: boolean;
}

const curvedBulletSpecs = new WeakMap<BulletEntity, BulletCurveSpec>();

export function registerCurvedBullet(
  bullet: BulletEntity,
  spec: Omit<BulletCurveSpec, 'baseAngle' | 'signedSpeed' | 'elapsed' | 'released'>,
): BulletEntity {
  const initialSpeed = Math.hypot(bullet.vel.x, bullet.vel.y);
  curvedBulletSpecs.set(bullet, {
    ...spec,
    baseAngle: bullet.angle,
    signedSpeed: initialSpeed,
    elapsed: 0,
    released: !spec.delaySeconds || spec.delaySeconds <= 0,
  });
  return bullet;
}

/**
 * Deterministic 50Hz curved/boomerang/sine/delayed projectile kinematics updater.
 * Tagged by `owner` ('enemy' | 'boss') so stepEnemies and stepBoss never double-step.
 */
export function stepCurvedBulletsByOwner(
  state: SimState,
  scaledDt: number,
  owner: 'enemy' | 'boss',
): void {
  if (scaledDt <= 0 || state.bullets.length === 0) return;

  for (let i = 0; i < state.bullets.length; i++) {
    const b = state.bullets[i];
    if (b.fromPlayer) continue;
    const spec = curvedBulletSpecs.get(b);
    if (!spec || spec.owner !== owner) continue;

    spec.elapsed += scaledDt;

    // 1. Boss2 delayed ring launch (hovers briefly then surges outward)
    if (!spec.released && spec.delaySeconds !== undefined) {
      if (spec.elapsed < spec.delaySeconds) {
        const hoverSpeed = 0.45;
        b.vel.x = Math.cos(spec.baseAngle) * hoverSpeed;
        b.vel.y = Math.sin(spec.baseAngle) * hoverSpeed;
        b.angle = spec.baseAngle;
        continue;
      }
      spec.released = true;
      spec.signedSpeed = spec.releaseSpeed ?? Math.max(7.5, spec.signedSpeed);
    }

    // 2. Angular curvature (curving rings, ribbons, spirals)
    if (spec.angularVelRad) {
      spec.baseAngle += spec.angularVelRad * scaledDt;
    }

    // 3. Linear acceleration / boomerang return (e.g. ScarabB linearAccel = -13.5!)
    if (spec.linearAccel) {
      spec.signedSpeed += spec.linearAccel * scaledDt;
      const minSpd = spec.minSignedSpeed ?? -14.0;
      const maxSpd = spec.maxSpeed ?? 22.0;
      if (spec.signedSpeed < minSpd) spec.signedSpeed = minSpd;
      if (spec.signedSpeed > maxSpd) spec.signedSpeed = maxSpd;
    }

    let vx = Math.cos(spec.baseAngle) * spec.signedSpeed;
    let vy = Math.sin(spec.baseAngle) * spec.signedSpeed;

    // 4. Sinusoidal lateral weave (Blober sine streams & aquatic ribbons)
    if (spec.sineAmp && spec.sineFreq) {
      const lateral = Math.cos(spec.elapsed * spec.sineFreq + (spec.sinePhase ?? 0)) * spec.sineAmp;
      const perpX = -Math.sin(spec.baseAngle);
      const perpY = Math.cos(spec.baseAngle);
      vx += perpX * lateral;
      vy += perpY * lateral;
    }

    b.vel.x = vx;
    b.vel.y = vy;
    if (vx * vx + vy * vy > 1e-4) {
      b.angle = Math.atan2(vy, vx);
    }
  }
}

/** Per-enemy auxiliary AI state (Dodger dash, Sneaker vanish/appear, Slider lock, Frogger land) */
interface EnemyAuxState {
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  sneakState: 'combat' | 'vanished' | 'appearing';
  sneakStateTimer: number;
  slideState: 'aim' | 'slide' | 'recover';
  slideTimer: number;
  slideAngle: number;
  froggerWasAirborne: boolean;
  bounceFireCooldown: number;
  fisherLureNext: boolean;
}

const enemyAuxMap = new WeakMap<EnemyEntity, EnemyAuxState>();

function getAux(enemy: EnemyEntity): EnemyAuxState {
  let aux = enemyAuxMap.get(enemy);
  if (!aux) {
    aux = {
      dashTimer: 0,
      dashCooldown: 0.6,
      dashDirX: 0,
      dashDirY: 0,
      sneakState: 'combat',
      sneakStateTimer: ENEMY_AI_CONSTANTS.sneakCombatDuration * 0.65,
      slideState: 'aim',
      slideTimer: 0.7,
      slideAngle: 0,
      froggerWasAirborne: false,
      bounceFireCooldown: 0,
      fisherLureNext: true,
    };
    enemyAuxMap.set(enemy, aux);
  }
  return aux;
}

/** Local pure deterministic xorshift32 mutating state.rngState (zero Math.random). */
function nextRand(state: SimState): number {
  let x = state.rngState | 0;
  if (x === 0) x = 0x6d2b79f5;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.rngState = x >>> 0;
  return state.rngState / 0x100000000;
}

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

export function getBulletRadiusForKind(kind: BulletKind): number {
  switch (kind) {
    case 'enemy_small':
      return BULLET_RADII.enemySmall;
    case 'enemy_medium':
    case 'enemy_aimed':
    case 'enemy_dark':
      return BULLET_RADII.enemyMedium;
    case 'enemy_big':
      return BULLET_RADII.enemyBig;
    case 'enemy_huge':
      return BULLET_RADII.enemyHuge;
    case 'enemy_death':
      return BULLET_RADII.bulletDeath;
    default:
      return BULLET_RADII.enemySmall;
  }
}

export function getBulletColorForKind(kind: BulletKind): HexColor {
  switch (kind) {
    case 'enemy_small':
      return '#ff6b4a';
    case 'enemy_medium':
      return '#ff5238';
    case 'enemy_big':
      return '#ff7c30';
    case 'enemy_huge':
      return '#ff4070';
    case 'enemy_aimed':
      return '#ffaa38';
    case 'enemy_dark':
      return '#b048ff';
    case 'enemy_death':
      return '#3a0b52';
    default:
      return '#ff6b4a';
  }
}

export function spawnEnemyBullet(
  state: SimState,
  x: number,
  y: number,
  angle: number,
  speed: number,
  kind: BulletKind,
  maxRange = 28,
): BulletEntity {
  const isDeath = kind === 'enemy_death';
  const isDark = kind === 'enemy_dark';
  const uid = ++state.nextEntityUid;
  const vx = Math.cos(angle) * speed;
  const vy = Math.sin(angle) * speed;

  const bullet: BulletEntity = {
    id: uid,
    kind,
    fromPlayer: false,
    pos: { x, y },
    prevPos: { x, y },
    vel: { x: vx, y: vy },
    angle,
    radius: getBulletRadiusForKind(kind),
    damage: isDeath ? COMBAT_CONSTANTS.bulletDeathDamage : isDark ? 8 : 4,
    age: 0,
    maxAge: COMBAT_CONSTANTS.enemyBulletLifespanMax,
    maxRange,
    distanceTraveled: 0,
    homingPower: 0,
    bombImmune: isDeath,
    piercing: false,
    color: getBulletColorForKind(kind),
  };

  state.bullets.push(bullet);
  return bullet;
}

export function createEnemyEntity(
  spawn: EncounterSpawnDef,
  difficulty: DifficultyId,
): EnemyEntity {
  const def = getEnemyDef(spawn.family);
  const diffMod = DIFFICULTY_MODIFIERS[difficulty];
  const maxHp = def.invincibleBlocker
    ? 99999
    : computeEnemyRuntimeHp(def.baseHp, spawn.level, spawn.size, diffMod.enemyHpMultiplier);

  return {
    id: spawn.id,
    family: spawn.family,
    tier: spawn.tier,
    size: spawn.size,
    level: spawn.level,
    pos: { x: spawn.pos.x, y: spawn.pos.y },
    prevPos: { x: spawn.pos.x, y: spawn.pos.y },
    vel: { x: 0, y: 0 },
    angle: 0,
    radius: getEnemyRadius(spawn.family, spawn.size),
    hp: maxHp,
    maxHp,
    stunTimer: 0,
    hitFlashTimer: 0,
    fireCooldown: def.fireInterval * 0.55,
    aiTimer: 0,
    aiPhase: 0,
    hidden: spawn.family === 'Busher' || spawn.family === 'Jarrer',
    shieldAngle: def.hasShield ? 0 : undefined,
    invincibleBlocker: Boolean(def.invincibleBlocker),
    spawnPos: { x: spawn.pos.x, y: spawn.pos.y },
    arenaGroup: spawn.arenaGroup,
  };
}

function resolveEnemyObstacles(
  enemy: EnemyEntity,
  scene: WorldSceneDef,
  state: SimState,
): boolean {
  let bounced = false;
  const r = enemy.radius;
  const profile = getEnemyCombatProfile(enemy.family);
  const minX = scene.bounds.x + 2.2 + r;
  const maxX = scene.bounds.x + scene.bounds.w - 2.2 - r;
  const minY = scene.bounds.y + 2.2 + r;
  const maxY = scene.bounds.y + scene.bounds.h - 2.2 - r;

  if (enemy.pos.x < minX) {
    enemy.pos.x = minX;
    enemy.vel.x = Math.abs(enemy.vel.x);
    bounced = true;
  } else if (enemy.pos.x > maxX) {
    enemy.pos.x = maxX;
    enemy.vel.x = -Math.abs(enemy.vel.x);
    bounced = true;
  }
  if (enemy.pos.y < minY) {
    enemy.pos.y = minY;
    enemy.vel.y = Math.abs(enemy.vel.y);
    bounced = true;
  } else if (enemy.pos.y > maxY) {
    enemy.pos.y = maxY;
    enemy.vel.y = -Math.abs(enemy.vel.y);
    bounced = true;
  }

  for (const obs of scene.obstacles) {
    const isSolidWall =
      obs.layer === SR_LAYERS.Block ||
      obs.layer === SR_LAYERS.BlockAlways ||
      obs.layer === SR_LAYERS.BlockNotBullet;
    const isBlockingWater =
      !profile.canCrossWater &&
      (obs.layer === SR_LAYERS.Water || obs.layer === SR_LAYERS.WaterDeep || obs.layer === SR_LAYERS.Hole);

    if (!isSolidWall && !isBlockingWater) {
      continue;
    }
    if (obs.destructible && state.openedDoors[obs.id]) {
      continue;
    }
    const b = obs.bounds;
    const closestX = Math.max(b.x, Math.min(enemy.pos.x, b.x + b.w));
    const closestY = Math.max(b.y, Math.min(enemy.pos.y, b.y + b.h));
    const dx = enemy.pos.x - closestX;
    const dy = enemy.pos.y - closestY;
    const distSq = dx * dx + dy * dy;
    if (distSq < r * r) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const nx = dx / dist;
        const ny = dy / dist;
        const push = r - dist;
        enemy.pos.x += nx * push;
        enemy.pos.y += ny * push;
        const dot = enemy.vel.x * nx + enemy.vel.y * ny;
        if (dot < 0) {
          enemy.vel.x -= 2 * dot * nx;
          enemy.vel.y -= 2 * dot * ny;
        }
      } else {
        enemy.pos.y += r;
      }
      bounced = true;
    }
  }

  return bounced;
}

function computeAimAngleWithLead(
  enemy: EnemyEntity,
  state: SimState,
  bulletSpeed: number,
  anticipationFactor: number,
): number {
  const px = state.player.pos.x;
  const py = state.player.pos.y;
  const dx = px - enemy.pos.x;
  const dy = py - enemy.pos.y;
  const dist = Math.hypot(dx, dy);
  const travelTime = bulletSpeed > 0.1 ? Math.min(0.65, dist / bulletSpeed) : 0;
  const leadScale = anticipationFactor * 0.45;
  const tx = px + state.player.vel.x * travelTime * leadScale;
  const ty = py + state.player.vel.y * travelTime * leadScale;
  return Math.atan2(ty - enemy.pos.y, tx - enemy.pos.x);
}

function fireFan(
  state: SimState,
  enemy: EnemyEntity,
  baseAngle: number,
  count: number,
  spreadDeg: number,
  speed: number,
  kind: BulletKind,
  maxRange = 28,
): BulletEntity[] {
  const spawned: BulletEntity[] = [];
  const safeCount = Math.max(1, count);
  if (safeCount === 1) {
    spawned.push(spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, baseAngle, speed, kind, maxRange));
    return spawned;
  }
  if (spreadDeg >= 355) {
    const step = (Math.PI * 2) / safeCount;
    for (let i = 0; i < safeCount; i++) {
      spawned.push(spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, baseAngle + step * i, speed, kind, maxRange));
    }
    return spawned;
  }
  const spreadRad = (spreadDeg * Math.PI) / 180;
  const start = baseAngle - spreadRad * 0.5;
  const step = spreadRad / (safeCount - 1);
  for (let i = 0; i < safeCount; i++) {
    spawned.push(spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, start + step * i, speed, kind, maxRange));
  }
  return spawned;
}

function fireFamilyPattern(
  state: SimState,
  enemy: EnemyEntity,
  aimed: number,
  bulletSpeed: number,
  aux: EnemyAuxState,
): void {
  const def = getEnemyDef(enemy.family);
  const tier = enemy.tier;

  switch (enemy.family) {
    case 'Shooter': {
      // T1: single dart; T2: crisp staggered double-tap; T3: 3-round aimed spearhead
      if (tier === 1) {
        spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, aimed, bulletSpeed, 'enemy_small');
      } else if (tier === 2) {
        spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, aimed - 0.04, bulletSpeed * 0.94, 'enemy_small');
        spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, aimed + 0.04, bulletSpeed * 1.08, 'enemy_aimed');
      } else {
        fireFan(state, enemy, aimed, 3, 18, bulletSpeed * 1.05, 'enemy_aimed');
      }
      break;
    }

    case 'Creeper': {
      // Scatter burst aimed behind/around lunge trajectory
      const count = tier === 1 ? 3 : tier === 2 ? 5 : 7;
      const spread = tier === 1 ? 38 : tier === 2 ? 56 : 78;
      fireFan(state, enemy, aimed, count, spread, bulletSpeed, tier === 3 ? 'enemy_medium' : 'enemy_small');
      break;
    }

    case 'Fighter': {
      // Wingtip parallel twin cannons (+ nose lance on T2, 4-bolt chevron on T3)
      const perpX = -Math.sin(aimed) * 0.36;
      const perpY = Math.cos(aimed) * 0.36;
      spawnEnemyBullet(state, enemy.pos.x + perpX, enemy.pos.y + perpY, aimed - 0.05, bulletSpeed, 'enemy_aimed');
      spawnEnemyBullet(state, enemy.pos.x - perpX, enemy.pos.y - perpY, aimed + 0.05, bulletSpeed, 'enemy_aimed');
      if (tier >= 2) {
        spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, aimed, bulletSpeed * 1.15, 'enemy_small');
      }
      if (tier === 3) {
        spawnEnemyBullet(state, enemy.pos.x + perpX * 1.3, enemy.pos.y + perpY * 1.3, aimed - 0.16, bulletSpeed * 0.92, 'enemy_dark');
        spawnEnemyBullet(state, enemy.pos.x - perpX * 1.3, enemy.pos.y - perpY * 1.3, aimed + 0.16, bulletSpeed * 0.92, 'enemy_dark');
      }
      break;
    }

    case 'Doubler': {
      // Twin crisp parallel rail bolts; T2 adds trailing staggered twin; T3 fires triple staggered twin volley
      const perpX = -Math.sin(aimed) * 0.34;
      const perpY = Math.cos(aimed) * 0.34;
      const layers = tier === 1 ? 1 : tier === 2 ? 2 : 3;
      for (let l = 0; l < layers; l++) {
        const spd = bulletSpeed * (0.86 + l * 0.13);
        const splay = 0.05 + l * 0.04;
        const kind: BulletKind = tier === 3 && l === 2 ? 'enemy_medium' : 'enemy_small';
        spawnEnemyBullet(state, enemy.pos.x + perpX, enemy.pos.y + perpY, aimed - splay, spd, kind);
        spawnEnemyBullet(state, enemy.pos.x - perpX, enemy.pos.y - perpY, aimed + splay, spd, kind);
      }
      break;
    }

    case 'Stroller': {
      // Alternating + and x cardinal/diagonal geometric rings (4 / 6 / 8 orbs)
      const count = tier === 1 ? 4 : tier === 2 ? 6 : 8;
      const offset = enemy.aiPhase % 2 === 0 ? 0 : Math.PI / count;
      enemy.aiPhase += 1;
      fireFan(state, enemy, offset, count, 360, bulletSpeed, 'enemy_medium');
      break;
    }

    case 'Piercer': {
      // High-velocity staggered sniper lance stream (3 / 4 / 5 bolts)
      const count = tier === 1 ? 3 : tier === 2 ? 4 : 5;
      for (let k = 0; k < count; k++) {
        const speedScale = 0.85 + k * 0.095;
        const jitter = ((k - (count - 1) * 0.5) * 2.5 * Math.PI) / 180;
        spawnEnemyBullet(
          state,
          enemy.pos.x,
          enemy.pos.y,
          aimed + jitter,
          bulletSpeed * speedScale,
          tier === 3 && k === count - 1 ? 'enemy_dark' : 'enemy_aimed',
          36,
        );
      }
      break;
    }

    case 'Spitter': {
      // Crescent venom wave fan where center bolts outpace outer wings (5 / 7 / 9 bolts)
      const count = tier === 1 ? 5 : tier === 2 ? 7 : 9;
      const spreadDeg = tier === 1 ? 48 : tier === 2 ? 64 : 82;
      const spreadRad = (spreadDeg * Math.PI) / 180;
      const start = aimed - spreadRad * 0.5;
      const step = spreadRad / (count - 1);
      const mid = (count - 1) * 0.5;
      for (let k = 0; k < count; k++) {
        const norm = Math.abs(k - mid) / Math.max(1, mid);
        const spd = bulletSpeed * (1.14 - norm * 0.34);
        const kind: BulletKind = norm < 0.35 ? 'enemy_medium' : 'enemy_small';
        spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, start + step * k, spd, kind, 26);
      }
      break;
    }

    case 'Blober': {
      // Elastic radial rings with sinusoidal gelatin wobble on T2/T3
      const count = tier === 1 ? 6 : tier === 2 ? 8 : 10;
      const base = enemy.angle;
      const bullets = fireFan(state, enemy, base, count, 360, bulletSpeed * 0.94, 'enemy_medium');
      if (tier >= 2) {
        for (let k = 0; k < bullets.length; k++) {
          registerCurvedBullet(bullets[k], {
            owner: 'enemy',
            sineAmp: tier === 3 ? 2.4 : 1.5,
            sineFreq: 5.5,
            sinePhase: k * 0.8,
          });
        }
      }
      if (tier === 3) {
        fireFan(state, enemy, base + Math.PI / count, 5, 360, bulletSpeed * 0.68, 'enemy_small');
      }
      break;
    }

    case 'Busher': {
      // Briar ambush ring with clean 2-slot dodging lane (8 / 12 / 16 emitters)
      const totalSlots = tier === 1 ? 8 : tier === 2 ? 12 : 16;
      const gapStart = enemy.aiPhase % totalSlots;
      enemy.aiPhase += 3;
      const step = (Math.PI * 2) / totalSlots;
      for (let s = 0; s < totalSlots; s++) {
        const distSlot = (s - gapStart + totalSlots) % totalSlots;
        if (distSlot < 2) continue; // Dodge lane!
        spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, enemy.angle + s * step, bulletSpeed, 'enemy_small');
      }
      break;
    }

    case 'Squider': {
      // Counter-rotating tentacle vortex arms (6 / 8 / 10 curving tentacles!)
      const arms = tier === 1 ? 6 : tier === 2 ? 8 : 10;
      const curlDir = enemy.aiPhase % 2 === 0 ? 1 : -1;
      enemy.aiPhase += 1;
      const base = enemy.angle;
      const bullets = fireFan(state, enemy, base, arms, 360, bulletSpeed, 'enemy_medium', 30);
      for (let k = 0; k < bullets.length; k++) {
        registerCurvedBullet(bullets[k], {
          owner: 'enemy',
          angularVelRad: curlDir * (tier === 1 ? 0.35 : tier === 2 ? 0.62 : 0.88),
        });
      }
      if (tier >= 2) {
        fireFan(state, enemy, base + Math.PI / arms, arms, 360, bulletSpeed * 0.72, 'enemy_small');
      }
      break;
    }

    case 'Jarrer': {
      // Clay shard explosion (radial burst + aimed core bolts)
      const ringCount = tier === 1 ? 6 : tier === 2 ? 8 : 10;
      fireFan(state, enemy, enemy.angle, ringCount, 360, bulletSpeed * 0.88, 'enemy_small');
      fireFan(state, enemy, aimed, tier, tier === 1 ? 0 : 18, bulletSpeed * 1.12, 'enemy_aimed');
      break;
    }

    case 'Crosser': {
      // Iconic Tourniquet rotating cross (+ -> 22.5° -> x -> 67.5° -> ...)
      const stepRad = ((getEnemyCombatProfile('Crosser').tourniquetStepDeg ?? 22.5) * Math.PI) / 180;
      const crossAngle = enemy.aiPhase * stepRad;
      enemy.aiPhase += 1;
      const arms = tier === 3 ? 8 : 4;
      fireFan(state, enemy, crossAngle, arms, 360, bulletSpeed, 'enemy_medium', 32);
      if (tier >= 2) {
        // Dual-speed beam effect forming unmistakable Tourniquet cross spokes!
        fireFan(state, enemy, crossAngle, 4, 360, bulletSpeed * 0.74, tier === 3 ? 'enemy_dark' : 'enemy_small', 32);
      }
      break;
    }

    case 'Dodger': {
      // Sharp counter-attack aimed fan (3 / 4 / 5 bolts)
      const count = tier === 1 ? 3 : tier === 2 ? 4 : 5;
      const spread = tier === 1 ? 24 : tier === 2 ? 32 : 42;
      fireFan(state, enemy, aimed, count, spread, bulletSpeed, 'enemy_aimed');
      break;
    }

    case 'Sneaker': {
      // Dark ambush volley after 0.5s appear telegraph (5 / 7 / 9 dark orbs)
      const count = tier === 1 ? 5 : tier === 2 ? 7 : 9;
      const spread = tier === 1 ? 44 : tier === 2 ? 58 : 74;
      fireFan(state, enemy, aimed, count, spread, bulletSpeed, 'enemy_dark', 30);
      break;
    }

    case 'Slider': {
      // Forward wedge volley behind frontal shield (3 / 5 / 7 bolts)
      const count = tier === 1 ? 3 : tier === 2 ? 5 : 7;
      const spread = tier === 1 ? 26 : tier === 2 ? 40 : 54;
      fireFan(state, enemy, enemy.shieldAngle ?? aimed, count, spread, bulletSpeed, 'enemy_medium');
      break;
    }

    case 'Frogger': {
      // Water-splash landing arc with layered droplet speeds (5 / 7 / 9 orbs)
      const count = tier === 1 ? 5 : tier === 2 ? 7 : 9;
      const spread = tier === 1 ? 60 : tier === 2 ? 78 : 96;
      const spreadRad = (spread * Math.PI) / 180;
      const start = aimed - spreadRad * 0.5;
      const step = spreadRad / (count - 1);
      for (let k = 0; k < count; k++) {
        const spd = bulletSpeed * (k % 2 === 0 ? 1.06 : 0.78);
        spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, start + step * k, spd, k % 2 === 0 ? 'enemy_medium' : 'enemy_small');
      }
      break;
    }

    case 'Bouncer': {
      // Rotating ricochet bullet-spinner (4 / 6 / 8 big/medium orbs!)
      const count = tier === 1 ? 4 : tier === 2 ? 6 : 8;
      const offset = enemy.angle + (enemy.aiPhase % 2) * (Math.PI / count);
      enemy.aiPhase += 1;
      fireFan(state, enemy, offset, count, 360, bulletSpeed, tier >= 2 ? 'enemy_big' : 'enemy_medium');
      break;
    }

    case 'Fisher': {
      // Alternating Lure orb (slow heavy curving bait) + Hook lance (fast snapping ambush barbs!)
      if (aux.fisherLureNext) {
        aux.fisherLureNext = false;
        const lure = spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, aimed, bulletSpeed * 0.56, 'enemy_big', 30);
        registerCurvedBullet(lure, {
          owner: 'enemy',
          angularVelRad: (enemy.aiPhase % 2 === 0 ? 1 : -1) * 0.42,
        });
        enemy.aiPhase += 1;
        // Immediate snapping side hooks
        spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, aimed - 0.22, bulletSpeed * 1.12, 'enemy_aimed', 32);
        spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, aimed + 0.22, bulletSpeed * 1.12, 'enemy_aimed', 32);
      } else {
        aux.fisherLureNext = true;
        const count = tier === 1 ? 3 : tier === 2 ? 4 : 5;
        for (let k = 0; k < count; k++) {
          const jitter = ((k - (count - 1) * 0.5) * 8 * Math.PI) / 180;
          spawnEnemyBullet(
            state,
            enemy.pos.x,
            enemy.pos.y,
            aimed + jitter,
            bulletSpeed * (0.95 + k * 0.08),
            'enemy_aimed',
            34,
          );
        }
      }
      break;
    }

    case 'Junker': {
      // Heavy scrap-burst lobber: central enemy_big core + shrapnel spray cone!
      spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, aimed, bulletSpeed * 0.85, 'enemy_big', 28);
      const shrapnel = tier === 1 ? 4 : tier === 2 ? 6 : 8;
      const spreadRad = ((tier === 1 ? 52 : tier === 2 ? 68 : 84) * Math.PI) / 180;
      const start = aimed - spreadRad * 0.5;
      const step = spreadRad / (shrapnel - 1);
      for (let k = 0; k < shrapnel; k++) {
        const spd = bulletSpeed * (0.72 + ((k * 37) % 5) * 0.11);
        spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, start + step * k, spd, k % 2 === 0 ? 'enemy_medium' : 'enemy_small', 26);
      }
      break;
    }

    case 'Timber': {
      // Heavy armored sentinel: concentric layered big-orb shock-rings with dodge corridors
      const outerCount = tier === 1 ? 10 : tier === 2 ? 12 : 16;
      const base = enemy.angle;
      const step = (Math.PI * 2) / outerCount;
      for (let k = 0; k < outerCount; k++) {
        if (k % (outerCount / 2) === 0) continue; // Twin breathing lanes
        spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, base + k * step, bulletSpeed, 'enemy_big', 30);
      }
      if (tier >= 2) {
        const innerCount = tier === 3 ? 10 : 6;
        fireFan(state, enemy, base + Math.PI / innerCount, innerCount, 360, bulletSpeed * 0.72, 'enemy_medium', 28);
      }
      break;
    }

    case 'Dungeon5BulletBlocker':
      break;

    default: {
      fireFan(state, enemy, aimed, def.burstCount, def.spreadDeg, bulletSpeed, def.bulletKind);
      break;
    }
  }
}

/**
 * Detect nearby incoming player bullet for Dodger sidestep reflexes.
 */
function findThreateningPlayerBullet(
  state: SimState,
  enemy: EnemyEntity,
  detectRadius: number,
): BulletEntity | null {
  const rSq = detectRadius * detectRadius;
  for (let i = 0; i < state.bullets.length; i++) {
    const b = state.bullets[i];
    if (!b.fromPlayer) continue;
    const dx = enemy.pos.x - b.pos.x;
    const dy = enemy.pos.y - b.pos.y;
    const dSq = dx * dx + dy * dy;
    if (dSq > rSq || dSq < 0.01) continue;
    // Check bullet is heading roughly toward this Dodger
    const dot = dx * b.vel.x + dy * b.vel.y;
    if (dot > 0) return b;
  }
  return null;
}

/**
 * Pure deterministic 50Hz enemy AI step for all 20 active families + Dungeon5BulletBlocker.
 * Respects DIFFICULTY_MODIFIERS (bullet 0.7/1.0/1.4, pattern 0.7/1.0/1.2, moving 0.8/1.0/1.2),
 * slowMoTimeScale, stunTimer, and enemy fade-in!
 * Supports both `(state, dt, emit)` and `(state, dt, hooks, emit)` calling conventions.
 */
export function stepEnemies(
  state: SimState,
  dt: number,
  emitOrHooks?: ((ev: SimEvent) => void) | unknown,
  maybeEmit?: (ev: SimEvent) => void,
): void {
  const emit = resolveEmit(emitOrHooks, maybeEmit);
  const scene = getSceneDef(state.sceneId);
  const diff = DIFFICULTY_MODIFIERS[state.difficulty];
  const slowScale = Math.max(0.1, state.slowMoTimeScale || 1.0);
  const scaledDt = dt * slowScale;

  // Step curved/sine enemy projectiles cleanly once per tick
  stepCurvedBulletsByOwner(state, scaledDt, 'enemy');

  const px = state.player.pos.x;
  const py = state.player.pos.y;

  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i];
    enemy.prevPos.x = enemy.pos.x;
    enemy.prevPos.y = enemy.pos.y;

    if (enemy.hitFlashTimer > 0) {
      enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
    }

    if (enemy.stunTimer > 0) {
      enemy.stunTimer = Math.max(0, enemy.stunTimer - dt);
      enemy.vel.x *= 0.82;
      enemy.vel.y *= 0.82;
      enemy.pos.x += enemy.vel.x * dt;
      enemy.pos.y += enemy.vel.y * dt;
      resolveEnemyObstacles(enemy, scene, state);
      continue;
    }

    enemy.aiTimer += scaledDt;
    const def = getEnemyDef(enemy.family);
    const profile = getEnemyCombatProfile(enemy.family);
    const aux = getAux(enemy);
    const dx = px - enemy.pos.x;
    const dy = py - enemy.pos.y;
    const dist = Math.hypot(dx, dy);
    const angleToPlayer = Math.atan2(dy, dx);
    const moveSpeed = def.moveSpeed * diff.enemyMovingSpeedMultiplier;
    const bulletSpeed = def.bulletSpeed * diff.enemyBulletSpeedMultiplier;
    const patternSpeed = diff.enemyPatternSpeedMultiplier;
    const fireInterval = Math.max(0.28, def.fireInterval / patternSpeed);

    // Sleep enemies far outside engagement radius (keeps Overworld calm & snappy)
    const aggroRange = state.arena.active ? 44 : 19.5;
    if (dist > aggroRange && !enemy.invincibleBlocker) {
      enemy.vel.x *= 0.85;
      enemy.vel.y *= 0.85;
      continue;
    }

    // Brief 0.35s fade-in telegraph before opening fire
    const fadedIn = enemy.aiTimer >= ENEMY_AI_CONSTANTS.fadeInDuration;

    let suppressRegularFire = false;
    let triggerImmediateFire = false;

    // ---- Bespoke 20-Family + Blocker Movement & Behavior State Machine ----
    switch (enemy.family) {
      case 'Dungeon5BulletBlocker': {
        // Invincible mass=100 shield pillar patrolling Dungeon 5 lanes & blocking player shots
        const patrolAngle = enemy.aiTimer * 0.92 * patternSpeed + i * 1.1;
        const targetX = enemy.spawnPos.x + Math.sin(patrolAngle) * 3.8;
        const targetY = enemy.spawnPos.y + Math.sin(patrolAngle * 2) * 1.4;
        enemy.vel.x = (targetX - enemy.pos.x) * 2.4;
        enemy.vel.y = (targetY - enemy.pos.y) * 2.4;
        enemy.angle = angleToPlayer;
        enemy.shieldAngle = angleToPlayer;
        suppressRegularFire = true;
        break;
      }

      case 'Shooter':
      case 'Doubler':
      case 'Spitter': {
        // Sweet-spot range maintenance with distinct weave cadence per family
        const preferred = profile.preferredRange;
        let dirX = 0;
        let dirY = 0;
        if (dist > preferred + 1.2) {
          dirX = Math.cos(angleToPlayer);
          dirY = Math.sin(angleToPlayer);
        } else if (dist < preferred - 1.5) {
          dirX = -Math.cos(angleToPlayer) * 0.85;
          dirY = -Math.sin(angleToPlayer) * 0.85;
        }
        const weaveFreq = enemy.family === 'Spitter' ? 2.6 : enemy.family === 'Doubler' ? 1.4 : 1.9;
        const weaveDir = Math.sin(enemy.aiTimer * weaveFreq + i) >= 0 ? 1 : -1;
        const weaveWeight = enemy.family === 'Spitter' ? 0.8 : 0.55;
        const strafeX = -Math.sin(angleToPlayer) * weaveWeight * weaveDir;
        const strafeY = Math.cos(angleToPlayer) * weaveWeight * weaveDir;
        const len = Math.hypot(dirX + strafeX, dirY + strafeY) || 1;
        enemy.vel.x = ((dirX + strafeX) / len) * moveSpeed;
        enemy.vel.y = ((dirY + strafeY) / len) * moveSpeed;
        enemy.angle = angleToPlayer;
        break;
      }

      case 'Creeper': {
        // Stalk -> crouch telegraph -> high-speed pounce lunge with burst scatter!
        const cycleDur = 2.35 / patternSpeed;
        const cycle = enemy.aiTimer % cycleDur;
        if (cycle < cycleDur * 0.5) {
          enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * 0.65;
          enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * 0.65;
          enemy.angle = angleToPlayer;
          enemy.aiPhase = 0;
        } else if (cycle < cycleDur * 0.66) {
          enemy.vel.x *= 0.78;
          enemy.vel.y *= 0.78;
          enemy.angle = angleToPlayer;
          enemy.aiPhase = 1;
        } else {
          if (enemy.aiPhase !== 2) {
            enemy.aiPhase = 2;
            const mult = profile.dashSpeedMultiplier ?? 1.95;
            enemy.vel.x = Math.cos(enemy.angle) * moveSpeed * mult;
            enemy.vel.y = Math.sin(enemy.angle) * moveSpeed * mult;
            if (fadedIn) triggerImmediateFire = true;
          }
        }
        break;
      }

      case 'Fighter': {
        // Agile wing-strafer orbiting player with periodic reversals
        const flipSign = Math.floor((enemy.aiTimer * patternSpeed) / 1.85 + i * 0.37) % 2 === 0 ? 1 : -1;
        const tangentX = -Math.sin(angleToPlayer) * flipSign;
        const tangentY = Math.cos(angleToPlayer) * flipSign;
        const radialBias = dist > 8.5 ? 0.5 : dist < 4.5 ? -0.55 : 0;
        const vx = tangentX + Math.cos(angleToPlayer) * radialBias;
        const vy = tangentY + Math.sin(angleToPlayer) * radialBias;
        const len = Math.hypot(vx, vy) || 1;
        enemy.vel.x = (vx / len) * moveSpeed;
        enemy.vel.y = (vy / len) * moveSpeed;
        enemy.angle = angleToPlayer;
        break;
      }

      case 'Dodger': {
        // Active bullet-sensing lateral dash-sidestepper!
        aux.dashCooldown = Math.max(0, aux.dashCooldown - scaledDt);
        if (aux.dashTimer > 0) {
          aux.dashTimer = Math.max(0, aux.dashTimer - scaledDt);
          const dashMult = profile.dashSpeedMultiplier ?? 2.15;
          enemy.vel.x = aux.dashDirX * moveSpeed * dashMult;
          enemy.vel.y = aux.dashDirY * moveSpeed * dashMult;
        } else {
          const threat = aux.dashCooldown <= 0
            ? findThreateningPlayerBullet(state, enemy, ENEMY_AI_CONSTANTS.dodgerDetectRadius)
            : null;
          if (threat || (aux.dashCooldown <= 0 && dist < 10.5 && enemy.aiTimer > 1.0)) {
            const refAngle = threat ? Math.atan2(threat.vel.y, threat.vel.x) : angleToPlayer;
            const side = nextRand(state) < 0.5 ? 1 : -1;
            aux.dashDirX = -Math.sin(refAngle) * side;
            aux.dashDirY = Math.cos(refAngle) * side;
            aux.dashTimer = ENEMY_AI_CONSTANTS.dodgerDashDuration;
            aux.dashCooldown = ENEMY_AI_CONSTANTS.dodgerDashCooldown / patternSpeed;
            emit({ type: 'sfx', sfx: 'PlayerDashSwoosh', pos: { ...enemy.pos }, volume: 0.4 });
          } else {
            const flipSign = Math.floor(enemy.aiTimer / 1.6 + i) % 2 === 0 ? 1 : -1;
            const vx = -Math.sin(angleToPlayer) * flipSign + Math.cos(angleToPlayer) * (dist > 8.0 ? 0.45 : -0.35);
            const vy = Math.cos(angleToPlayer) * flipSign + Math.sin(angleToPlayer) * (dist > 8.0 ? 0.45 : -0.35);
            const len = Math.hypot(vx, vy) || 1;
            enemy.vel.x = (vx / len) * moveSpeed;
            enemy.vel.y = (vy / len) * moveSpeed;
          }
        }
        enemy.angle = angleToPlayer;
        break;
      }

      case 'Sneaker': {
        // Vanish + flank teleport + exact 0.5s aiSneakAppear materialization telegraph -> dark ambush!
        aux.sneakStateTimer -= scaledDt;
        if (aux.sneakState === 'combat') {
          enemy.hidden = false;
          const strafeSign = i % 2 === 0 ? 1 : -1;
          enemy.vel.x = -Math.sin(angleToPlayer) * moveSpeed * 0.6 * strafeSign;
          enemy.vel.y = Math.cos(angleToPlayer) * moveSpeed * 0.6 * strafeSign;
          enemy.angle = angleToPlayer;

          if (aux.sneakStateTimer <= 0) {
            aux.sneakState = 'vanished';
            aux.sneakStateTimer = ENEMY_AI_CONSTANTS.sneakVanishDuration / patternSpeed;
            enemy.hidden = true;
            enemy.vel.x = 0;
            enemy.vel.y = 0;
            emit({ type: 'sfx', sfx: 'Teleport', pos: { ...enemy.pos }, volume: 0.35 });
          }
        } else if (aux.sneakState === 'vanished') {
          enemy.hidden = true;
          enemy.vel.x = 0;
          enemy.vel.y = 0;
          suppressRegularFire = true;

          if (aux.sneakStateTimer <= 0) {
            // Reappear at flanking ambush arc behind/beside player with aiSneakAppear = 0.5s telegraph
            const blinkAngle = angleToPlayer + Math.PI + (nextRand(state) - 0.5) * 1.5;
            const blinkDist = 6.0;
            enemy.pos.x = px + Math.cos(blinkAngle) * blinkDist;
            enemy.pos.y = py + Math.sin(blinkAngle) * blinkDist;
            enemy.prevPos.x = enemy.pos.x;
            enemy.prevPos.y = enemy.pos.y;
            resolveEnemyObstacles(enemy, scene, state);

            enemy.hidden = false;
            aux.sneakState = 'appearing';
            aux.sneakStateTimer = ENEMY_AI_CONSTANTS.sneakAppearDuration; // exact 0.5s retail aiSneakAppear!
            enemy.angle = Math.atan2(py - enemy.pos.y, px - enemy.pos.x);
            emit({ type: 'sfx', sfx: 'Teleport', pos: { ...enemy.pos }, volume: 0.55 });
          }
        } else {
          // Appearing telegraph (0.5s): visible, locking aim, then unleashes ambush volley!
          enemy.hidden = false;
          enemy.vel.x *= 0.8;
          enemy.vel.y *= 0.8;
          enemy.angle = angleToPlayer;
          suppressRegularFire = true;

          if (aux.sneakStateTimer <= 0) {
            aux.sneakState = 'combat';
            aux.sneakStateTimer = ENEMY_AI_CONSTANTS.sneakCombatDuration / patternSpeed;
            triggerImmediateFire = true;
            enemy.fireCooldown = fireInterval;
          }
        }
        break;
      }

      case 'Slider': {
        // Fast linear dasher with frontal shield locked forward!
        aux.slideTimer -= scaledDt;
        if (aux.slideState === 'aim') {
          enemy.vel.x *= 0.8;
          enemy.vel.y *= 0.8;
          enemy.angle = angleToPlayer;
          enemy.shieldAngle = angleToPlayer;
          aux.slideAngle = angleToPlayer;
          if (aux.slideTimer <= 0) {
            aux.slideState = 'slide';
            aux.slideTimer = 0.62;
            const mult = profile.dashSpeedMultiplier ?? 2.25;
            enemy.vel.x = Math.cos(aux.slideAngle) * moveSpeed * mult;
            enemy.vel.y = Math.sin(aux.slideAngle) * moveSpeed * mult;
            emit({ type: 'sfx', sfx: 'PlayerDashSwoosh', pos: { ...enemy.pos }, volume: 0.45 });
          }
        } else if (aux.slideState === 'slide') {
          enemy.angle = aux.slideAngle;
          enemy.shieldAngle = aux.slideAngle;
          if (aux.slideTimer <= 0) {
            aux.slideState = 'recover';
            aux.slideTimer = 0.55 / patternSpeed;
            if (fadedIn) triggerImmediateFire = true;
          }
        } else {
          enemy.vel.x *= 0.82;
          enemy.vel.y *= 0.82;
          enemy.angle = angleToPlayer;
          enemy.shieldAngle = angleToPlayer;
          if (aux.slideTimer <= 0) {
            aux.slideState = 'aim';
            aux.slideTimer = 0.72 / patternSpeed;
          }
        }
        break;
      }

      case 'Frogger': {
        // Leaping water/swamp hopper: high-arc bound -> landing splash volley!
        const hopCycle = 1.38 / patternSpeed;
        const hopPhase = enemy.aiTimer % hopCycle;
        const airborne = hopPhase < hopCycle * 0.42;
        if (airborne) {
          const mult = profile.dashSpeedMultiplier ?? 1.55;
          enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * mult;
          enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * mult;
          aux.froggerWasAirborne = true;
        } else {
          enemy.vel.x *= 0.76;
          enemy.vel.y *= 0.76;
          if (aux.froggerWasAirborne) {
            aux.froggerWasAirborne = false;
            if (fadedIn) {
              triggerImmediateFire = true;
              enemy.fireCooldown = fireInterval;
            }
          }
        }
        enemy.angle = angleToPlayer;
        break;
      }

      case 'Stroller':
      case 'Bouncer': {
        // Constant-speed diagonal glider; Bouncer spins rapidly & fires on wall ricochet!
        if (Math.hypot(enemy.vel.x, enemy.vel.y) < 0.5) {
          const diagIdx = Math.floor(nextRand(state) * 4);
          const diagAngle = Math.PI * 0.25 + diagIdx * (Math.PI * 0.5);
          enemy.vel.x = Math.cos(diagAngle) * moveSpeed;
          enemy.vel.y = Math.sin(diagAngle) * moveSpeed;
        } else {
          const curSpeed = Math.hypot(enemy.vel.x, enemy.vel.y);
          enemy.vel.x = (enemy.vel.x / curSpeed) * moveSpeed;
          enemy.vel.y = (enemy.vel.y / curSpeed) * moveSpeed;
        }
        enemy.angle += scaledDt * (enemy.family === 'Bouncer' ? 4.4 : 2.1) * patternSpeed;
        aux.bounceFireCooldown = Math.max(0, aux.bounceFireCooldown - scaledDt);
        break;
      }

      case 'Piercer':
      case 'Fisher': {
        // Sniper / Lure-hook ranged kite keeping 8.5–13.5u spacing
        const minR = enemy.family === 'Piercer' ? 9.0 : 8.0;
        const maxR = enemy.family === 'Piercer' ? 14.0 : 12.5;
        if (dist < minR) {
          enemy.vel.x = -Math.cos(angleToPlayer) * moveSpeed * 0.92;
          enemy.vel.y = -Math.sin(angleToPlayer) * moveSpeed * 0.92;
        } else if (dist > maxR) {
          enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * 0.75;
          enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * 0.75;
        } else {
          // Fisher weaves gently sideways while baiting; Piercer holds steady lock
          if (enemy.family === 'Fisher') {
            const sway = Math.sin(enemy.aiTimer * 2.0 + i);
            enemy.vel.x = -Math.sin(angleToPlayer) * moveSpeed * 0.55 * sway;
            enemy.vel.y = Math.cos(angleToPlayer) * moveSpeed * 0.55 * sway;
          } else {
            enemy.vel.x *= 0.84;
            enemy.vel.y *= 0.84;
          }
        }
        enemy.angle = angleToPlayer;
        break;
      }

      case 'Busher':
      case 'Jarrer': {
        // Disguised ambushers popping out on proximity or damage
        const triggerDist =
          enemy.family === 'Busher'
            ? ENEMY_AI_CONSTANTS.bushAmbushRadius
            : ENEMY_AI_CONSTANTS.jarAmbushRadius;
        if (enemy.hidden) {
          if (dist < triggerDist || enemy.hp < enemy.maxHp) {
            enemy.hidden = false;
            enemy.fireCooldown = 0.18;
            emit({ type: 'sfx', sfx: 'PlayerDashSwoosh', pos: { ...enemy.pos }, volume: 0.65 });
          } else {
            enemy.vel.x = 0;
            enemy.vel.y = 0;
            continue;
          }
        }
        const hopAngle = angleToPlayer + Math.sin(enemy.aiTimer * (enemy.family === 'Jarrer' ? 3.4 : 2.2) + i) * 0.95;
        enemy.vel.x = Math.cos(hopAngle) * moveSpeed * 0.8;
        enemy.vel.y = Math.sin(hopAngle) * moveSpeed * 0.8;
        enemy.angle = angleToPlayer;
        break;
      }

      case 'Squider':
      case 'Crosser':
      case 'Timber': {
        if (enemy.family === 'Timber') {
          // Slow inexorable armored sentinel
          enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * (dist > 4.2 ? 0.55 : 0.15);
          enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * (dist > 4.2 ? 0.55 : 0.15);
          enemy.angle += scaledDt * 0.75 * patternSpeed;
        } else if (enemy.family === 'Crosser') {
          // Steady orbital drift with rhythmic Tourniquet spin
          const driftAngle = enemy.aiTimer * 0.95 + i * 1.4;
          enemy.vel.x = Math.cos(driftAngle) * moveSpeed * 0.65 + Math.cos(angleToPlayer) * moveSpeed * 0.2;
          enemy.vel.y = Math.sin(driftAngle * 0.8) * moveSpeed * 0.65 + Math.sin(angleToPlayer) * moveSpeed * 0.2;
          enemy.angle += scaledDt * 1.85 * patternSpeed;
        } else {
          // Squider sinuous pulsing float
          const driftAngle = enemy.aiTimer * 1.25 + i * 1.3;
          enemy.vel.x = Math.cos(driftAngle) * moveSpeed * 0.72 + Math.cos(angleToPlayer) * moveSpeed * 0.28;
          enemy.vel.y = Math.sin(driftAngle * 0.75) * moveSpeed * 0.72 + Math.sin(angleToPlayer) * moveSpeed * 0.28;
          enemy.angle += scaledDt * 1.25 * patternSpeed;
        }
        break;
      }

      case 'Blober': {
        // Elastic squash-pulse approach toward player
        const pulse = 0.45 + 0.55 * Math.abs(Math.sin(enemy.aiTimer * 3.1 * patternSpeed));
        enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * pulse;
        enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * pulse;
        enemy.angle = angleToPlayer;
        break;
      }

      case 'Junker': {
        // Heavy armored scrap-lobber maintaining frontal EnemyShield toward player
        enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * (dist > 5.0 ? 0.78 : -0.18);
        enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * (dist > 5.0 ? 0.78 : -0.18);
        enemy.angle = angleToPlayer;
        enemy.shieldAngle = angleToPlayer;
        break;
      }
    }

    // Apply movement & wall bounce
    enemy.pos.x += enemy.vel.x * scaledDt;
    enemy.pos.y += enemy.vel.y * scaledDt;
    const didBounce = resolveEnemyObstacles(enemy, scene, state);

    // Bouncer wall-ricochet bullet-spinner burst!
    if (enemy.family === 'Bouncer' && didBounce && fadedIn && aux.bounceFireCooldown <= 0) {
      aux.bounceFireCooldown = 0.45 / patternSpeed;
      triggerImmediateFire = true;
    }

    // ---- Firing Patterns ----
    if (!fadedIn || def.burstCount <= 0 || enemy.hidden) continue;

    if (triggerImmediateFire) {
      const aimed = computeAimAngleWithLead(enemy, state, bulletSpeed, diff.enemyAnticipationFactor);
      fireFamilyPattern(state, enemy, aimed, bulletSpeed, aux);
      continue;
    }

    if (suppressRegularFire) continue;

    enemy.fireCooldown -= scaledDt;
    if (enemy.fireCooldown <= 0) {
      enemy.fireCooldown = fireInterval * (0.9 + nextRand(state) * 0.2);
      const aimed = computeAimAngleWithLead(enemy, state, bulletSpeed, diff.enemyAnticipationFactor);
      fireFamilyPattern(state, enemy, aimed, bulletSpeed, aux);
    }
  }
}

/** Helper to read tier accent color for effects without importing renderer code */
export function getEnemyAccentColor(enemy: EnemyEntity): HexColor {
  return getEnemyTierColors(enemy.tier).accent;
}
