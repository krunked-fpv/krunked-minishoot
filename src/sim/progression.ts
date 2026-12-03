import {
  ARENA_STAGE_COUNT,
  ENERGY_CONSTANTS,
  HP_CONSTANTS,
  MAP_REGION_IDS,
  MODULE_IDS,
  NPC_IDS,
  POWER_IDS,
  SKILL_IDS,
  XP_CONSTANTS,
  type AchievementId,
  type MapRegionId,
  type ModuleId,
  type NpcId,
  type PickupKind,
  type PowerId,
  type ShopItemDef,
  type SimEvent,
  type SimState,
  type SkillId,
  type Vec2,
} from '../contracts';
import { MODULE_COPY, POWER_COPY, SKILL_COPY, UI_STRINGS } from '../data/localization';
import { RACE_COURSES } from '../data/races';
import { getShopItemDef, getShopItemsForNpc } from '../data/shops';

export const TOTAL_LORE_TABLETS = 5 as const;
export const HOUSE_JARS_ACHIEVEMENT_COUNT = 6 as const;

/** All 8 crystallized NPCs across the realm that must be shattered free for FreeAllNpc. */
export const CRYSTALIZED_NPC_IDS: readonly NpcId[] = [
  'Familly1',
  'Familly2',
  'Familly3',
  'Explorer',
  'Tiny',
  'UnchosenPurple',
  'UnchosenBlue',
  'Turtle',
] as const;

export function countDestroyedHouseJars(state: SimState): number {
  let count = 0;
  for (const [id, opened] of Object.entries(state.openedDoors)) {
    if (opened && id.includes('house_jar')) {
      count += 1;
    }
  }
  return count;
}

export function unlockAchievement(
  state: SimState,
  id: AchievementId,
  emit: (ev: SimEvent) => void = () => {},
): boolean {
  if (state.achievements[id]) return false;
  state.achievements[id] = true;
  emit({ type: 'achievement_unlocked', achievementId: id });
  return true;
}

/**
 * Grants XP respecting the retail curve: 100 XP/level (90 XP/level with XpGain equipped).
 * Returns the number of levels gained.
 */
export function grantPlayerXp(
  state: SimState,
  xp: number,
  emit: (ev: SimEvent) => void = () => {},
): number {
  if (xp <= 0) return 0;
  const xpPerLevel = state.player.modulesEquipped.XpGain
    ? XP_CONSTANTS.xpGainModulePerLevel
    : XP_CONSTANTS.basePerLevel;

  state.player.xpTotal += xp;
  const targetLevel = 1 + Math.floor(state.player.xpTotal / xpPerLevel);
  let levelsGained = 0;

  while (state.player.level < targetLevel) {
    state.player.level += 1;
    state.player.statsPoints += XP_CONSTANTS.spPerLevel;
    // Gentle reward heal (+4 quarters = 1 heart) on level-up
    state.player.hpQuarters = Math.min(
      state.player.hpMaxQuarters,
      state.player.hpQuarters + HP_CONSTANTS.quartersPerHeart,
    );
    levelsGained += 1;
    emit({
      type: 'level_up',
      newLevel: state.player.level,
      statsPoints: state.player.statsPoints,
    });
    emit({ type: 'sfx', sfx: 'LevelUp', pos: { ...state.player.pos } });
    emit({ type: 'toast', text: UI_STRINGS.levelUp, tone: 'reward' });
  }

  return levelsGained;
}

function isSkillId(id: string | undefined): id is SkillId {
  return Boolean(id && (SKILL_IDS as readonly string[]).includes(id));
}

function isPowerId(id: string | undefined): id is PowerId {
  return Boolean(id && (POWER_IDS as readonly string[]).includes(id));
}

function isModuleId(id: string | undefined): id is ModuleId {
  return Boolean(id && (MODULE_IDS as readonly string[]).includes(id));
}

function isMapRegionId(id: string | undefined): id is MapRegionId {
  return Boolean(id && (MAP_REGION_IDS as readonly string[]).includes(id));
}

/**
 * Applies any world pickup, shop reward, or race/boss reward to SimState cleanly.
 */
export function grantPickupReward(
  state: SimState,
  kind: PickupKind,
  itemId?: string,
  amount = 1,
  pos?: Vec2,
  emit: (ev: SimEvent) => void = () => {},
): void {
  const safeAmount = Math.max(1, amount);
  const fxPos = pos ? { x: pos.x, y: pos.y } : { x: state.player.pos.x, y: state.player.pos.y };

  switch (kind) {
    case 'BulletNumber': {
      const wasUnarmed = state.player.bulletNumberLevel === 0;
      state.player.bulletNumberLevel = Math.min(5, state.player.bulletNumberLevel + safeAmount);
      emit({ type: 'sfx', sfx: 'PickupMajor', pos: fxPos });
      if (wasUnarmed) {
        emit({ type: 'toast', text: UI_STRINGS.gunUnlocked, tone: 'reward' });
      } else {
        emit({
          type: 'toast',
          text: `Cannon upgraded to Lv.${state.player.bulletNumberLevel}!`,
          tone: 'reward',
        });
      }
      break;
    }

    case 'HpShard': {
      state.player.hpMaxQuarters = Math.min(
        HP_CONSTANTS.maxQuarters,
        state.player.hpMaxQuarters + safeAmount,
      );
      state.player.hpQuarters = Math.min(
        state.player.hpMaxQuarters,
        state.player.hpQuarters + Math.max(safeAmount, HP_CONSTANTS.quartersPerHeart),
      );
      emit({ type: 'sfx', sfx: 'PickupMajor', pos: fxPos });
      emit({ type: 'toast', text: 'Max Vitality increased (+1 Heart Shard)!', tone: 'reward' });
      break;
    }

    case 'EnergyCore': {
      state.player.energyMax = Math.min(
        ENERGY_CONSTANTS.maxPool,
        state.player.energyMax + safeAmount * ENERGY_CONSTANTS.stepPerPickup,
      );
      state.player.energy = state.player.energyMax;
      emit({ type: 'sfx', sfx: 'PickupMajor', pos: fxPos });
      emit({ type: 'toast', text: 'Max Energy expanded (+1 Core)!', tone: 'reward' });
      if (
        itemId === 'cave_double_secret_energy' ||
        itemId === 'cave_extra_energy_secret' ||
        itemId === 'double_secret_energy' ||
        itemId === 'double_secret'
      ) {
        unlockAchievement(state, 'FindEnergyMaxInDoubleSecret', emit);
      }
      break;
    }

    case 'Skill': {
      if (isSkillId(itemId)) {
        state.player.skills[itemId] = true;
        const copy = SKILL_COPY[itemId];
        emit({ type: 'sfx', sfx: 'PickupMajor', pos: fxPos });
        emit({ type: 'toast', text: `Skill Unlocked: ${copy.name}!`, tone: 'reward' });
      }
      break;
    }

    case 'Power': {
      if (isPowerId(itemId)) {
        state.player.powersUnlocked[itemId] = true;
        const statKey =
          itemId === 'Bomb'
            ? 'PowerBombLevel'
            : itemId === 'Slow'
              ? 'PowerSlowLevel'
              : 'PowerAllyLevel';
        state.player.statsLevels[statKey] = Math.max(1, state.player.statsLevels[statKey]);
        state.player.powerCharge[itemId] = 1.0;
        const copy = POWER_COPY[itemId];
        emit({ type: 'sfx', sfx: 'PickupMajor', pos: fxPos });
        emit({ type: 'toast', text: `Power Unlocked: ${copy.name}!`, tone: 'reward' });
      }
      break;
    }

    case 'Module': {
      if (isModuleId(itemId)) {
        state.player.modulesOwned[itemId] = true;
        state.player.modulesEquipped[itemId] = true;
        const copy = MODULE_COPY[itemId];
        emit({ type: 'sfx', sfx: 'PickupMajor', pos: fxPos });
        emit({ type: 'toast', text: `Module Acquired: ${copy.name}`, tone: 'reward' });
        if (itemId === 'Rage') {
          unlockAchievement(state, 'FindModuleRage', emit);
        } else if (itemId === 'CollectableScan') {
          for (const reg of MAP_REGION_IDS) {
            if (state.unlockedRegions[reg] === 'Unlocked') {
              state.unlockedRegions[reg] = 'Scanned';
            }
          }
        }
      }
      break;
    }

    case 'MapFragment': {
      if (isMapRegionId(itemId)) {
        state.unlockedRegions[itemId] = state.player.modulesOwned.CollectableScan
          ? 'Scanned'
          : 'Unlocked';
        emit({ type: 'sfx', sfx: 'PickupCollect', pos: fxPos });
        emit({ type: 'toast', text: `Region Chart unlocked: ${itemId}`, tone: 'info' });
      }
      break;
    }

    case 'LoreTablet': {
      state.player.loreTablets += safeAmount;
      emit({ type: 'sfx', sfx: 'PickupCollect', pos: fxPos });
      emit({
        type: 'toast',
        text: `Lore Tablet deciphered (${state.player.loreTablets}/${TOTAL_LORE_TABLETS})`,
        tone: 'info',
      });
      break;
    }

    case 'DungeonKey': {
      const scope = itemId || state.sceneId;
      state.player.dungeonKeys[scope] = (state.player.dungeonKeys[scope] ?? 0) + safeAmount;
      emit({ type: 'sfx', sfx: 'PickupCollect', pos: fxPos });
      emit({ type: 'toast', text: 'Dungeon Key obtained!', tone: 'reward' });
      break;
    }

    case 'BossKey': {
      const scope = itemId || state.sceneId;
      state.player.bossKeys[scope] = true;
      emit({ type: 'sfx', sfx: 'PickupMajor', pos: fxPos });
      emit({ type: 'toast', text: 'Boss Key obtained!', tone: 'reward' });
      break;
    }

    case 'CrystalBoss': {
      state.player.crystalBossKeys += safeAmount;
      emit({ type: 'sfx', sfx: 'PickupMajor', pos: fxPos });
      emit({ type: 'toast', text: 'Boss Crystal claimed!', tone: 'reward' });
      break;
    }

    case 'Scarab': {
      state.player.scarabs += safeAmount;
      state.gameStats.scarabsCaught += safeAmount;
      emit({ type: 'sfx', sfx: 'ScarabCaught', pos: fxPos });
      emit({ type: 'toast', text: `Golden Scarab caught! (${state.gameStats.scarabsCaught}/18)`, tone: 'reward' });
      break;
    }

    case 'SuperCrystal': {
      state.player.superCrystals += safeAmount;
      emit({ type: 'sfx', sfx: 'DropSuperCrystalCollect', pos: fxPos });
      break;
    }

    case 'XpCrystal': {
      emit({ type: 'sfx', sfx: 'DropXpCollect', pos: fxPos });
      grantPlayerXp(state, safeAmount, emit);
      break;
    }

    case 'HpDrop': {
      state.player.hpQuarters = Math.min(
        state.player.hpMaxQuarters,
        state.player.hpQuarters + safeAmount * HP_CONSTANTS.quartersPerHeart,
      );
      emit({ type: 'sfx', sfx: 'DropHPCollect', pos: fxPos });
      break;
    }

    case 'EnergyDrop': {
      state.player.energy = Math.min(state.player.energyMax, state.player.energy + safeAmount);
      emit({ type: 'sfx', sfx: 'DropEnergyCollect', pos: fxPos });
      break;
    }
  }

  emit({
    type: 'pickup_collected',
    kind,
    id: itemId ?? kind,
    amount: safeAmount,
    pos: fxPos,
  });

  checkAchievements(state, emit);
}

export function getAvailableShopItems(state: SimState, npcId: NpcId): readonly ShopItemDef[] {
  return getShopItemsForNpc(npcId).filter((item) => !state.purchasedShopItems[item.id]);
}

export function canAffordShopItem(state: SimState, itemId: string): boolean {
  const item = getShopItemDef(itemId);
  if (!item || state.purchasedShopItems[item.id]) return false;
  if (item.currency === 'SuperCrystal') {
    return state.player.superCrystals >= item.price;
  }
  return state.player.scarabs >= item.price;
}

/**
 * Pure shop transaction helper for all 22 items across all 6 merchants.
 */
export function purchaseShopItem(
  state: SimState,
  itemId: string,
  emit: (ev: SimEvent) => void = () => {},
): { ok: boolean; reason?: 'unknown_item' | 'already_owned' | 'insufficient_currency' } {
  const item = getShopItemDef(itemId);
  if (!item) return { ok: false, reason: 'unknown_item' };
  if (state.purchasedShopItems[item.id]) {
    emit({ type: 'sfx', sfx: 'Failure' });
    return { ok: false, reason: 'already_owned' };
  }

  if (item.currency === 'SuperCrystal') {
    if (state.player.superCrystals < item.price) {
      emit({ type: 'sfx', sfx: 'Failure' });
      emit({ type: 'toast', text: UI_STRINGS.shopInsufficient, tone: 'warning' });
      return { ok: false, reason: 'insufficient_currency' };
    }
    state.player.superCrystals -= item.price;
  } else {
    if (state.player.scarabs < item.price) {
      emit({ type: 'sfx', sfx: 'Failure' });
      emit({ type: 'toast', text: UI_STRINGS.shopInsufficient, tone: 'warning' });
      return { ok: false, reason: 'insufficient_currency' };
    }
    state.player.scarabs -= item.price;
  }

  state.purchasedShopItems[item.id] = true;
  emit({ type: 'sfx', sfx: 'PickupBuy', pos: { ...state.player.pos } });
  emit({ type: 'shop_purchased', itemId: item.id, merchantNpc: item.merchantNpc });

  grantPickupReward(
    state,
    item.rewardKind,
    item.rewardId,
    item.rewardAmount ?? 1,
    state.player.pos,
    emit,
  );

  return { ok: true };
}

/**
 * Evaluates all quantitative achievement invariants and unlocks any newly satisfied entries.
 * Together with direct event triggers (UseGun, DowngradeOnce, FallInWater, FallFrom5thFloor,
 * ListenBard), covers all 34 canonical ACHIEVEMENT_IDS.
 */
export function checkAchievements(
  state: SimState,
  emit: (ev: SimEvent) => void = () => {},
): AchievementId[] {
  const unlocked: AchievementId[] = [];
  const tryUnlock = (id: AchievementId, condition: boolean): void => {
    if (condition && unlockAchievement(state, id, emit)) {
      unlocked.push(id);
    }
  };

  // Boss achievements
  tryUnlock('BeatBoss1', Boolean(state.defeatedBosses.Dungeon1_Boss1));
  tryUnlock('BeatBoss2', Boolean(state.defeatedBosses.Dungeon2_Boss2));
  tryUnlock('BeatBoss3', Boolean(state.defeatedBosses.Dungeon3_Boss3));
  tryUnlock('BeatBossBeach', Boolean(state.defeatedBosses.Overworld_Miniboss_Sheller));
  tryUnlock('BeatBossSnaker', Boolean(state.defeatedBosses.Overworld_Miniboss_Snaker));
  tryUnlock('BeatBossFinal', Boolean(state.defeatedBosses.Dungeon5_Boss4));
  tryUnlock('BeatBossTrueLast', Boolean(state.defeatedBosses.Snow_BossTrueLast));

  // Completion difficulty & ending achievements
  const gameCompleted = Boolean(
    state.defeatedBosses.Dungeon5_Boss4 || state.defeatedBosses.Snow_BossTrueLast,
  );
  tryUnlock('CompleteGameEasy', gameCompleted);
  tryUnlock(
    'CompleteGameNormal',
    gameCompleted && state.difficultyLowestChosen !== 'Explorer',
  );
  tryUnlock(
    'CompleteGameHard',
    gameCompleted && state.difficultyLowestChosen === 'Advanced',
  );
  tryUnlock('TheEnd', gameCompleted);

  // Combat, destructible & world stats
  tryUnlock('DestroyBigEnemies', state.gameStats.size3Destroyed >= 25);
  tryUnlock('DestroyCoconuts', state.gameStats.coconutsDestroyed >= 20);
  tryUnlock('DestroyHouseJars', countDestroyedHouseJars(state) >= HOUSE_JARS_ACHIEVEMENT_COUNT);
  tryUnlock('Find3Scarab', state.gameStats.scarabsCaught >= 3);
  tryUnlock('FindAllScarabs', state.gameStats.scarabsCaught >= 18);

  // Modules & secret Energy Core
  tryUnlock('FindModuleRage', Boolean(state.player.modulesOwned.Rage));
  const allModulesOwned = MODULE_IDS.every((m) => state.player.modulesOwned[m]);
  tryUnlock('FindAllModules', allModulesOwned);
  tryUnlock(
    'FindEnergyMaxInDoubleSecret',
    Boolean(
      state.collectedWorldPickups.cave_double_secret_energy ||
        state.collectedWorldPickups.cave_extra_energy_secret,
    ),
  );

  // Lore Tablets (all 5)
  tryUnlock('ReadAllLore', state.player.loreTablets >= TOTAL_LORE_TABLETS);

  // NPCs & Landmarks
  tryUnlock(
    'ReuniteFamilly',
    Boolean(state.freedNpcs.Familly1 && state.freedNpcs.Familly2 && state.freedNpcs.Familly3),
  );
  const allCrystalizedFreed = CRYSTALIZED_NPC_IDS.every((npc) => state.freedNpcs[npc]);
  const allNpcsFreed = NPC_IDS.every((npc) => state.freedNpcs[npc]);
  tryUnlock('FreeAllNpc', allCrystalizedFreed || allNpcsFreed);
  tryUnlock('WakeUpTree', Boolean(state.openedDoors.ow_great_tree_knot));
  tryUnlock('WakeUpTurtle', Boolean(state.freedNpcs.Turtle));
  tryUnlock('MeetPrimordialScarab', Boolean(state.freedNpcs.PrimordialScarab));

  // Races
  const wonCount = RACE_COURSES.filter((r) => state.race.completedRaces[r.id]).length;
  tryUnlock('WinRace', wonCount >= 1);
  tryUnlock('WinAllRaces', wonCount >= RACE_COURSES.length);

  // Arena
  const clearedStages = state.arena.stageCleared.filter(Boolean).length;
  const hitlessStages = state.arena.stageHitless.filter(Boolean).length;
  tryUnlock('CompleteArena', clearedStages >= ARENA_STAGE_COUNT);
  tryUnlock(
    'AllArenaMedals',
    clearedStages >= ARENA_STAGE_COUNT && hitlessStages >= ARENA_STAGE_COUNT,
  );

  return unlocked;
}

export function computeCompletionSummary(state: SimState): {
  readonly bossesDefeated: number;
  readonly modulesOwned: number;
  readonly skillsUnlocked: number;
  readonly powersUnlocked: number;
  readonly arenaMedals: number;
  readonly racesWon: number;
  readonly achievementsUnlocked: number;
} {
  return {
    bossesDefeated: Object.values(state.defeatedBosses).filter(Boolean).length,
    modulesOwned: MODULE_IDS.filter((m) => state.player.modulesOwned[m]).length,
    skillsUnlocked: SKILL_IDS.filter((s) => state.player.skills[s]).length,
    powersUnlocked: POWER_IDS.filter((p) => state.player.powersUnlocked[p]).length,
    arenaMedals:
      state.arena.stageCleared.filter(Boolean).length +
      state.arena.stageHitless.filter(Boolean).length,
    racesWon: RACE_COURSES.filter((r) => state.race.completedRaces[r.id]).length,
    achievementsUnlocked: Object.values(state.achievements).filter(Boolean).length,
  };
}
