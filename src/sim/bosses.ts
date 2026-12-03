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
import {
  createEnemyEntity,
  registerCurvedBullet,
  spawnEnemyBullet,
  stepCurvedBulletsByOwner,
} from './enemies';
import { checkAchievements } from './progression';

const DEG_TO_RAD = Math.PI / 180;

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

interface BossAuxState {
  volleyIndex: number;
  hopTimer: number;
  hopTargetX: number;
  hopTargetY: number;
  sneakBlinkTimer: number;
  rushTimer: number;
  rushDirX: number;
  rushDirY: number;
}

const bossAuxMap = new WeakMap<BossRuntimeState, BossAuxState>();

function getBossAux(boss: BossRuntimeState): BossAuxState {
  let aux = bossAuxMap.get(boss);
  if (!aux) {
    aux = {
      volleyIndex: 0,
      hopTimer: 1.1,
      hopTargetX: boss.pos.x,
      hopTargetY: boss.pos.y,
      sneakBlinkTimer: 2.8,
      rushTimer: 1.3,
      rushDirX: 0,
      rushDirY: -1,
    };
    bossAuxMap.set(boss, aux);
  }
  return aux;
}

function getBossMusicClip(bossId: string, form: 1 | 2): MusicClipId {
  const def = getBossDef(bossId);
  if (!def) return 'Boss';
  if (def.isTrueLastBoss || bossId === 'CaveArena_Hardcore_BossTrueLast') return 'BossTrueLast';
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
    fireCooldown: 0.45,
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

/**
 * Bespoke signature bullet-hell choreography covering all 21 live bosses!
 */
function fireBespokeBossSignature(
  state: SimState,
  boss: BossRuntimeState,
  pattern: BossPatternKind,
  bulletSpeed: number,
  isSecondary: boolean,
  aux: BossAuxState,
): boolean {
  const diff = DIFFICULTY_MODIFIERS[state.difficulty];
  const dx = state.player.pos.x - boss.pos.x;
  const dy = state.player.pos.y - boss.pos.y;
  const angleToPlayer = Math.atan2(dy, dx);
  const id = boss.bossId;

  // 1. Sheller & Hardcore Sheller: dark aimed bolts + +-35 / +-36 deg twin spirals!
  if (id === 'Overworld_Miniboss_Sheller' || id === 'CaveArena_Hardcore_Sheller') {
    const isHc = id.includes('Hardcore');
    if (pattern === 'shell_ricochet') {
      const spin = boss.patternTimer * (isHc ? 1.9 : 1.55);
      // Twin +-35 deg / +-36 deg dark spirals
      const spiralAngles = [
        spin + 35 * DEG_TO_RAD,
        spin - 35 * DEG_TO_RAD,
        spin + Math.PI + 36 * DEG_TO_RAD,
        spin + Math.PI - 36 * DEG_TO_RAD,
      ];
      for (let i = 0; i < spiralAngles.length; i++) {
        const theta = spiralAngles[i];
        const b = spawnEnemyBullet(state, boss.pos.x, boss.pos.y, theta, bulletSpeed * 0.94, 'enemy_dark', 38);
        registerCurvedBullet(b, {
          owner: 'boss',
          angularVelRad: (i % 2 === 0 ? 1 : -1) * (isHc ? 0.58 : 0.44),
        });
      }
      // Aimed dark triple burst
      const count = isHc ? 5 : 3;
      const spread = isHc ? 38 : 26;
      const start = angleToPlayer - (spread * DEG_TO_RAD) * 0.5;
      const step = (spread * DEG_TO_RAD) / (count - 1);
      for (let k = 0; k < count; k++) {
        spawnEnemyBullet(state, boss.pos.x, boss.pos.y, start + step * k, bulletSpeed * 1.14, 'enemy_dark', 38);
      }
      return true;
    }
  }

  // 2. Blober & Hardcore Blober: sine-wave undulating streams + elastic bursts!
  if (id === 'Cave_Miniboss_Blober' || id === 'CaveArena_Hardcore_Blober') {
    if (pattern === 'split_slime') {
      const streams = boss.phaseIndex >= 1 || id.includes('Hardcore') ? 8 : 6;
      const base = angleToPlayer + (aux.volleyIndex % 2) * (Math.PI / streams);
      for (let s = 0; s < streams; s++) {
        const theta = base + (s / streams) * Math.PI * 2;
        const b = spawnEnemyBullet(
          state,
          boss.pos.x,
          boss.pos.y,
          theta,
          bulletSpeed * (s % 2 === 0 ? 0.95 : 0.78),
          s % 2 === 0 ? 'enemy_huge' : 'enemy_medium',
          36,
        );
        registerCurvedBullet(b, {
          owner: 'boss',
          sineAmp: boss.phaseIndex >= 1 ? 3.2 : 2.3,
          sineFreq: 5.8,
          sinePhase: s * 0.9 + aux.volleyIndex * 0.6,
        });
      }
      return true;
    }
  }

  // 3. Temple2_Miniboss_ScarabB: Boomerang -13.5 curved bullets!
  if (id === 'Temple2_Miniboss_ScarabB') {
    if (!isSecondary && (pattern === 'aimed_fan' || pattern === 'spiral_barrage')) {
      const count = 5 + boss.phaseIndex * 2;
      const spreadDeg = 72 + boss.phaseIndex * 14;
      const spreadRad = spreadDeg * DEG_TO_RAD;
      const start = angleToPlayer - spreadRad * 0.5;
      const step = count > 1 ? spreadRad / (count - 1) : 0;
      for (let k = 0; k < count; k++) {
        const theta = start + step * k;
        const b = spawnEnemyBullet(
          state,
          boss.pos.x,
          boss.pos.y,
          theta,
          bulletSpeed * 1.18,
          k % 2 === 0 ? 'enemy_aimed' : 'enemy_medium',
          44,
        );
        // Retail ScarabB boomerang deceleration (-13.5 units/s^2) curving back across arena!
        registerCurvedBullet(b, {
          owner: 'boss',
          linearAccel: -13.5 * diff.enemyBulletSpeedMultiplier,
          minSignedSpeed: -bulletSpeed * 0.95,
          angularVelRad: (k % 2 === 0 ? 1 : -1) * 0.28,
        });
      }
      return true;
    }
  }

  // 4. Temple3_Miniboss_ScarabC: 40-shot curving golden rings!
  if (id === 'Temple3_Miniboss_ScarabC') {
    if (pattern === 'ring_pulse') {
      const ringCount = 40;
      const curlDir = (aux.volleyIndex + boss.phaseIndex) % 2 === 0 ? 1 : -1;
      const baseAngle = boss.patternTimer * 0.65;
      for (let i = 0; i < ringCount; i++) {
        // Leave 4 narrow breathing lanes on early phases, full 40-shot petal curl on final phase
        if (boss.phaseIndex < 2 && i % 10 === 0) continue;
        const theta = baseAngle + (i / ringCount) * Math.PI * 2;
        const b = spawnEnemyBullet(
          state,
          boss.pos.x + Math.cos(theta) * (boss.radius * 0.6),
          boss.pos.y + Math.sin(theta) * (boss.radius * 0.6),
          theta,
          bulletSpeed * 0.92,
          i % 4 === 0 ? 'enemy_aimed' : 'enemy_medium',
          40,
        );
        registerCurvedBullet(b, {
          owner: 'boss',
          angularVelRad: curlDir * (0.55 + boss.phaseIndex * 0.1),
        });
      }
      return true;
    }
  }

  // 5. Dungeon2_Boss2 & Hardcore Boss2: 25 emitters, Huge spirals + delayed rings!
  if (id === 'Dungeon2_Boss2' || id === 'CaveArena_Hardcore_Boss2') {
    const emitters = 25;
    if (pattern === 'spiral_barrage') {
      // Huge spirals across 5-arm subset of the 25-emitter array
      const arms = 5;
      const spinDir = boss.phaseIndex % 2 === 0 ? 1 : -1;
      const base = boss.patternTimer * 2.2 * spinDir;
      for (let a = 0; a < arms; a++) {
        const theta = base + (a / arms) * Math.PI * 2;
        spawnEnemyBullet(
          state,
          boss.pos.x + Math.cos(theta) * (boss.radius * 0.65),
          boss.pos.y + Math.sin(theta) * (boss.radius * 0.65),
          theta,
          bulletSpeed * 0.92,
          a % 2 === 0 ? 'enemy_huge' : 'enemy_big',
          38,
        );
      }
      return true;
    }
    if (pattern === 'ring_pulse') {
      // 25-emitter delayed ring: blossoms around Boss2, pauses 0.6s, then launches outward!
      const base = boss.patternTimer * 0.55;
      for (let i = 0; i < emitters; i++) {
        const theta = base + (i / emitters) * Math.PI * 2;
        const b = spawnEnemyBullet(
          state,
          boss.pos.x + Math.cos(theta) * (boss.radius * 1.15),
          boss.pos.y + Math.sin(theta) * (boss.radius * 1.15),
          theta,
          bulletSpeed,
          i % 5 === 0 ? 'enemy_big' : 'enemy_medium',
          40,
        );
        registerCurvedBullet(b, {
          owner: 'boss',
          delaySeconds: 0.6,
          releaseSpeed: bulletSpeed * 1.12,
        });
      }
      return true;
    }
  }

  // 6. Dungeon3_Boss3 & Hardcore Boss3: 12 emitters, P5 spd=18 fast streams + P7 1.3s rush!
  if (id === 'Dungeon3_Boss3' || id === 'CaveArena_Hardcore_Boss3') {
    // Phase 5 (index 4): blistering spd=18 aimed streams!
    if (boss.phaseIndex === 4 && pattern === 'aimed_fan') {
      const fastSpd = 18.0 * diff.enemyBulletSpeedMultiplier;
      const spread = 24 * DEG_TO_RAD;
      for (let k = -2; k <= 2; k++) {
        spawnEnemyBullet(
          state,
          boss.pos.x,
          boss.pos.y,
          angleToPlayer + (k / 2) * spread * 0.5,
          fastSpd * (k === 0 ? 1.0 : 0.94),
          k === 0 ? 'enemy_dark' : 'enemy_aimed',
          42,
        );
      }
      return true;
    }
    // 12-emitter radial turret burst on ring_pulse or Phase 7 rush
    if (pattern === 'ring_pulse') {
      const emitters = 12;
      const spin = boss.patternTimer * 1.15;
      for (let i = 0; i < emitters; i++) {
        const theta = spin + (i / emitters) * Math.PI * 2;
        spawnEnemyBullet(
          state,
          boss.pos.x + Math.cos(theta) * (boss.radius * 0.75),
          boss.pos.y + Math.sin(theta) * (boss.radius * 0.75),
          theta,
          bulletSpeed * (i % 2 === 0 ? 1.05 : 0.8),
          i % 2 === 0 ? 'enemy_big' : 'enemy_medium',
          38,
        );
      }
      return true;
    }
  }

  // 7. Dungeon5_Boss4: Form 1 fortress emitter citadel vs Form 2 unchained dread core with BulletDeath!
  if (id === 'Dungeon5_Boss4') {
    if (boss.form === 1 && pattern === 'cross_beams') {
      // Fortress dual-bastion sweeping curtain from left & right citadel wings
      const bastionOffsets = [-3.2, 0, 3.2];
      const base = -Math.PI * 0.5 + Math.sin(boss.patternTimer * 1.4) * 0.55;
      for (const ox of bastionOffsets) {
        for (let k = -2; k <= 2; k++) {
          spawnEnemyBullet(
            state,
            boss.pos.x + ox,
            boss.pos.y - 0.6,
            base + k * 0.24,
            bulletSpeed * (ox === 0 ? 1.08 : 0.88),
            ox === 0 ? 'enemy_dark' : 'enemy_medium',
            42,
          );
        }
      }
      return true;
    }
    if (boss.form === 2 && pattern === 'death_orb_sweep') {
      // Form 2 unchained dread core: bomb-immune BulletDeath orbs + curving void spears!
      const deathCount = boss.phaseIndex >= 5 ? 5 : 3;
      const spread = 1.15;
      const start = angleToPlayer - spread * 0.5;
      const step = deathCount > 1 ? spread / (deathCount - 1) : 0;
      for (let i = 0; i < deathCount; i++) {
        spawnEnemyBullet(state, boss.pos.x, boss.pos.y, start + step * i, bulletSpeed * 0.64, 'enemy_death', 44);
      }
      const voidRing = 12;
      const dir = aux.volleyIndex % 2 === 0 ? 1 : -1;
      for (let j = 0; j < voidRing; j++) {
        const theta = boss.patternTimer * 1.6 + (j / voidRing) * Math.PI * 2;
        const b = spawnEnemyBullet(state, boss.pos.x, boss.pos.y, theta, bulletSpeed * 0.96, 'enemy_dark', 40);
        registerCurvedBullet(b, { owner: 'boss', angularVelRad: dir * 0.52 });
      }
      return true;
    }
  }

  // 8. Snow_BossTrueLast & Hardcore BossTrueLast: 75-shot 180° curtains, curving celestial ribbons, BulletDeath sweeps!
  if (id === 'Snow_BossTrueLast' || id === 'CaveArena_Hardcore_BossTrueLast') {
    if (pattern === 'ring_pulse' && !isSecondary) {
      // Climactic 75-shot 180-degree celestial curtain with woven wave dodge lanes!
      const shots = 75;
      const arcRad = Math.PI; // exact 180 deg hemisphere facing player
      const start = angleToPlayer - arcRad * 0.5;
      const step = arcRad / (shots - 1);
      const wavePhase = boss.patternTimer * 2.4;
      for (let i = 0; i < shots; i++) {
        // Rhythmic sinusoidal speed modulation + 3 crisp dodge gaps across the 75-shot curtain
        if (i === 18 || i === 19 || i === 37 || i === 55 || i === 56) continue;
        const theta = start + step * i;
        const speedMod = 0.72 + 0.34 * Math.sin(i * 0.35 + wavePhase);
        const kind: BulletKind = i % 5 === 0 ? 'enemy_dark' : i % 3 === 0 ? 'enemy_aimed' : 'enemy_small';
        spawnEnemyBullet(state, boss.pos.x, boss.pos.y, theta, bulletSpeed * speedMod, kind, 44);
      }
      return true;
    }
    if (pattern === 'spiral_barrage') {
      // Twin counter-curving celestial ribbons!
      const arms = 6 + (boss.phaseIndex >= 5 ? 2 : 0);
      const base = boss.patternTimer * 1.9;
      for (let a = 0; a < arms; a++) {
        const theta = base + (a / arms) * Math.PI * 2;
        const b1 = spawnEnemyBullet(state, boss.pos.x, boss.pos.y, theta, bulletSpeed * 0.96, 'enemy_dark', 44);
        registerCurvedBullet(b1, { owner: 'boss', angularVelRad: 0.72 });
        const b2 = spawnEnemyBullet(state, boss.pos.x, boss.pos.y, theta + Math.PI / arms, bulletSpeed * 0.84, 'enemy_aimed', 44);
        registerCurvedBullet(b2, { owner: 'boss', angularVelRad: -0.72 });
      }
      return true;
    }
    if (pattern === 'death_orb_sweep') {
      // Bomb-immune BulletDeath celestial sweep + high-velocity star spears
      const orbCount = boss.phaseIndex >= 6 ? 5 : 4;
      const start = angleToPlayer - 0.78;
      const step = 1.56 / Math.max(1, orbCount - 1);
      for (let i = 0; i < orbCount; i++) {
        spawnEnemyBullet(state, boss.pos.x, boss.pos.y, start + step * i, bulletSpeed * 0.62, 'enemy_death', 46);
      }
      for (let j = 0; j < 10; j++) {
        const theta = boss.patternTimer * 1.5 + (j / 10) * Math.PI * 2;
        const b = spawnEnemyBullet(state, boss.pos.x, boss.pos.y, theta, bulletSpeed * 1.02, 'enemy_dark', 42);
        registerCurvedBullet(b, { owner: 'boss', sineAmp: 2.0, sineFreq: 4.5, sinePhase: j });
      }
      return true;
    }
  }

  return false;
}

function fireBossPattern(
  state: SimState,
  boss: BossRuntimeState,
  pattern: BossPatternKind,
  bulletSpeed: number,
  isSecondary: boolean,
  aux: BossAuxState,
): void {
  // Execute bespoke retail signature choreography first when applicable
  if (fireBespokeBossSignature(state, boss, pattern, bulletSpeed, isSecondary, aux)) {
    return;
  }

  const choreo = getBossChoreography(boss.bossId);
  const dx = state.player.pos.x - boss.pos.x;
  const dy = state.player.pos.y - boss.pos.y;
  const angleToPlayer = Math.atan2(dy, dx);
  const scale = isSecondary ? 0.85 : 1.0;

  switch (pattern) {
    case 'spiral_barrage': {
      // Counter-rotating crystal spiral (4 arms, or 6 on higher phases / Form 2)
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
      const emitters = Math.max(12, Math.min(40, choreo.ringEmitters));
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
      // Snaker / Boss2 / Boss3 P7 sweeping lunge + trailing burst fan
      const dashSpeed = choreo.moveSpeed * 2.35;
      boss.vel.x = Math.cos(angleToPlayer) * dashSpeed;
      boss.vel.y = Math.sin(angleToPlayer) * dashSpeed;
      for (let k = -2; k <= 2; k++) {
        const trailAngle = angleToPlayer + Math.PI + k * 0.28;
        spawnEnemyBullet(state, boss.pos.x, boss.pos.y, trailAngle, bulletSpeed * 0.88, 'enemy_small', 32);
      }
      break;
    }

    case 'cross_beams': {
      // Rotating 4-spoke (or 6-spoke Form 2) multi-speed lance cross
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
      if (state.enemies.length < 4) {
        const summonAngle = nextRand(state) * Math.PI * 2;
        const spawnX = boss.pos.x + Math.cos(summonAngle) * 4.5;
        const spawnY = boss.pos.y + Math.sin(summonAngle) * 4.5;
        const add = createEnemyEntity(
          {
            id: `${boss.bossId}_add_${++state.nextEntityUid}`,
            family: 'Shooter',
            tier: boss.bossId.includes('Boss3') ? 2 : 1,
            size: 'Small',
            level: 3,
            pos: { x: spawnX, y: spawnY },
          },
          state.difficulty,
        );
        state.enemies.push(add);
      }
      fireBossPattern(state, boss, 'ring_pulse', bulletSpeed, true, aux);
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

  // Mark world story flags for Boss4 (Final Boss) and BossTrueLast (True Ending)
  if (def?.isFinalBoss) {
    state.openedDoors.finalBossBeaten = true;
    state.openedDoors.dungeon5Destroyed = true;
  }
  if (def?.isTrueLastBoss) {
    state.openedDoors.trueLastBossBeaten = true;
  }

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

  // Evaluate difficulty completion & ending achievements (CompleteGameEasy/Normal/Hard, TheEnd, etc.)
  checkAchievements(state, emit);

  // Transition music cleanly (Ending / EndingTrue for final bosses, else scene ambient)
  const postClip: MusicClipId = def?.isTrueLastBoss
    ? 'EndingTrue'
    : def?.isFinalBoss
      ? 'Ending'
      : getBiomeProfile(state.biome).musicClip;
  state.activeMusicClip = postClip;
  emit({ type: 'music_change', clip: postClip, crossfadeSeconds: 1.0 });

  state.activeBoss = null;
}

/**
 * Pure deterministic 50Hz Boss AI & multi-phase state machine for all 21 live bosses.
 * Handles proximity activation, exact even phase thresholds round(1 - (currPhase + 1)/phases, 2),
 * 1.4s between-phase invincibility (disabled for Snaker `inv=false`), bullet clearing,
 * Boss4 Form 1 -> fakeDeathAt=3 -> Form 2 transformation, BossTrueLast 8-phase spectacle,
 * knockback (Boss1 only), and full DIFFICULTY_MODIFIERS / slowMoTimeScale scaling.
 */
export function stepBoss(
  state: SimState,
  dt: number,
  emitOrHooks?: ((ev: SimEvent) => void) | unknown,
  maybeEmit?: (ev: SimEvent) => void,
): void {
  const emit = resolveEmit(emitOrHooks, maybeEmit);
  const slowScale = Math.max(0.1, state.slowMoTimeScale || 1.0);
  const scaledDt = dt * slowScale;

  // Step curved/boomerang/sine/delayed boss bullets cleanly even right after boss transitions
  stepCurvedBulletsByOwner(state, scaledDt, 'boss');

  // 1. Proximity activation for undefeated scene bosses (hardcore CaveArena bosses spawn ONLY via Arena stages!)
  if (!state.activeBoss && !state.arena.active && !state.race.active && state.sceneId !== 'CaveArena') {
    const sceneBosses = getBossesInScene(state.sceneId);
    for (const def of sceneBosses) {
      if (def.isHardcore || state.defeatedBosses[def.id]) continue;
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
  const aux = getBossAux(boss);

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

    // Between-phase invincibility (1.4s retail constant; Snaker sets invincibleBetweenPhases=false!)
    if (choreo.invincibleBetweenPhases || isFakeDeath) {
      boss.invincibleBetweenPhases = true;
      boss.phaseRecoveryTimer = COMBAT_CONSTANTS.bossPhaseRecoveryDuration;
      boss.fireCooldown = 0.4;
    } else {
      boss.invincibleBetweenPhases = false;
      boss.phaseRecoveryTimer = 0;
      boss.fireCooldown = Math.min(boss.fireCooldown, 0.25);
    }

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
    const anchor = state.arena.active ? { x: 0, y: 10 } : def.spawnPos;
    boss.pos.x += (anchor.x - boss.pos.x) * Math.min(1, dt * 2.5);
    boss.pos.y += (anchor.y - boss.pos.y) * Math.min(1, dt * 2.5);
    boss.vel.x *= 0.85;
    boss.vel.y *= 0.85;
    return;
  }

  // 5. Stun check (IdolBomb 3.0s stun or BlueBullet)
  if (boss.stunTimer > 0) {
    boss.stunTimer = Math.max(0, boss.stunTimer - dt);
    boss.vel.x *= 0.82;
    boss.vel.y *= 0.82;
    boss.pos.x += boss.vel.x * dt;
    boss.pos.y += boss.vel.y * dt;
    return;
  }

  const patternScale = diff.enemyPatternSpeedMultiplier;
  boss.patternTimer += scaledDt * patternScale;

  // 6. Bespoke Boss Movement Choreography
  const anchor = state.arena.active ? { x: 0, y: 8 } : def.spawnPos;
  const moveSpeed = choreo.moveSpeed * diff.enemyMovingSpeedMultiplier;
  const dx = state.player.pos.x - boss.pos.x;
  const dy = state.player.pos.y - boss.pos.y;
  boss.angle = Math.atan2(dy, dx);

  switch (choreo.moveStyle) {
    case 'serpentine': {
      // Snaker: sinuous high-speed serpentine orbit across meadow clearing
      const figureX = anchor.x + Math.cos(boss.patternTimer * 1.45) * 9.0;
      const figureY = anchor.y + Math.sin(boss.patternTimer * 2.9) * 5.2;
      boss.vel.x = boss.vel.x * 0.85 + (figureX - boss.pos.x) * 1.4 * 0.15;
      boss.vel.y = boss.vel.y * 0.85 + (figureY - boss.pos.y) * 1.4 * 0.15;
      break;
    }

    case 'busher_sway': {
      // Busher: menacing rhythmic sway at glade center
      const targetX = anchor.x + Math.cos(boss.patternTimer * 0.6) * 3.0;
      const targetY = anchor.y + Math.sin(boss.patternTimer * 0.85) * 2.2;
      boss.vel.x = (targetX - boss.pos.x) * 1.4;
      boss.vel.y = (targetY - boss.pos.y) * 1.4;
      break;
    }

    case 'grid_hop': {
      // Blober & Hardcore Blober: crisp grid-snapped elastic hops across 4x4 arena cells!
      aux.hopTimer -= scaledDt * patternScale;
      if (aux.hopTimer <= 0) {
        aux.hopTimer = boss.phaseIndex >= 1 ? 0.95 : 1.25;
        const gridOffsets = [
          { x: -6, y: -4 },
          { x: 6, y: -4 },
          { x: -6, y: 4 },
          { x: 6, y: 4 },
          { x: 0, y: 0 },
        ];
        const pick = gridOffsets[Math.floor(nextRand(state) * gridOffsets.length)];
        aux.hopTargetX = anchor.x + pick.x;
        aux.hopTargetY = anchor.y + pick.y;
      }
      boss.vel.x = (aux.hopTargetX - boss.pos.x) * 3.2;
      boss.vel.y = (aux.hopTargetY - boss.pos.y) * 3.2;
      break;
    }

    case 'sneak_blink': {
      // ScarabB: weaves smoothly, then blinks across the sanctum like Sneaker before boomerang salvo!
      aux.sneakBlinkTimer -= scaledDt * patternScale;
      if (aux.sneakBlinkTimer <= 0) {
        aux.sneakBlinkTimer = Math.max(1.9, 3.2 - boss.phaseIndex * 0.35);
        const blinkAngle = boss.angle + Math.PI + (nextRand(state) - 0.5) * 1.3;
        boss.pos.x = anchor.x + Math.cos(blinkAngle) * 7.5;
        boss.pos.y = anchor.y + Math.sin(blinkAngle) * 5.2;
        boss.prevPos.x = boss.pos.x;
        boss.prevPos.y = boss.pos.y;
        boss.vel.x = 0;
        boss.vel.y = 0;
        boss.fireCooldown = Math.min(boss.fireCooldown, 0.22);
        emit({ type: 'sfx', sfx: 'Teleport', pos: { ...boss.pos }, volume: 0.65 });
      } else {
        const orbitX = anchor.x + Math.cos(boss.patternTimer * 0.9) * 6.5;
        const orbitY = anchor.y + Math.sin(boss.patternTimer * 1.25) * 4.2;
        boss.vel.x += ((orbitX - boss.pos.x) * 1.5 - boss.vel.x) * 0.22;
        boss.vel.y += ((orbitY - boss.pos.y) * 1.5 - boss.vel.y) * 0.22;
      }
      break;
    }

    case 'dreadnought': {
      // Boss3 & Hardcore Boss3: heavy armored cruiser; Phase 7 (index 6) unleashes 1.3s relentless rushes!
      if (boss.phaseIndex >= 6) {
        aux.rushTimer -= scaledDt * patternScale;
        if (aux.rushTimer <= 0) {
          aux.rushTimer = 1.3; // Exact retail 1.3s relentless rush cycle!
          const ang = Math.atan2(dy, dx);
          aux.rushDirX = Math.cos(ang);
          aux.rushDirY = Math.sin(ang);
          boss.vel.x = aux.rushDirX * moveSpeed * 3.1;
          boss.vel.y = aux.rushDirY * moveSpeed * 3.1;
          emit({ type: 'sfx', sfx: 'PlayerDashSwoosh', pos: { ...boss.pos }, volume: 0.6 });
        } else {
          boss.vel.x *= 0.96;
          boss.vel.y *= 0.96;
        }
      } else {
        const orbitX = anchor.x + Math.cos(boss.patternTimer * 0.62) * 8.5;
        const orbitY = anchor.y + Math.sin(boss.patternTimer * 0.92) * 4.5;
        boss.vel.x += ((orbitX - boss.pos.x) * 1.3 - boss.vel.x) * 0.18;
        boss.vel.y += ((orbitY - boss.pos.y) * 1.3 - boss.vel.y) * 0.18;
      }
      break;
    }

    case 'fortress_to_core': {
      // Boss4: Form 1 anchored fortress citadel along north rim; Form 2 agile unchained dread core!
      if (boss.form === 1) {
        const fortX = anchor.x + Math.sin(boss.patternTimer * 0.55) * 4.2;
        const fortY = anchor.y + 3.5 + Math.cos(boss.patternTimer * 0.4) * 1.2;
        boss.vel.x = (fortX - boss.pos.x) * 1.6;
        boss.vel.y = (fortY - boss.pos.y) * 1.6;
      } else {
        // Form 2 unchained dread core — sweeping agile figure-8 hunting across the sanctum!
        const coreX = anchor.x + Math.cos(boss.patternTimer * 1.35) * 11.0;
        const coreY = anchor.y + Math.sin(boss.patternTimer * 2.15) * 6.8;
        const desiredVx = (coreX - boss.pos.x) * 1.85;
        const desiredVy = (coreY - boss.pos.y) * 1.85;
        const len = Math.hypot(desiredVx, desiredVy);
        const maxSpd = moveSpeed * 1.45;
        boss.vel.x += ((len > maxSpd ? (desiredVx / len) * maxSpd : desiredVx) - boss.vel.x) * 0.24;
        boss.vel.y += ((len > maxSpd ? (desiredVy / len) * maxSpd : desiredVy) - boss.vel.y) * 0.24;
      }
      break;
    }

    case 'celestial_weave': {
      // BossTrueLast: transcendent multi-lobed rose curve floating across Frostcrown Summit!
      const speedMul = 0.88 + boss.phaseIndex * 0.08;
      const t = boss.patternTimer * speedMul;
      const targetX = anchor.x + Math.sin(t) * 10.5 * Math.cos(t * 0.5);
      const targetY = anchor.y + Math.cos(t * 1.25) * 6.2;
      const desiredVx = (targetX - boss.pos.x) * 1.75;
      const desiredVy = (targetY - boss.pos.y) * 1.75;
      const len = Math.hypot(desiredVx, desiredVy);
      const maxSpd = moveSpeed * 1.35;
      boss.vel.x += ((len > maxSpd ? (desiredVx / len) * maxSpd : desiredVx) - boss.vel.x) * 0.24;
      boss.vel.y += ((len > maxSpd ? (desiredVy / len) * maxSpd : desiredVy) - boss.vel.y) * 0.24;
      break;
    }

    case 'orbit':
    default: {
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
      break;
    }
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
    choreo.baseFireInterval / (currentPhase.fireRateMultiplier * patternScale),
  );
  const effectiveBulletSpeed =
    choreo.baseBulletSpeed * currentPhase.bulletSpeedMultiplier * diff.enemyBulletSpeedMultiplier;

  boss.fireCooldown -= scaledDt;
  if (boss.fireCooldown <= 0) {
    boss.fireCooldown = effectiveInterval;
    aux.volleyIndex += 1;
    fireBossPattern(state, boss, currentPhase.pattern, effectiveBulletSpeed, false, aux);

    if (currentPhase.secondaryPattern && aux.volleyIndex % 2 === 0) {
      fireBossPattern(state, boss, currentPhase.secondaryPattern, effectiveBulletSpeed, true, aux);
    }
  }
}
