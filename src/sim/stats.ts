/**
 * Player Stats, 136 SP Upgrade / 100% Refund Downgrade & XP Progression
 *
 * Implements all 11 spendable stats from `src/contracts/index.ts`, XP curve
 * (100 XP/level, or 90 XP/level with `XpGain`), and derived combat/movement values.
 */

import {
  COMBAT_CONSTANTS,
  POWER_SPECS,
  SPENDABLE_STAT_IDS,
  SPENDABLE_STAT_SPECS,
  TOTAL_SPENDABLE_SP,
  XP_CONSTANTS,
  getStatUpgradeCost,
  getStatValueAtLevel,
  type PlayerSimState,
  type PowerId,
  type SimEvent,
  type SimState,
  type SpendableStatId,
} from '../contracts';
import {
  getBoostEnergyCostPerSec,
  getPowerReloadBaseRate,
  getXpPerLevel,
  isPrimordialCrystalActive,
  isRageActive,
} from './modules';

export interface EffectivePlayerStats {
  readonly bulletDamage: number;
  readonly fireRate: number;
  readonly fireRange: number;
  readonly supershotExtraLevel: number;
  readonly moveSpeed: number;
  readonly boostSpeed: number;
  readonly bulletSpeed: number;
  readonly criticChance: number;
  readonly powerBombLevel: number;
  readonly powerSlowLevel: number;
  readonly powerAllyLevel: number;
  readonly bulletNumber: number;
  readonly xpPerLevel: number;
  readonly boostCostPerSec: number;
  readonly powerReloadBaseRate: number;
  readonly bulletSizeScale: number;
  readonly isRageActive: boolean;
  readonly isPrimordialActive: boolean;
}

const POWER_STAT_TO_POWER_ID: Partial<Record<SpendableStatId, PowerId>> = {
  PowerBombLevel: 'Bomb',
  PowerSlowLevel: 'Slow',
  PowerAllyLevel: 'Ally',
};

/** Compute all effective runtime numeric values for the player. */
export function computeEffectiveStats(player: PlayerSimState): EffectivePlayerStats {
  const levels = player.statsLevels;
  const bulletDamageLevel = Math.max(
    0,
    Math.min(SPENDABLE_STAT_SPECS.BulletDamage.maxLevel, Math.floor(levels.BulletDamage)),
  );
  const damageRatio = bulletDamageLevel / SPENDABLE_STAT_SPECS.BulletDamage.maxLevel;
  const bulletSizeScale =
    COMBAT_CONSTANTS.bulletSizeScaleMin +
    (COMBAT_CONSTANTS.bulletSizeScaleMax - COMBAT_CONSTANTS.bulletSizeScaleMin) * damageRatio;

  const resolvePowerLevel = (powerId: PowerId, statId: 'PowerBombLevel' | 'PowerSlowLevel' | 'PowerAllyLevel'): number => {
    const raw = getStatValueAtLevel(statId, levels[statId]);
    if (player.powersUnlocked[powerId]) {
      return Math.max(1, raw);
    }
    return raw;
  };

  return {
    bulletDamage: getStatValueAtLevel('BulletDamage', levels.BulletDamage),
    fireRate: getStatValueAtLevel('FireRate', levels.FireRate),
    fireRange: getStatValueAtLevel('FireRange', levels.FireRange),
    supershotExtraLevel: getStatValueAtLevel('Supershot', levels.Supershot),
    moveSpeed: getStatValueAtLevel('MoveSpeed', levels.MoveSpeed),
    boostSpeed: getStatValueAtLevel('BoostSpeed', levels.BoostSpeed),
    bulletSpeed: getStatValueAtLevel('BulletSpeed', levels.BulletSpeed),
    criticChance: getStatValueAtLevel('CriticChance', levels.CriticChance),
    powerBombLevel: resolvePowerLevel('Bomb', 'PowerBombLevel'),
    powerSlowLevel: resolvePowerLevel('Slow', 'PowerSlowLevel'),
    powerAllyLevel: resolvePowerLevel('Ally', 'PowerAllyLevel'),
    bulletNumber: Math.max(0, Math.min(5, Math.floor(player.bulletNumberLevel))),
    xpPerLevel: getXpPerLevel(player),
    boostCostPerSec: getBoostEnergyCostPerSec(player),
    powerReloadBaseRate: getPowerReloadBaseRate(player),
    bulletSizeScale,
    isRageActive: isRageActive(player),
    isPrimordialActive: isPrimordialCrystalActive(player),
  };
}

/** Return the minimum valid level for `stat` given current unlock state. */
export function getStatFloorLevel(player: PlayerSimState, stat: SpendableStatId): number {
  const powerId = POWER_STAT_TO_POWER_ID[stat];
  if (powerId) {
    return player.powersUnlocked[powerId] ? 1 : 0;
  }
  return SPENDABLE_STAT_SPECS[stat].floorLevel;
}

/** Return the SP cost to upgrade `stat` by +1 level, or `null` if locked or maxed. */
export function getNextStatUpgradeCost(player: PlayerSimState, stat: SpendableStatId): number | null {
  const powerId = POWER_STAT_TO_POWER_ID[stat];
  let currentLevel = Math.floor(player.statsLevels[stat]);
  if (powerId) {
    if (!player.powersUnlocked[powerId] && currentLevel < 1) {
      return null;
    }
    if (player.powersUnlocked[powerId] && currentLevel < 1) {
      currentLevel = 1;
    }
  }
  return getStatUpgradeCost(stat, currentLevel);
}

/** Return exact SP refunded when downgrading `stat` by 1 level (100% SP refund). */
export function getStatDowngradeRefund(player: PlayerSimState, stat: SpendableStatId): number {
  const spec = SPENDABLE_STAT_SPECS[stat];
  const floor = getStatFloorLevel(player, stat);
  const currentLevel = Math.floor(player.statsLevels[stat]);
  if (currentLevel <= floor) {
    return 0;
  }
  return spec.costs[currentLevel - 1] ?? 0;
}

export function canUpgradeStat(player: PlayerSimState, stat: SpendableStatId): boolean {
  const cost = getNextStatUpgradeCost(player, stat);
  return cost !== null && player.statsPoints >= cost;
}

export function canDowngradeStat(player: PlayerSimState, stat: SpendableStatId): boolean {
  const powerId = POWER_STAT_TO_POWER_ID[stat];
  if (powerId && !player.powersUnlocked[powerId] && player.statsLevels[stat] <= 0) {
    return false;
  }
  const floor = getStatFloorLevel(player, stat);
  return Math.floor(player.statsLevels[stat]) > floor;
}

/** Upgrade a spendable stat by +1 level, deducting exact SP cost. */
export function upgradeStat(
  state: SimState,
  stat: SpendableStatId,
  emit?: (ev: SimEvent) => void,
): boolean {
  const p = state.player;
  const powerId = POWER_STAT_TO_POWER_ID[stat];
  if (powerId && p.powersUnlocked[powerId] && p.statsLevels[stat] < 1) {
    p.statsLevels[stat] = 1;
  }

  const cost = getNextStatUpgradeCost(p, stat);
  if (cost === null || p.statsPoints < cost) {
    emit?.({ type: 'sfx', sfx: 'Failure' });
    return false;
  }

  p.statsPoints -= cost;
  p.statsLevels[stat] = Math.floor(p.statsLevels[stat]) + 1;

  const isMaxed = p.statsLevels[stat] >= SPENDABLE_STAT_SPECS[stat].maxLevel;
  emit?.({ type: 'sfx', sfx: isMaxed ? 'StatsMaxed' : 'StatsUp' });
  return true;
}

/** Downgrade a spendable stat by -1 level with 100% SP refund down to its floor (1 for unlocked Power*, 0 otherwise). */
export function downgradeStat(
  state: SimState,
  stat: SpendableStatId,
  emit?: (ev: SimEvent) => void,
): boolean {
  const p = state.player;
  if (!canDowngradeStat(p, stat)) {
    emit?.({ type: 'sfx', sfx: 'Failure' });
    return false;
  }

  const refund = getStatDowngradeRefund(p, stat);
  p.statsLevels[stat] = Math.floor(p.statsLevels[stat]) - 1;
  p.statsPoints += refund;

  if (!state.achievements.DowngradeOnce) {
    state.achievements.DowngradeOnce = true;
    emit?.({ type: 'achievement_unlocked', achievementId: 'DowngradeOnce' });
  }

  emit?.({ type: 'sfx', sfx: 'StatsDown' });
  return true;
}

/** Unlock one of the 3 Temple powers, setting its stat floor to 1 and charging it to full. */
export function unlockPower(
  state: SimState,
  powerId: PowerId,
  emit?: (ev: SimEvent) => void,
): void {
  const p = state.player;
  const spec = POWER_SPECS[powerId];
  p.powersUnlocked[powerId] = true;
  if (p.statsLevels[spec.statId] < 1) {
    p.statsLevels[spec.statId] = 1;
  }
  p.powerCharge[powerId] = 1.0;
  emit?.({ type: 'sfx', sfx: 'PickupMajor', pos: { ...p.pos } });
}

/** Compute total SP currently invested across all 11 spendable stats. */
export function getTotalSpentSp(player: PlayerSimState): number {
  let spent = 0;
  for (const statId of SPENDABLE_STAT_IDS) {
    const spec = SPENDABLE_STAT_SPECS[statId];
    const level = Math.max(0, Math.min(spec.maxLevel, Math.floor(player.statsLevels[statId])));
    for (let lv = spec.floorLevel; lv < level; lv++) {
      spent += spec.costs[lv] ?? 0;
    }
  }
  return spent;
}

/** Total SP required to max all 11 spendable stats (exact retail constant: 136). */
export function getTotalMaxSpendableSp(): number {
  return TOTAL_SPENDABLE_SP;
}

export interface XpLevelProgress {
  readonly level: number;
  readonly xpInLevel: number;
  readonly xpRequired: number;
  readonly ratio: number;
}

export function getXpProgress(player: PlayerSimState): XpLevelProgress {
  const xpRequired = getXpPerLevel(player);
  const levelBase = Math.max(0, (player.level - 1) * xpRequired);
  const xpInLevel = Math.max(0, player.xpTotal - levelBase);
  return {
    level: player.level,
    xpInLevel,
    xpRequired,
    ratio: Math.max(0, Math.min(1, xpInLevel / xpRequired)),
  };
}

/**
 * Grant XP to the player (100 XP/level, or 90 XP/level with `XpGain` equipped).
 * Awards +1 SP per level-up, restores full HP on level-up, and emits `level_up` & `LevelUp` SFX.
 * Returns the number of levels gained.
 */
export function grantXp(
  state: SimState,
  amount: number,
  emit?: (ev: SimEvent) => void,
): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }
  const p = state.player;
  p.xpTotal += Math.round(amount);

  const xpPerLevel = getXpPerLevel(p);
  let levelsGained = 0;

  while (p.xpTotal >= p.level * xpPerLevel) {
    p.level += 1;
    p.statsPoints += XP_CONSTANTS.spPerLevel;
    p.hpQuarters = p.hpMaxQuarters;
    levelsGained += 1;

    emit?.({
      type: 'level_up',
      newLevel: p.level,
      statsPoints: p.statsPoints,
    });
    emit?.({
      type: 'sfx',
      sfx: 'LevelUp',
      pos: { ...p.pos },
    });
  }

  return levelsGained;
}
