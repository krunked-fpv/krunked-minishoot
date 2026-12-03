/**
 * Deterministic FNV-1a 32-bit State Hasher
 *
 * Produces a stable 8-character lowercase hex digest over all gameplay-critical
 * fields of `SimState` to assert bit-identical 50 Hz deterministic replay.
 */

import {
  ACHIEVEMENT_IDS,
  MAP_REGION_IDS,
  MODULE_IDS,
  NPC_IDS,
  POWER_IDS,
  SKILL_IDS,
  SPENDABLE_STAT_IDS,
  type SimState,
} from '../contracts';

const FNV_OFFSET_BASIS = 0x811c9dc5 >>> 0;
const FNV_PRIME = 0x01000193 >>> 0;
const FLOAT_QUANT_SCALE = 10000;

export function fnv1aInit(): number {
  return FNV_OFFSET_BASIS;
}

export function fnv1aByte(hash: number, byte: number): number {
  return Math.imul((hash ^ (byte & 0xff)) >>> 0, FNV_PRIME) >>> 0;
}

export function fnv1aInt(hash: number, value: number): number {
  const v = value | 0;
  let h = fnv1aByte(hash, v & 0xff);
  h = fnv1aByte(h, (v >>> 8) & 0xff);
  h = fnv1aByte(h, (v >>> 16) & 0xff);
  h = fnv1aByte(h, (v >>> 24) & 0xff);
  return h;
}

export function fnv1aBool(hash: number, value: boolean): number {
  return fnv1aByte(hash, value ? 1 : 0);
}

export function fnv1aFloat(hash: number, value: number): number {
  if (!Number.isFinite(value)) {
    return fnv1aInt(hash, 0);
  }
  const quantized = Math.round(value * FLOAT_QUANT_SCALE);
  // Normalize -0 to 0 before hashing.
  return fnv1aInt(hash, quantized === 0 ? 0 : quantized);
}

export function fnv1aStr(hash: number, value: string): number {
  let h = fnv1aInt(hash, value.length);
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    h = fnv1aByte(h, code & 0xff);
    h = fnv1aByte(h, (code >>> 8) & 0xff);
  }
  return h;
}

function hashSortedBoolRecord(hash: number, rec: Record<string, boolean>): number {
  const keys = Object.keys(rec).sort();
  let h = fnv1aInt(hash, keys.length);
  for (const key of keys) {
    if (rec[key]) {
      h = fnv1aStr(h, key);
      h = fnv1aByte(h, 1);
    }
  }
  return h;
}

function hashSortedNumberRecord(hash: number, rec: Record<string, number>): number {
  const keys = Object.keys(rec).sort();
  let h = fnv1aInt(hash, keys.length);
  for (const key of keys) {
    h = fnv1aStr(h, key);
    h = fnv1aInt(h, rec[key] ?? 0);
  }
  return h;
}

/**
 * Compute a stable deterministic FNV-1a 32-bit hex digest of gameplay-critical `SimState`.
 */
export function hashSimState(state: SimState): string {
  let h = fnv1aInit();

  // Clock, RNG & top-level mode/scene
  h = fnv1aInt(h, state.tick);
  h = fnv1aInt(h, state.rngState >>> 0);
  h = fnv1aStr(h, state.mode);
  h = fnv1aStr(h, state.difficulty);
  h = fnv1aStr(h, state.sceneId);
  h = fnv1aStr(h, state.biome);
  h = fnv1aStr(h, state.regionId);
  h = fnv1aStr(h, state.activeCheckpointId);
  h = fnv1aFloat(h, state.hitstopTimer);
  h = fnv1aFloat(h, state.slowMoTimeScale);

  // Player kinematics, vitals, progression, stats, skills, powers, modules
  const p = state.player;
  h = fnv1aFloat(h, p.pos.x);
  h = fnv1aFloat(h, p.pos.y);
  h = fnv1aFloat(h, p.vel.x);
  h = fnv1aFloat(h, p.vel.y);
  h = fnv1aFloat(h, p.angle);
  h = fnv1aFloat(h, p.aimAngle);
  h = fnv1aInt(h, p.leanFrame);
  h = fnv1aInt(h, p.dashRollFrame);
  h = fnv1aStr(h, p.activeProfile);

  h = fnv1aInt(h, p.hpQuarters);
  h = fnv1aInt(h, p.hpMaxQuarters);
  h = fnv1aFloat(h, p.energy);
  h = fnv1aFloat(h, p.energyMax);
  h = fnv1aFloat(h, p.energyReloadDelayTimer);
  h = fnv1aBool(h, p.ranOutSupershoting);

  h = fnv1aFloat(h, p.fireCooldown);
  h = fnv1aFloat(h, p.dashTimer);
  h = fnv1aFloat(h, p.dashCooldownTimer);
  h = fnv1aBool(h, p.isBoosting);
  h = fnv1aBool(h, p.isHoveringWater);
  h = fnv1aBool(h, p.isSlowMoving);
  h = fnv1aFloat(h, p.invulnTimer);
  h = fnv1aFloat(h, p.springboardTimer);
  h = fnv1aFloat(h, p.slowMoTimer);

  h = fnv1aInt(h, p.xpTotal);
  h = fnv1aInt(h, p.level);
  h = fnv1aInt(h, p.statsPoints);
  h = fnv1aInt(h, p.bulletNumberLevel);

  for (const statId of SPENDABLE_STAT_IDS) {
    h = fnv1aInt(h, p.statsLevels[statId]);
  }
  for (const skillId of SKILL_IDS) {
    h = fnv1aBool(h, p.skills[skillId]);
  }
  for (const powerId of POWER_IDS) {
    h = fnv1aBool(h, p.powersUnlocked[powerId]);
    h = fnv1aFloat(h, p.powerCharge[powerId]);
  }
  for (const moduleId of MODULE_IDS) {
    h = fnv1aBool(h, p.modulesOwned[moduleId]);
    h = fnv1aBool(h, p.modulesEquipped[moduleId]);
  }

  h = fnv1aInt(h, p.superCrystals);
  h = fnv1aInt(h, p.scarabs);
  h = fnv1aInt(h, p.loreTablets);
  h = fnv1aInt(h, p.crystalBossKeys);
  h = hashSortedNumberRecord(h, p.dungeonKeys);
  h = hashSortedBoolRecord(h, p.bossKeys);

  // Bullets
  h = fnv1aInt(h, state.bullets.length);
  for (let i = 0; i < state.bullets.length; i++) {
    const b = state.bullets[i];
    h = fnv1aInt(h, b.id);
    h = fnv1aStr(h, b.kind);
    h = fnv1aBool(h, b.fromPlayer);
    h = fnv1aFloat(h, b.pos.x);
    h = fnv1aFloat(h, b.pos.y);
    h = fnv1aFloat(h, b.vel.x);
    h = fnv1aFloat(h, b.vel.y);
    h = fnv1aFloat(h, b.damage);
    h = fnv1aFloat(h, b.age);
    h = fnv1aBool(h, b.bombImmune);
  }

  // Enemies
  h = fnv1aInt(h, state.enemies.length);
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    h = fnv1aStr(h, e.id);
    h = fnv1aStr(h, e.family);
    h = fnv1aFloat(h, e.pos.x);
    h = fnv1aFloat(h, e.pos.y);
    h = fnv1aFloat(h, e.vel.x);
    h = fnv1aFloat(h, e.vel.y);
    h = fnv1aFloat(h, e.hp);
    h = fnv1aFloat(h, e.maxHp);
    h = fnv1aFloat(h, e.stunTimer);
    h = fnv1aInt(h, e.aiPhase);
    h = fnv1aBool(h, e.hidden);
  }

  // Active Boss
  if (state.activeBoss) {
    const boss = state.activeBoss;
    h = fnv1aByte(h, 1);
    h = fnv1aStr(h, boss.bossId);
    h = fnv1aFloat(h, boss.pos.x);
    h = fnv1aFloat(h, boss.pos.y);
    h = fnv1aFloat(h, boss.hp);
    h = fnv1aFloat(h, boss.maxHp);
    h = fnv1aInt(h, boss.form);
    h = fnv1aInt(h, boss.phaseIndex);
    h = fnv1aBool(h, boss.fakeDeathTriggered);
    h = fnv1aBool(h, boss.invincibleBetweenPhases);
    h = fnv1aFloat(h, boss.stunTimer);
    h = fnv1aBool(h, boss.defeated);
    h = fnv1aInt(h, boss.parts.length);
    for (let i = 0; i < boss.parts.length; i++) {
      const part = boss.parts[i];
      h = fnv1aStr(h, part.id);
      h = fnv1aFloat(h, part.hp);
      h = fnv1aBool(h, part.destroyed);
    }
  } else {
    h = fnv1aByte(h, 0);
  }

  // Ally drones
  h = fnv1aInt(h, state.allies.length);
  for (let i = 0; i < state.allies.length; i++) {
    const ally = state.allies[i];
    h = fnv1aInt(h, ally.id);
    h = fnv1aInt(h, ally.slotIndex);
    h = fnv1aFloat(h, ally.pos.x);
    h = fnv1aFloat(h, ally.pos.y);
    h = fnv1aFloat(h, ally.angle);
    h = fnv1aFloat(h, ally.remainingSeconds);
  }

  // Active bombs
  h = fnv1aInt(h, state.activeBombs.length);
  for (let i = 0; i < state.activeBombs.length; i++) {
    const bomb = state.activeBombs[i];
    h = fnv1aInt(h, bomb.id);
    h = fnv1aFloat(h, bomb.pos.x);
    h = fnv1aFloat(h, bomb.pos.y);
    h = fnv1aFloat(h, bomb.radius);
    h = fnv1aFloat(h, bomb.elapsed);
  }

  // Pickups
  h = fnv1aInt(h, state.pickups.length);
  for (let i = 0; i < state.pickups.length; i++) {
    const pk = state.pickups[i];
    h = fnv1aStr(h, pk.id);
    h = fnv1aStr(h, pk.kind);
    h = fnv1aInt(h, pk.amount);
    h = fnv1aFloat(h, pk.pos.x);
    h = fnv1aFloat(h, pk.pos.y);
  }

  // Destructibles
  h = fnv1aInt(h, state.destructibles.length);
  for (let i = 0; i < state.destructibles.length; i++) {
    const d = state.destructibles[i];
    h = fnv1aStr(h, d.id);
    h = fnv1aFloat(h, d.hp);
    h = fnv1aBool(h, d.destroyed);
  }

  // Race & Arena state
  h = fnv1aBool(h, state.race.active);
  h = fnv1aStr(h, state.race.raceId ?? '');
  h = fnv1aInt(h, state.race.nextCheckpointIndex);
  h = fnv1aFloat(h, state.race.timeRemaining);
  h = hashSortedBoolRecord(h, state.race.completedRaces);

  h = fnv1aBool(h, state.arena.active);
  h = fnv1aInt(h, state.arena.stageIndex);
  h = fnv1aInt(h, state.arena.waveIndex);
  h = fnv1aBool(h, state.arena.tookDamageThisStage);
  for (let i = 0; i < state.arena.stageCleared.length; i++) {
    h = fnv1aBool(h, state.arena.stageCleared[i]);
  }
  for (let i = 0; i < state.arena.stageHitless.length; i++) {
    h = fnv1aBool(h, state.arena.stageHitless[i]);
  }

  // Persistent flags
  h = hashSortedBoolRecord(h, state.collectedWorldPickups);
  h = hashSortedBoolRecord(h, state.purchasedShopItems);
  h = hashSortedBoolRecord(h, state.defeatedBosses);
  h = hashSortedBoolRecord(h, state.discoveredCheckpoints);
  h = hashSortedBoolRecord(h, state.openedDoors);
  for (const npcId of NPC_IDS) {
    h = fnv1aBool(h, state.freedNpcs[npcId]);
  }
  for (const regionId of MAP_REGION_IDS) {
    h = fnv1aStr(h, state.unlockedRegions[regionId]);
  }
  for (const achId of ACHIEVEMENT_IDS) {
    h = fnv1aBool(h, state.achievements[achId]);
  }

  return (h >>> 0).toString(16).padStart(8, '0');
}
