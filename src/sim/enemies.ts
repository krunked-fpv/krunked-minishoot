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
import { getEnemyDef, getEnemyRadius, getEnemyTierColors } from '../data/enemies';
import { getSceneDef } from '../data/scenes';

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
    if (
      obs.layer !== SR_LAYERS.Block &&
      obs.layer !== SR_LAYERS.BlockAlways &&
      obs.layer !== SR_LAYERS.BlockNotBullet
    ) {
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
): void {
  const safeCount = Math.max(1, count);
  if (safeCount === 1) {
    spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, baseAngle, speed, kind);
    return;
  }
  if (spreadDeg >= 355) {
    const step = (Math.PI * 2) / safeCount;
    for (let i = 0; i < safeCount; i++) {
      spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, baseAngle + step * i, speed, kind);
    }
    return;
  }
  const spreadRad = (spreadDeg * Math.PI) / 180;
  const start = baseAngle - spreadRad * 0.5;
  const step = spreadRad / (safeCount - 1);
  for (let i = 0; i < safeCount; i++) {
    spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, start + step * i, speed, kind);
  }
}

/**
 * Pure deterministic 50Hz enemy AI step for all 20 active families + Dungeon5BulletBlocker.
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
    const dx = px - enemy.pos.x;
    const dy = py - enemy.pos.y;
    const dist = Math.hypot(dx, dy);
    const angleToPlayer = Math.atan2(dy, dx);
    const moveSpeed = def.moveSpeed * diff.enemyMovingSpeedMultiplier;
    const bulletSpeed = def.bulletSpeed * diff.enemyBulletSpeedMultiplier;
    const fireInterval = Math.max(0.32, def.fireInterval / diff.enemyFireRateMultiplier);
    const tierBonusBullets = enemy.tier === 3 ? 2 : enemy.tier === 2 ? 1 : 0;

    // Sleep enemies far outside engagement radius (keeps Overworld calm & snappy)
    const aggroRange = state.arena.active ? 40 : 18.5;
    if (dist > aggroRange && !enemy.invincibleBlocker) {
      enemy.vel.x *= 0.85;
      enemy.vel.y *= 0.85;
      continue;
    }

    // Brief 0.35s fade-in telegraph before opening fire
    const fadedIn = enemy.aiTimer >= 0.35;

    // ---- Movement & Behavior State Machine ----
    switch (def.aiKind) {
      case 'bullet_blocker': {
        // Invincible Dungeon5 patrol sentinel
        const patrolAngle = enemy.aiTimer * 0.9;
        const targetX = enemy.spawnPos.x + Math.cos(patrolAngle) * 4.5;
        const targetY = enemy.spawnPos.y + Math.sin(patrolAngle) * 2.5;
        enemy.vel.x = (targetX - enemy.pos.x) * 2.4;
        enemy.vel.y = (targetY - enemy.pos.y) * 2.4;
        enemy.angle = angleToPlayer;
        enemy.shieldAngle = angleToPlayer;
        break;
      }

      case 'follow_shoot': {
        // Shooter, Doubler, Spitter: maintain crisp sweet-spot range + gentle weave
        const preferred = enemy.family === 'Doubler' ? 7.5 : 6.5;
        let dirX = 0;
        let dirY = 0;
        if (dist > preferred + 1.2) {
          dirX = Math.cos(angleToPlayer);
          dirY = Math.sin(angleToPlayer);
        } else if (dist < preferred - 1.5) {
          dirX = -Math.cos(angleToPlayer) * 0.85;
          dirY = -Math.sin(angleToPlayer) * 0.85;
        }
        const weaveDir = Math.sin(enemy.aiTimer * 1.8 + i) >= 0 ? 1 : -1;
        const strafeX = -Math.sin(angleToPlayer) * 0.55 * weaveDir;
        const strafeY = Math.cos(angleToPlayer) * 0.55 * weaveDir;
        const len = Math.hypot(dirX + strafeX, dirY + strafeY) || 1;
        enemy.vel.x = ((dirX + strafeX) / len) * moveSpeed;
        enemy.vel.y = ((dirY + strafeY) / len) * moveSpeed;
        enemy.angle = angleToPlayer;
        break;
      }

      case 'charge_ram': {
        // Creeper: stalk -> wind-up -> burst lunge!
        const cycle = enemy.aiTimer % 2.4;
        if (cycle < 1.2) {
          enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * 0.65;
          enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * 0.65;
          enemy.angle = angleToPlayer;
          enemy.aiPhase = 0;
        } else if (cycle < 1.55) {
          // Anticipation telegraph before pounce
          enemy.vel.x *= 0.8;
          enemy.vel.y *= 0.8;
          enemy.angle = angleToPlayer;
          enemy.aiPhase = 1;
        } else {
          if (enemy.aiPhase !== 2) {
            enemy.aiPhase = 2;
            enemy.vel.x = Math.cos(enemy.angle) * moveSpeed * 1.85;
            enemy.vel.y = Math.sin(enemy.angle) * moveSpeed * 1.85;
          }
        }
        break;
      }

      case 'strafe_dodge': {
        // Fighter, Dodger: agile circling strafer with periodic direction flips
        const flipSign = Math.floor(enemy.aiTimer / 1.9 + i * 0.37) % 2 === 0 ? 1 : -1;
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

      case 'grid_bounce': {
        // Stroller, Bouncer: diagonal constant-speed glider bouncing off walls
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
        enemy.angle += scaledDt * 2.2;
        break;
      }

      case 'sniper_laser': {
        // Piercer, Fisher: keep long distance, telegraph aim lock, launch fast lance
        if (dist < 8.5) {
          enemy.vel.x = -Math.cos(angleToPlayer) * moveSpeed * 0.9;
          enemy.vel.y = -Math.sin(angleToPlayer) * moveSpeed * 0.9;
        } else if (dist > 13.5) {
          enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * 0.7;
          enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * 0.7;
        } else {
          enemy.vel.x *= 0.86;
          enemy.vel.y *= 0.86;
        }
        enemy.angle = angleToPlayer;
        break;
      }

      case 'bush_ambush': {
        // Busher, Jarrer: disguised until player closes within 9.5u or damaged
        if (enemy.hidden) {
          if (dist < 9.5 || enemy.hp < enemy.maxHp) {
            enemy.hidden = false;
            enemy.fireCooldown = 0.25;
            emit({ type: 'sfx', sfx: 'PlayerDashSwoosh', pos: { ...enemy.pos }, volume: 0.65 });
          } else {
            enemy.vel.x = 0;
            enemy.vel.y = 0;
            continue;
          }
        }
        // Subtle hop/shuffle while exposed
        const hopAngle = angleToPlayer + Math.sin(enemy.aiTimer * 2.4) * 0.8;
        enemy.vel.x = Math.cos(hopAngle) * moveSpeed * 0.75;
        enemy.vel.y = Math.sin(hopAngle) * moveSpeed * 0.75;
        enemy.angle = angleToPlayer;
        break;
      }

      case 'radial_turret': {
        // Squider, Crosser, Timber: steady rhythmic drift + rotating emitter array
        if (enemy.family === 'Timber') {
          enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * 0.35;
          enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * 0.35;
        } else {
          const driftAngle = enemy.aiTimer * 1.15 + i * 1.3;
          enemy.vel.x = Math.cos(driftAngle) * moveSpeed * 0.7 + Math.cos(angleToPlayer) * moveSpeed * 0.25;
          enemy.vel.y = Math.sin(driftAngle * 0.7) * moveSpeed * 0.7 + Math.sin(angleToPlayer) * moveSpeed * 0.25;
        }
        enemy.angle += scaledDt * (enemy.family === 'Crosser' ? 1.65 : 1.1);
        break;
      }

      case 'blob_split': {
        // Blober: elastic pulse drift toward player
        const pulse = 0.55 + 0.45 * Math.abs(Math.sin(enemy.aiTimer * 3.0));
        enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * pulse;
        enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * pulse;
        enemy.angle = angleToPlayer;
        break;
      }

      case 'sneak_teleport': {
        // Sneaker: periodic blink behind/flanking player
        if (enemy.aiTimer - enemy.aiPhase * 2.8 >= 2.8) {
          enemy.aiPhase += 1;
          const blinkAngle = angleToPlayer + Math.PI + (nextRand(state) - 0.5) * 1.4;
          const blinkDist = 6.2;
          enemy.pos.x = px + Math.cos(blinkAngle) * blinkDist;
          enemy.pos.y = py + Math.sin(blinkAngle) * blinkDist;
          enemy.prevPos.x = enemy.pos.x;
          enemy.prevPos.y = enemy.pos.y;
          resolveEnemyObstacles(enemy, scene, state);
          enemy.fireCooldown = Math.min(enemy.fireCooldown, 0.35);
          emit({ type: 'sfx', sfx: 'Teleport', pos: { ...enemy.pos }, volume: 0.45 });
        } else {
          enemy.vel.x = Math.cos(angleToPlayer + Math.PI * 0.5) * moveSpeed * 0.5;
          enemy.vel.y = Math.sin(angleToPlayer + Math.PI * 0.5) * moveSpeed * 0.5;
        }
        enemy.angle = angleToPlayer;
        break;
      }

      case 'shield_front': {
        // Slider, Junker: advances steadily keeping directional EnemyShield facing player
        enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * (dist > 4.5 ? 0.8 : -0.2);
        enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * (dist > 4.5 ? 0.8 : -0.2);
        enemy.angle = angleToPlayer;
        enemy.shieldAngle = angleToPlayer;
        break;
      }

      case 'hopper_jump': {
        // Frogger: rhythmic bounds toward player with landing pauses
        const hopPhase = enemy.aiTimer % 1.4;
        if (hopPhase < 0.55) {
          enemy.vel.x = Math.cos(angleToPlayer) * moveSpeed * 1.35;
          enemy.vel.y = Math.sin(angleToPlayer) * moveSpeed * 1.35;
        } else {
          enemy.vel.x *= 0.78;
          enemy.vel.y *= 0.78;
        }
        enemy.angle = angleToPlayer;
        break;
      }
    }

    // Apply movement & wall bounce
    enemy.pos.x += enemy.vel.x * scaledDt;
    enemy.pos.y += enemy.vel.y * scaledDt;
    resolveEnemyObstacles(enemy, scene, state);

    // ---- Firing Patterns ----
    if (!fadedIn || def.burstCount <= 0) continue;

    enemy.fireCooldown -= scaledDt;
    if (enemy.fireCooldown <= 0) {
      enemy.fireCooldown = fireInterval * (0.9 + nextRand(state) * 0.2);
      const aimed = computeAimAngleWithLead(enemy, state, bulletSpeed, diff.enemyAnticipationFactor);

      if (enemy.family === 'Crosser') {
        // Alternating + and x rotating 4-way cross volley
        const crossOffset = (enemy.aiPhase % 4) * (Math.PI / 8);
        enemy.aiPhase += 1;
        fireFan(state, enemy, crossOffset, 4 + (enemy.tier === 3 ? 4 : 0), 360, bulletSpeed, def.bulletKind);
      } else if (enemy.family === 'Squider' || enemy.family === 'Busher' || enemy.family === 'Timber' || enemy.family === 'Blober' || enemy.family === 'Jarrer') {
        const ringCount = def.burstCount + tierBonusBullets * 2;
        const spinOffset = enemy.angle;
        fireFan(state, enemy, spinOffset, ringCount, 360, bulletSpeed, def.bulletKind);
      } else if (enemy.family === 'Stroller' || enemy.family === 'Bouncer') {
        const offset = enemy.aiPhase % 2 === 0 ? 0 : Math.PI * 0.25;
        enemy.aiPhase += 1;
        fireFan(state, enemy, offset, def.burstCount + tierBonusBullets, 360, bulletSpeed, def.bulletKind);
      } else if (enemy.family === 'Piercer' || enemy.family === 'Fisher') {
        // High-speed 3-round staggered sniper stream
        for (let k = 0; k < def.burstCount; k++) {
          const speedScale = 0.88 + k * 0.1;
          const jitter = ((k - (def.burstCount - 1) * 0.5) * def.spreadDeg * Math.PI) / 180;
          spawnEnemyBullet(state, enemy.pos.x, enemy.pos.y, aimed + jitter, bulletSpeed * speedScale, def.bulletKind, 34);
        }
      } else if (enemy.family === 'Doubler') {
        // Twin crisp parallel/angled bolts
        const perpX = -Math.sin(aimed) * 0.34;
        const perpY = Math.cos(aimed) * 0.34;
        spawnEnemyBullet(state, enemy.pos.x + perpX, enemy.pos.y + perpY, aimed - 0.06, bulletSpeed, def.bulletKind);
        spawnEnemyBullet(state, enemy.pos.x - perpX, enemy.pos.y - perpY, aimed + 0.06, bulletSpeed, def.bulletKind);
      } else {
        const count = def.burstCount + (enemy.tier === 3 ? 2 : 0);
        const spread = count > 1 ? Math.max(def.spreadDeg, 16) : 0;
        fireFan(state, enemy, aimed, count, spread, bulletSpeed, def.bulletKind);
      }
    }
  }
}

/** Helper to read tier accent color for effects without importing renderer code */
export function getEnemyAccentColor(enemy: EnemyEntity): HexColor {
  return getEnemyTierColors(enemy.tier).accent;
}
