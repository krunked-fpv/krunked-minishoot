import {
  COMBAT_CONSTANTS,
  DIFFICULTY_MODIFIERS,
  type BossPartState,
  type BossPatternKind,
  type BossRuntimeState,
  type BulletKind,
  type MusicClipId,
  type SimEvent,
  type SimState,
} from '../contracts';
import { getBiomeProfile } from '../data/biomes';
import { getBossChoreography, getBossDef, getBossesInScene } from '../data/bosses';
import { getSceneDef } from '../data/scenes';
import { createEnemyEntity, spawnEnemyBullet } from './enemies';

/** Local pure deterministic xorshift32 mutating state.rngState (zero Math.random). */
function nextRand(state: SimState): number {
  let x = state.rngState | 0;
  if (x === 0) x = 0x517cc1b7;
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

function getBossMusicClip(bossId: string, form: 1 | 2): MusicClipId {
  const def = getBossDef(bossId);
  if (!def) return 'Boss';
  if (def.isTrueLastBoss) return 'BossTrueLast';
  if (def.isFinalBoss) return form === 2 ? 'BossFinalB' : 'BossFinalA';
  if (def.category === 'temple_boss') return 'BossTemple';
  if (bossId.includes('Darker')) return 'BossDarker';
  if (def.isMiniBoss) return 'BossMini';
  return 'Boss';
}

function createBossParts(bossId: string, maxHp: number): BossPartState[] {
  const choreo = getBossChoreography(bossId);
  if (choreo.externalPartCount <= 0) return [];
  const partHp = Math.max(40, Math.round(maxHp * 0.22));
  const offsets = [
    { id: 'turret_left', x: -1.8, y: 0.4 },
    { id: 'turret_right', x: 1.8, y: 0.4 },
    { id: 'core_crown', x: 0, y: 1.9 },
  ];
  return offsets.slice(0, choreo.externalPartCount).map((entry) => ({
    id: entry.id,
    localOffset: { x: entry.x, y: entry.y },
    radius: 0.72,
    hp: partHp,
    maxHp: partHp,
    destroyed: false,
  }));
}

/**
 * Spawns a registered boss into `state.activeBoss` with exact difficulty-scaled retail runtimeHp.
 */
export function spawnBossIntoState(
  state: SimState,
  bossId: string,
  emit: (ev: SimEvent) => void = () => {},
  overridePos?: { x: number; y: number },
): BossRuntimeState | null {
  const def = getBossDef(bossId);
  if (!def) return null;

  const diff = DIFFICULTY_MODIFIERS[state.difficulty];
  const scaledHp = Math.max(1, Math.round(def.runtimeHp * diff.enemyHpMultiplier));
  const pos = overridePos ? { x: overridePos.x, y: overridePos.y } : { x: def.spawnPos.x, y: def.spawnPos.y };

  const runtime: BossRuntimeState = {
    bossId: def.id,
    displayName: def.displayName,
    pos: { x: pos.x, y: pos.y },
    prevPos: { x: pos.x, y: pos.y },
    vel: { x: 0, y: 0 },
    angle: -Math.PI * 0.5,
    radius: def.radius,
    hp: scaledHp,
    maxHp: scaledHp,
    form: 1,
    phaseIndex: 0,
    totalPhases: Math.max(1, def.phases.length),
    fakeDeathTriggered: false,
    invincibleBetweenPhases: false,
    phaseRecoveryTimer: 0.65, // Short dramatic arrival pause
    patternTimer: 0,
    fireCooldown: 0.5,
    hitFlashTimer: 0,
    stunTimer: 0,
    parts: createBossParts(def.id, scaledHp),
    defeated: false,
  };

  state.activeBoss = runtime;
  const clip = getBossMusicClip(def.id, 1);
  state.activeMusicClip = clip;

  emit({ type: 'boss_started', bossId: def.id, displayName: def.displayName });
  emit({ type: 'sfx', sfx: 'BossAppear', pos: { ...pos } });
  emit({ type: 'music_change', clip, crossfadeSeconds: 0.6 });
  emit({ type: 'camera_shake', strength: 0.35, duration: 0.5 });

  return runtime;
}

/**
 * Knockback helper respecting retail rule:
 * Only Dungeon1_Boss1 takes player knockback; all other bosses have mass 1000 immunity.
 */
export function applyBossKnockback(
  state: SimState,
  impulseX: number,
  impulseY: number,
): void {
  const boss = state.activeBoss;
  if (!boss || boss.defeated) return;
  const choreo = getBossChoreography(boss.bossId);
  if (!choreo.knockbackEnabled) return;
  boss.vel.x += impulseX * 0.45;
  boss.vel.y += impulseY * 0.45;
}

function clearEnemyBullets(state: SimState): void {
  state.bullets = state.bullets.filter((b) => b.fromPlayer);
}

function fireBossPattern(
  state: SimState,
  boss: BossRuntimeState,
  pattern: BossPatternKind,
  bulletSpeed: number,
  isSecondary: boolean,
): void {
  const choreo = getBossChoreography(boss.bossId);
  const dx = state.player.pos.x - boss.pos.x;
  const dy = state.player.pos.y - boss.pos.y;
  const angleToPlayer = Math.atan2(dy, dx);
  const scale = isSecondary ? 0.85 : 1.0;

  switch (pattern) {
    case 'spiral_barrage': {
      // Iconic counter-rotating crystal spiral (4 arms, or 6 on higher phases / Form 2)
      const arms = boss.phaseIndex >= 3 || boss.form === 2 ? 6 : 4;
      const spinDir = boss.phaseIndex % 2 === 0 ? 1 : -1;
      const baseAngle = boss.patternTimer * 2.1 * spinDir + (isSecondary ? Math.PI / arms : 0);
      const kind: BulletKind = boss.form === 2 ? 'enemy_dark' : isSecondary ? 'enemy_small' : 'enemy_medium';
      for (let a = 0; a < arms; a++) {
        const theta = baseAngle + (a / arms) * Math.PI * 2;
        spawnEnemyBullet(
          state,
          boss.pos.x + Math.cos(theta) * (boss.radius * 0.55),
          boss.pos.y + Math.sin(theta) * (boss.radius * 0.55),
          theta,
          bulletSpeed * scale,
          kind,
          36,
        );
      }
      break;
    }

    case 'aimed_fan': {
      const count = isSecondary ? 3 : 5 + Math.min(4, boss.phaseIndex);
      const spreadRad = ((isSecondary ? 34 : 62) * Math.PI) / 180;
      const start = angleToPlayer - spreadRad * 0.5;
      const step = count > 1 ? spreadRad / (count - 1) : 0;
      const kind: BulletKind = isSecondary ? 'enemy_small' : 'enemy_aimed';
      for (let i = 0; i < count; i++) {
        const theta = start + step * i;
        spawnEnemyBullet(state, boss.pos.x, boss.pos.y, theta, bulletSpeed * 1.08 * scale, kind, 36);
      }
      break;
    }

    case 'ring_pulse': {
      // Supports exact 32-emitter ring with blk=2 dodging gaps (MinibossBusher!) & Boss1 gap rings
      const emitters = Math.max(12, choreo.ringEmitters);
      const gapBlocks = choreo.ringGapBlocks;
      const spinOffset = boss.patternTimer * 0.72;
      const gapInterval = gapBlocks > 0 ? Math.max(4, Math.floor(emitters / 4)) : 0;
      const kind: BulletKind = boss.bossId.includes('Scarab') ? 'enemy_aimed' : 'enemy_medium';

      for (let i = 0; i < emitters; i++) {
        if (gapBlocks > 0 && gapInterval > 0) {
          const slotInQuad = i % gapInterval;
          if (slotInQuad < gapBlocks) continue;
        }
        const theta = spinOffset + (i / emitters) * Math.PI * 2;
        spawnEnemyBullet(
          state,
          boss.pos.x + Math.cos(theta) * (boss.radius * 0.65),
          boss.pos.y + Math.sin(theta) * (boss.radius * 0.65),
          theta,
          bulletSpeed * 0.92 * scale,
          kind,
          38,
        );
      }
      break;
    }

    case 'charge_dash': {
      // Snaker / Boss2 sweeping lunge + trailing burst fan
      const dashSpeed = choreo.moveSpeed * 2.35;
      boss.vel.x = Math.cos(angleToPlayer) * dashSpeed;
      boss.vel.y = Math.sin(angleToPlayer) * dashSpeed;
      for (let k = -2; k <= 2; k++) {
        const trailAngle = angleToPlayer + Math.PI + k * 0.28;
        spawnEnemyBullet(state, boss.pos.x, boss.pos.y, trailAngle, bulletSpeed * 0.86, 'enemy_small', 32);
      }
      break;
    }

    case 'cross_beams': {
      // Rotating 4-spoke multi-speed lance cross
      const spokes = boss.form === 2 ? 6 : 4;
      const baseAngle = boss.patternTimer * 0.85;
      for (let s = 0; s < spokes; s++) {
        const theta = baseAngle + (s / spokes) * Math.PI * 2;
        spawnEnemyBullet(state, boss.pos.x, boss.pos.y, theta, bulletSpeed * 0.82, 'enemy_medium', 36);
        spawnEnemyBullet(state, boss.pos.x, boss.pos.y, theta, bulletSpeed * 1.16, 'enemy_big', 36);
      }
      break;
    }

    case 'death_orb_sweep': {
      // Bomb-immune BulletDeath mega-orbs mixed with dodgeable dark orbs
      const orbCount = 3;
      const base = angleToPlayer - 0.52;
      for (let i = 0; i < orbCount; i++) {
        const theta = base + i * 0.52;
        spawnEnemyBullet(state, boss.pos.x, boss.pos.y, theta, bulletSpeed * 0.62, 'enemy_death', 40);
      }
      for (let j = 0; j < 8; j++) {
        const theta = boss.patternTimer * 1.3 + (j / 8) * Math.PI * 2;
        spawnEnemyBullet(state, boss.pos.x, boss.pos.y, theta, bulletSpeed * 0.9, 'enemy_dark', 36);
      }
      break;
    }

    case 'shell_ricochet': {
      // Armored spinning shell burst: heavy orbs alternating with quick aimed spikes
      const count = 12;
      const offset = boss.patternTimer * 1.6;
      for (let i = 0; i < count; i++) {
        const theta = offset + (i / count) * Math.PI * 2;
        spawnEnemyBullet(
          state,
          boss.pos.x,
          boss.pos.y,
          theta,
          bulletSpeed * (i % 2 === 0 ? 0.78 : 1.12),
          i % 2 === 0 ? 'enemy_big' : 'enemy_small',
          36,
        );
      }
      break;
    }

    case 'split_slime': {
      // Elastic slime lob burst — alternating huge & small orbs
      const count = 10;
      const offset = angleToPlayer + Math.sin(boss.patternTimer * 2.0) * 0.4;
      for (let i = 0; i < count; i++) {
        const theta = offset + (i / count) * Math.PI * 2;
        spawnEnemyBullet(
          state,
          boss.pos.x,
          boss.pos.y,
          theta,
          bulletSpeed * (0.72 + (i % 3) * 0.14),
          i % 3 === 0 ? 'enemy_huge' : 'enemy_medium',
          34,
        );
      }
      break;
    }

    case 'summon_adds': {
      // Summon up to 2 helper enemies if scene isn't already crowded + defensive ring
      if (state.enemies.length < 4) {
        const summonAngle = nextRand(state) * Math.PI * 2;
        const spawnX = boss.pos.x + Math.cos(summonAngle) * 4.5;
        const spawnY = boss.pos.y + Math.sin(summonAngle) * 4.5;
        const add = createEnemyEntity(
          {
            id: `${boss.bossId}_add_${++state.nextEntityUid}`,
            family: 'Shooter',
            tier: 1,
            size: 'Small',
            level: 2,
            pos: { x: spawnX, y: spawnY },
          },
          state.difficulty,
        );
        state.enemies.push(add);
      }
      fireBossPattern(state, boss, 'ring_pulse', bulletSpeed, true);
      break;
    }
  }
}

function handleBossDefeat(
  state: SimState,
  boss: BossRuntimeState,
  emit: (ev: SimEvent) => void,
): void {
  const def = getBossDef(boss.bossId);
  const choreo = getBossChoreography(boss.bossId);
  boss.defeated = true;
  boss.hp = 0;
  state.defeatedBosses[boss.bossId] = true;

  // Clear lingering hostile bullets on victory
  clearEnemyBullets(state);

  // Drop celebratory XP & SuperCrystals around defeated boss
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    state.pickups.push({
      id: `boss_xp_${++state.nextEntityUid}`,
      kind: 'XpCrystal',
      amount: Math.round(choreo.rewardXp / 5),
      pos: { x: boss.pos.x + Math.cos(a) * 1.4, y: boss.pos.y + Math.sin(a) * 1.4 },
      vel: { x: Math.cos(a) * 3.2, y: Math.sin(a) * 3.2 },
      magnetized: false,
      age: 0,
    });
  }
  state.pickups.push({
    id: `boss_sc_${++state.nextEntityUid}`,
    kind: 'SuperCrystal',
    amount: choreo.rewardSuperCrystals,
    pos: { x: boss.pos.x, y: boss.pos.y },
    vel: { x: 0, y: -1.8 },
    magnetized: false,
    age: 0,
  });

  emit({ type: 'boss_defeated', bossId: boss.bossId, pos: { ...boss.pos } });
  emit({ type: 'sfx', sfx: 'ExplosionBoss', pos: { ...boss.pos } });
  emit({ type: 'camera_shake', strength: 0.7, duration: 0.85 });
  emit({ type: 'hitstop', duration: 0.35 });
  emit({
    type: 'toast',
    text: `${boss.displayName} defeated!`,
    tone: 'boss',
  });

  if (def?.achievementOnDefeat && !state.achievements[def.achievementOnDefeat]) {
    state.achievements[def.achievementOnDefeat] = true;
    emit({ type: 'achievement_unlocked', achievementId: def.achievementOnDefeat });
  }

  // Restore scene ambient music
  const biomeMusic = getBiomeProfile(state.biome).musicClip;
  state.activeMusicClip = biomeMusic;
  emit({ type: 'music_change', clip: biomeMusic, crossfadeSeconds: 1.0 });

  state.activeBoss = null;
}

/**
 * Pure deterministic 50Hz Boss AI & multi-phase state machine.
 * Handles proximity activation in live scenes, exact phase thresholds,
 * 1.4s between-phase invincibility, bullet clearing, Boss4 fakeDeathAt: 3,
 * knockback dampening (Boss1 only), and full bullet-hell pattern choreography.
 */
export function stepBoss(
  state: SimState,
  dt: number,
  emitOrHooks?: ((ev: SimEvent) => void) | unknown,
  maybeEmit?: (ev: SimEvent) => void,
): void {
  const emit = resolveEmit(emitOrHooks, maybeEmit);

  // 1. Proximity activation for undefeated scene bosses (outside Arena, which spawns bosses directly)
  if (!state.activeBoss && !state.arena.active) {
    const sceneBosses = getBossesInScene(state.sceneId);
    for (const def of sceneBosses) {
      if (state.defeatedBosses[def.id]) continue;
      const dist = Math.hypot(
        state.player.pos.x - def.spawnPos.x,
        state.player.pos.y - def.spawnPos.y,
      );
      if (dist <= 15.5) {
        spawnBossIntoState(state, def.id, emit);
        break;
      }
    }
  }

  const boss = state.activeBoss;
  if (!boss || boss.defeated) return;

  const def = getBossDef(boss.bossId);
  if (!def) return;

  const choreo = getBossChoreography(boss.bossId);
  const diff = DIFFICULTY_MODIFIERS[state.difficulty];
  const slowScale = Math.max(0.1, state.slowMoTimeScale || 1.0);
  const scaledDt = dt * slowScale;

  boss.prevPos.x = boss.pos.x;
  boss.prevPos.y = boss.pos.y;

  if (boss.hitFlashTimer > 0) {
    boss.hitFlashTimer = Math.max(0, boss.hitFlashTimer - dt);
  }

  // 2. Defeat check
  if (boss.hp <= 0) {
    handleBossDefeat(state, boss, emit);
    return;
  }

  // 3. Phase threshold transitions (even thresholds: round(1 - (currPhase + 1)/phases, 2))
  const hpRatio = boss.maxHp > 0 ? boss.hp / boss.maxHp : 0;
  let currentPhase = def.phases[boss.phaseIndex] ?? def.phases[def.phases.length - 1];

  while (
    boss.phaseIndex < def.phases.length - 1 &&
    hpRatio <= currentPhase.hpThresholdRatio
  ) {
    boss.phaseIndex += 1;
    currentPhase = def.phases[boss.phaseIndex];

    const isFakeDeath =
      def.fakeDeathAt !== undefined &&
      boss.phaseIndex === def.fakeDeathAt &&
      !boss.fakeDeathTriggered;

    if (isFakeDeath) {
      boss.fakeDeathTriggered = true;
      boss.form = 2;
      const clip = getBossMusicClip(def.id, 2);
      state.activeMusicClip = clip;
      emit({ type: 'sfx', sfx: 'BossTransformB', pos: { ...boss.pos } });
      emit({ type: 'music_change', clip, crossfadeSeconds: 0.4 });
      emit({ type: 'toast', text: `${boss.displayName} awakens its Second Form!`, tone: 'boss' });
    } else {
      emit({ type: 'sfx', sfx: 'ExplosionCrystal', pos: { ...boss.pos } });
    }

    // Destroy scripted external boss part if tied to this phase
    if (currentPhase.partToDestroy) {
      const part = boss.parts.find((p) => p.id === currentPhase.partToDestroy);
      if (part) {
        part.destroyed = true;
        part.hp = 0;
      }
    }

    if (currentPhase.cleanBulletsOnEnter || isFakeDeath) {
      clearEnemyBullets(state);
    }

    // Between-phase invincibility (1.4s retail constant)
    boss.invincibleBetweenPhases = true;
    boss.phaseRecoveryTimer = COMBAT_CONSTANTS.bossPhaseRecoveryDuration;
    boss.fireCooldown = 0.4;

    emit({
      type: 'boss_phase_changed',
      bossId: boss.bossId,
      phaseIndex: boss.phaseIndex,
      fakeDeath: isFakeDeath || undefined,
    });
    emit({ type: 'camera_shake', strength: isFakeDeath ? 0.55 : 0.3, duration: 0.45 });
  }

  // 4. Phase recovery invincibility countdown
  if (boss.phaseRecoveryTimer > 0) {
    boss.phaseRecoveryTimer = Math.max(0, boss.phaseRecoveryTimer - dt);
    if (boss.phaseRecoveryTimer <= 0) {
      boss.invincibleBetweenPhases = false;
    }
    // Gentle hover back toward arena center during phase recovery
    const anchor = state.arena.active ? { x: 0, y: 10 } : def.spawnPos;
    boss.pos.x += (anchor.x - boss.pos.x) * Math.min(1, dt * 2.5);
    boss.pos.y += (anchor.y - boss.pos.y) * Math.min(1, dt * 2.5);
    boss.vel.x *= 0.85;
    boss.vel.y *= 0.85;
    return;
  }

  // 5. Stun check (e.g., IdolBomb 3.0s stun or BlueBullet)
  if (boss.stunTimer > 0) {
    boss.stunTimer = Math.max(0, boss.stunTimer - dt);
    boss.vel.x *= 0.82;
    boss.vel.y *= 0.82;
    boss.pos.x += boss.vel.x * dt;
    boss.pos.y += boss.vel.y * dt;
    return;
  }

  boss.patternTimer += scaledDt;

  // 6. Boss Movement Choreography (kept cleanly inside arena radius & scene bounds)
  const anchor = state.arena.active ? { x: 0, y: 8 } : def.spawnPos;
  const moveSpeed = choreo.moveSpeed * diff.enemyMovingSpeedMultiplier;
  const dx = state.player.pos.x - boss.pos.x;
  const dy = state.player.pos.y - boss.pos.y;
  boss.angle = Math.atan2(dy, dx);

  if (boss.bossId === 'Overworld_Miniboss_Snaker') {
    // Sinuous high-speed serpentine orbit across the meadow clearing
    const figureX = anchor.x + Math.cos(boss.patternTimer * 1.45) * 9.0;
    const figureY = anchor.y + Math.sin(boss.patternTimer * 2.9) * 5.2;
    boss.vel.x = boss.vel.x * 0.85 + (figureX - boss.pos.x) * 1.4 * 0.15;
    boss.vel.y = boss.vel.y * 0.85 + (figureY - boss.pos.y) * 1.4 * 0.15;
  } else if (boss.bossId === 'Overworld_Miniboss_Busher') {
    // Slow menacing sway at center of forest glade
    const targetX = anchor.x + Math.cos(boss.patternTimer * 0.6) * 3.0;
    const targetY = anchor.y + Math.sin(boss.patternTimer * 0.85) * 2.2;
    boss.vel.x = (targetX - boss.pos.x) * 1.4;
    boss.vel.y = (targetY - boss.pos.y) * 1.4;
  } else {
    // Graceful Lissajous arena patrol (allows Boss1 knockback impulses to blend naturally!)
    const orbitX = anchor.x + Math.cos(boss.patternTimer * 0.78) * Math.min(7.5, choreo.arenaRadius * 0.6);
    const orbitY = anchor.y + Math.sin(boss.patternTimer * 1.12) * Math.min(4.8, choreo.arenaRadius * 0.42);
    const desiredVx = (orbitX - boss.pos.x) * 1.5;
    const desiredVy = (orbitY - boss.pos.y) * 1.5;
    const desiredLen = Math.hypot(desiredVx, desiredVy);
    const clampedVx = desiredLen > moveSpeed ? (desiredVx / desiredLen) * moveSpeed : desiredVx;
    const clampedVy = desiredLen > moveSpeed ? (desiredVy / desiredLen) * moveSpeed : desiredVy;
    const blend = choreo.knockbackEnabled ? 0.12 : 0.25;
    boss.vel.x += (clampedVx - boss.vel.x) * blend;
    boss.vel.y += (clampedVy - boss.vel.y) * blend;
  }

  boss.pos.x += boss.vel.x * scaledDt;
  boss.pos.y += boss.vel.y * scaledDt;

  // Clamp boss smoothly inside arena leash & scene bounds
  const leashDx = boss.pos.x - anchor.x;
  const leashDy = boss.pos.y - anchor.y;
  const leashDist = Math.hypot(leashDx, leashDy);
  if (leashDist > choreo.arenaRadius) {
    boss.pos.x = anchor.x + (leashDx / leashDist) * choreo.arenaRadius;
    boss.pos.y = anchor.y + (leashDy / leashDist) * choreo.arenaRadius;
  }

  const scene = getSceneDef(state.sceneId);
  const pad = 2.5 + boss.radius;
  boss.pos.x = Math.max(scene.bounds.x + pad, Math.min(scene.bounds.x + scene.bounds.w - pad, boss.pos.x));
  boss.pos.y = Math.max(scene.bounds.y + pad, Math.min(scene.bounds.y + scene.bounds.h - pad, boss.pos.y));

  // 7. Bullet-Hell Pattern Firing
  const effectiveInterval = Math.max(
    0.22,
    choreo.baseFireInterval / (currentPhase.fireRateMultiplier * diff.enemyFireRateMultiplier),
  );
  const effectiveBulletSpeed =
    choreo.baseBulletSpeed * currentPhase.bulletSpeedMultiplier * diff.enemyBulletSpeedMultiplier;

  boss.fireCooldown -= scaledDt;
  if (boss.fireCooldown <= 0) {
    boss.fireCooldown = effectiveInterval;
    fireBossPattern(state, boss, currentPhase.pattern, effectiveBulletSpeed, false);

    if (currentPhase.secondaryPattern && Math.floor(boss.patternTimer / effectiveInterval) % 2 === 0) {
      fireBossPattern(state, boss, currentPhase.secondaryPattern, effectiveBulletSpeed, true);
    }
  }
}
