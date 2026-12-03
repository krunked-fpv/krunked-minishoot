/**
 * Complete Runtime Helper Layer for All 17 Retail Modules
 *
 * Covers: IdolBomb, IdolSlow, IdolAlly, BoostCost, XpGain, HpDrop,
 * PrimordialCrystal, HearthCrystal, SpiritDash, BlueBullet, Overcharge,
 * CollectableScan, Rage, Retaliation, FreePower, Compass, Teleport.
 */

import {
  COMBAT_CONSTANTS,
  ENERGY_CONSTANTS,
  MODULE_IDS,
  POWER_CONSTANTS,
  XP_CONSTANTS,
  getStatValueAtLevel,
  isLowHpForRage,
  type InputFrame,
  type ModuleId,
  type PlayerSimState,
  type SimEvent,
  type SimState,
  type Vec2,
  type WorldPickupDef,
  type WorldSceneDef,
} from '../contracts';
import { nextChance } from './prng';

export const TELEPORT_HOLD_DURATION = 3.0 as const;
export const TELEPORT_DANGER_RADIUS = 5.0 as const;
export const HP_DROP_MODULE_MULTIPLIER = 1.5 as const;
export const COLLECTABLE_SCAN_DEFAULT_RADIUS = 18.0 as const;

export interface CompassTarget {
  readonly kind: 'boss' | 'npc' | 'pickup' | 'portal';
  readonly id: string;
  readonly pos: Vec2;
  readonly angle: number;
  readonly distance: number;
}

export interface ScannedCollectible {
  readonly id: string;
  readonly kind: WorldPickupDef['kind'];
  readonly pos: Vec2;
  readonly distance: number;
  readonly hidden: boolean;
}

export function hasModuleOwned(player: PlayerSimState, moduleId: ModuleId): boolean {
  return Boolean(player.modulesOwned[moduleId]);
}

export function hasModuleEquipped(player: PlayerSimState, moduleId: ModuleId): boolean {
  return Boolean(player.modulesEquipped[moduleId]);
}

export function countOwnedModules(player: PlayerSimState): number {
  let count = 0;
  for (const id of MODULE_IDS) {
    if (player.modulesOwned[id]) count++;
  }
  return count;
}

export function countEquippedModules(player: PlayerSimState): number {
  let count = 0;
  for (const id of MODULE_IDS) {
    if (player.modulesEquipped[id]) count++;
  }
  return count;
}

/**
 * Grant ownership of a module, optionally equipping it immediately, and trigger
 * module-related achievements (`FindModuleRage`, `FindAllModules`).
 */
export function grantModule(
  state: SimState,
  moduleId: ModuleId,
  autoEquip = false,
  emit?: (ev: SimEvent) => void,
): void {
  state.player.modulesOwned[moduleId] = true;
  if (autoEquip) {
    state.player.modulesEquipped[moduleId] = true;
  }
  if (moduleId === 'Rage' && !state.achievements.FindModuleRage) {
    state.achievements.FindModuleRage = true;
    emit?.({ type: 'achievement_unlocked', achievementId: 'FindModuleRage' });
  }
  if (!state.achievements.FindAllModules && countOwnedModules(state.player) >= MODULE_IDS.length) {
    state.achievements.FindAllModules = true;
    emit?.({ type: 'achievement_unlocked', achievementId: 'FindAllModules' });
  }
}

/** Equip or unequip an owned module. Returns true if state changed or succeeded. */
export function setModuleEquipped(
  state: SimState,
  moduleId: ModuleId,
  equipped: boolean,
): boolean {
  if (equipped && !state.player.modulesOwned[moduleId]) {
    return false;
  }
  state.player.modulesEquipped[moduleId] = equipped;
  return true;
}

export function toggleModuleEquipped(state: SimState, moduleId: ModuleId): boolean {
  const next = !state.player.modulesEquipped[moduleId];
  return setModuleEquipped(state, moduleId, next);
}

// ----------------------------------------------------------------------------
// 1..3: Power Idols
// ----------------------------------------------------------------------------

export function hasIdolBomb(player: PlayerSimState): boolean {
  return hasModuleEquipped(player, 'IdolBomb');
}

export function hasIdolSlow(player: PlayerSimState): boolean {
  return hasModuleEquipped(player, 'IdolSlow');
}

export function hasIdolAlly(player: PlayerSimState): boolean {
  return hasModuleEquipped(player, 'IdolAlly');
}

// ----------------------------------------------------------------------------
// 4: BoostCost (-30% Boost energy drain -> 0.56 / s vs 0.80 / s)
// ----------------------------------------------------------------------------

export function getBoostEnergyCostPerSec(player: PlayerSimState): number {
  return hasModuleEquipped(player, 'BoostCost')
    ? ENERGY_CONSTANTS.boostCostPerSec * ENERGY_CONSTANTS.boostCostModuleMultiplier
    : ENERGY_CONSTANTS.boostCostPerSec;
}

// ----------------------------------------------------------------------------
// 5: XpGain (90 XP / level vs 100 XP / level)
// ----------------------------------------------------------------------------

export function getXpPerLevel(player: PlayerSimState): number {
  return hasModuleEquipped(player, 'XpGain')
    ? XP_CONSTANTS.xpGainModulePerLevel
    : XP_CONSTANTS.basePerLevel;
}

// ----------------------------------------------------------------------------
// 6: HpDrop (1.5x heart drop chance)
// ----------------------------------------------------------------------------

export function getHpDropChanceMultiplier(player: PlayerSimState): number {
  return hasModuleEquipped(player, 'HpDrop') ? HP_DROP_MODULE_MULTIPLIER : 1.0;
}

// ----------------------------------------------------------------------------
// 7: PrimordialCrystal (Full HP mega-slug: 19x dmg, 1.8x delay, no homing)
// ----------------------------------------------------------------------------

export function isPrimordialCrystalActive(player: PlayerSimState): boolean {
  return (
    hasModuleEquipped(player, 'PrimordialCrystal') &&
    player.hpMaxQuarters > 0 &&
    player.hpQuarters >= player.hpMaxQuarters
  );
}

// ----------------------------------------------------------------------------
// 8: HearthCrystal (15% damage negation -> early return suppressing Retaliation)
// ----------------------------------------------------------------------------

export function rollHearthCrystalNegate(state: SimState): boolean {
  if (!hasModuleEquipped(state.player, 'HearthCrystal')) {
    return false;
  }
  return nextChance(state, COMBAT_CONSTANTS.hearthCrystalNegateChance);
}

// ----------------------------------------------------------------------------
// 9: SpiritDash (Full bullet immunity while dashing)
// ----------------------------------------------------------------------------

export function isSpiritDashInvulnerable(player: PlayerSimState): boolean {
  return hasModuleEquipped(player, 'SpiritDash') && player.dashTimer > 0;
}

// ----------------------------------------------------------------------------
// 10: BlueBullet (4.3 * SmoothChance %, 1.2s stun)
//     SmoothChance = 1 / ((PrimordialMode ? 1 : BN * 1.5) + (FR - 5))
// ----------------------------------------------------------------------------

export function computeBlueBulletSmoothChance(
  player: PlayerSimState,
  primordialMode = false,
): number {
  const bn = Math.max(1, Math.floor(player.bulletNumberLevel));
  const fr = getStatValueAtLevel('FireRate', player.statsLevels.FireRate);
  const denom = (primordialMode ? 1 : bn * 1.5) + (fr - 5);
  if (denom <= 0) return 1;
  return 1 / denom;
}

/** Returns probability in [0, 1] for BlueBullet stun roll on a single eligible bullet hit. */
export function computeBlueBulletProcProbability(
  player: PlayerSimState,
  primordialMode = false,
): number {
  if (!hasModuleEquipped(player, 'BlueBullet')) {
    return 0;
  }
  const smoothChance = computeBlueBulletSmoothChance(player, primordialMode);
  const percent = COMBAT_CONSTANTS.blueBulletChancePerPoint * smoothChance;
  return Math.max(0, Math.min(1, percent / 100));
}

export function rollBlueBulletStun(state: SimState, primordialMode = false): boolean {
  const prob = computeBlueBulletProcProbability(state.player, primordialMode);
  if (prob <= 0) return false;
  return nextChance(state, prob);
}

// ----------------------------------------------------------------------------
// 11: Overcharge (0.03 vs 0.023 power reload base rate)
// ----------------------------------------------------------------------------

export function getPowerReloadBaseRate(player: PlayerSimState): number {
  return hasModuleEquipped(player, 'Overcharge')
    ? POWER_CONSTANTS.reloadRateOvercharge
    : POWER_CONSTANTS.reloadRateBase;
}

// ----------------------------------------------------------------------------
// 12: CollectableScan (Reveals nearby hidden secrets & collectibles)
// ----------------------------------------------------------------------------

export function isCollectableScanActive(player: PlayerSimState): boolean {
  return hasModuleEquipped(player, 'CollectableScan');
}

export function findNearbyCollectibles(
  state: SimState,
  scene: WorldSceneDef | undefined,
  radius: number = COLLECTABLE_SCAN_DEFAULT_RADIUS,
): ScannedCollectible[] {
  if (!scene || !isCollectableScanActive(state.player)) {
    return [];
  }
  const radiusSq = radius * radius;
  const px = state.player.pos.x;
  const py = state.player.pos.y;
  const results: ScannedCollectible[] = [];

  for (const pk of scene.pickups) {
    if (state.collectedWorldPickups[pk.id]) continue;
    const dx = pk.pos.x - px;
    const dy = pk.pos.y - py;
    const distSq = dx * dx + dy * dy;
    if (distSq <= radiusSq) {
      results.push({
        id: pk.id,
        kind: pk.kind,
        pos: { x: pk.pos.x, y: pk.pos.y },
        distance: Math.sqrt(distSq),
        hidden: Boolean(pk.hidden),
      });
    }
  }

  results.sort((a, b) => a.distance - b.distance);
  return results;
}

// ----------------------------------------------------------------------------
// 13: Rage (Low HP: 1.4x damage, 2.5x crit chance, 0.07 soft homing)
// ----------------------------------------------------------------------------

export function isRageActive(player: PlayerSimState): boolean {
  return (
    hasModuleEquipped(player, 'Rage') &&
    isLowHpForRage(player.hpQuarters, player.hpMaxQuarters)
  );
}

// ----------------------------------------------------------------------------
// 14: Retaliation (Non-lethal damage fires 14-stream burstEmitters)
// ----------------------------------------------------------------------------

export function hasRetaliation(player: PlayerSimState): boolean {
  return hasModuleEquipped(player, 'Retaliation');
}

// ----------------------------------------------------------------------------
// 15: FreePower (15% zero-cost power activation)
// ----------------------------------------------------------------------------

export function rollFreePowerProc(state: SimState): boolean {
  if (!hasModuleEquipped(state.player, 'FreePower')) {
    return false;
  }
  return nextChance(state, POWER_CONSTANTS.freePowerChance);
}

// ----------------------------------------------------------------------------
// 16: Compass (Directional objective markers toward bosses, NPCs, shrines)
// ----------------------------------------------------------------------------

export function isCompassActive(player: PlayerSimState): boolean {
  return hasModuleEquipped(player, 'Compass');
}

export function computeCompassTargets(
  state: SimState,
  scene: WorldSceneDef | undefined,
): CompassTarget[] {
  if (!scene || !isCompassActive(state.player)) {
    return [];
  }
  const px = state.player.pos.x;
  const py = state.player.pos.y;
  const targets: CompassTarget[] = [];

  if (state.activeBoss && !state.activeBoss.defeated) {
    const dx = state.activeBoss.pos.x - px;
    const dy = state.activeBoss.pos.y - py;
    targets.push({
      kind: 'boss',
      id: state.activeBoss.bossId,
      pos: { x: state.activeBoss.pos.x, y: state.activeBoss.pos.y },
      angle: Math.atan2(dy, dx),
      distance: Math.hypot(dx, dy),
    });
  }

  for (const npc of state.npcs) {
    if (!npc.crystalized) continue;
    const dx = npc.pos.x - px;
    const dy = npc.pos.y - py;
    targets.push({
      kind: 'npc',
      id: npc.id,
      pos: { x: npc.pos.x, y: npc.pos.y },
      angle: Math.atan2(dy, dx),
      distance: Math.hypot(dx, dy),
    });
  }

  for (const pk of scene.pickups) {
    if (state.collectedWorldPickups[pk.id]) continue;
    if (
      pk.kind === 'Skill' ||
      pk.kind === 'Power' ||
      pk.kind === 'Module' ||
      pk.kind === 'BulletNumber' ||
      pk.kind === 'BossKey'
    ) {
      const dx = pk.pos.x - px;
      const dy = pk.pos.y - py;
      targets.push({
        kind: 'pickup',
        id: pk.id,
        pos: { x: pk.pos.x, y: pk.pos.y },
        angle: Math.atan2(dy, dx),
        distance: Math.hypot(dx, dy),
      });
    }
  }

  targets.sort((a, b) => a.distance - b.distance);
  return targets;
}

// ----------------------------------------------------------------------------
// 17: Teleport (3.0s hold in Overworld when safe -> warp to Town / checkpoint)
// ----------------------------------------------------------------------------

export function canUseTeleport(state: SimState): boolean {
  const p = state.player;
  if (!hasModuleEquipped(p, 'Teleport')) return false;
  if (state.sceneId !== 'Overworld') return false;
  if (state.activeBoss && !state.activeBoss.defeated) return false;
  if (state.race.active || state.arena.active) return false;
  if (p.dashTimer > 0 || p.springboardTimer > 0) return false;

  const dangerSq = TELEPORT_DANGER_RADIUS * TELEPORT_DANGER_RADIUS;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.hidden || e.hp <= 0 || e.invincibleBlocker) continue;
    const dx = e.pos.x - p.pos.x;
    const dy = e.pos.y - p.pos.y;
    if (dx * dx + dy * dy <= dangerSq) {
      return false;
    }
  }
  return true;
}

/**
 * Step the Teleport module 3.0s hold channel. When completed in Overworld & safe,
 * warps player to the Town beacon (`cp_overworld_town`), active discovered beacon,
 * or scene defaultSpawn.
 */
export function stepTeleportModule(
  state: SimState,
  input: InputFrame,
  dt: number,
  scene: WorldSceneDef | undefined,
  emit: (ev: SimEvent) => void,
): boolean {
  const p = state.player;
  if (!input.teleportHold || !canUseTeleport(state)) {
    p.teleportHoldTimer = 0;
    return false;
  }

  // Cancel if the player actively moves or fires while channeling.
  if (
    Math.hypot(input.moveX, input.moveY) > 0.25 ||
    input.fireHeld ||
    input.supershotHeld ||
    input.dashPressed
  ) {
    p.teleportHoldTimer = 0;
    return false;
  }

  p.teleportHoldTimer += dt;
  if (p.teleportHoldTimer < TELEPORT_HOLD_DURATION) {
    return false;
  }

  p.teleportHoldTimer = 0;

  let targetPos: Vec2 = scene ? { ...scene.defaultSpawn } : { x: 0, y: 0 };
  let targetCheckpointId = state.activeCheckpointId;
  if (scene) {
    const townBeacon =
      scene.checkpoints.find((cp) => cp.id === 'cp_overworld_town') ??
      scene.checkpoints.find((cp) => cp.isTeleportBeacon && state.discoveredCheckpoints[cp.id]) ??
      scene.checkpoints.find((cp) => cp.isTeleportBeacon) ??
      scene.checkpoints[0];
    if (townBeacon) {
      targetPos = { x: townBeacon.pos.x, y: townBeacon.pos.y };
      targetCheckpointId = townBeacon.id;
    }
  }

  p.pos = { x: targetPos.x, y: targetPos.y };
  p.prevPos = { x: targetPos.x, y: targetPos.y };
  p.lastSafePos = { x: targetPos.x, y: targetPos.y };
  p.vel = { x: 0, y: 0 };
  state.activeCheckpointId = targetCheckpointId;

  // Clear stray hostile bullets on teleport arrival.
  state.bullets = state.bullets.filter((b) => b.fromPlayer);

  emit({ type: 'module_proc', module: 'Teleport', pos: { ...p.pos } });
  emit({ type: 'sfx', sfx: 'Teleport', pos: { ...p.pos } });
  return true;
}
