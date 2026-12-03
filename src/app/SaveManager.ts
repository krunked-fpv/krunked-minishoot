/**
 * Krunked Minishoot Adventures — SaveManager
 *
 * Persistent localStorage save manager (`SAVE_STORAGE_KEY`) with strict schema
 * validation, corruption recovery, 3-slot management, global achievement union,
 * and options persistence. 100% safe in Node/headless and private-browsing contexts.
 */

import {
  ACHIEVEMENT_IDS,
  ARENA_STAGE_COUNT,
  DEFAULT_KEYBINDS,
  DIFFICULTY_IDS,
  ENERGY_CONSTANTS,
  HP_CONSTANTS,
  MAP_REGION_IDS,
  MODULE_IDS,
  NPC_IDS,
  POWER_IDS,
  SAVE_SCHEMA_VERSION,
  SAVE_SLOT_COUNT,
  SAVE_STORAGE_KEY,
  SCENE_IDS,
  SKILL_IDS,
  SPENDABLE_STAT_IDS,
  SPENDABLE_STAT_SPECS,
  createDefaultGameOptions,
  createDefaultRenderSettings,
  createDefaultSaveRoot,
  createDefaultSpendableStats,
  createEmptyRecord,
  createEmptySaveSlot,
  type AchievementId,
  type ArtPackMode,
  type ColorBlindMode,
  type ControlModeType,
  type DifficultyId,
  type GameOptions,
  type MapRegionId,
  type MapRegionState,
  type RenderFpsCap,
  type RenderInterpolationMode,
  type RenderSettings,
  type SaveRootData,
  type SaveSlotData,
  type SceneId,
  type SimState,
} from '../contracts';
import { syncStateToSaveSlot } from '../sim';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown, fallback: number, min?: number, max?: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const lo = min !== undefined ? Math.max(min, n) : n;
  return max !== undefined ? Math.min(max, lo) : lo;
}

function boolVal(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function isDifficultyId(value: unknown): value is DifficultyId {
  return typeof value === 'string' && (DIFFICULTY_IDS as readonly string[]).includes(value);
}

function isSceneId(value: unknown): value is SceneId {
  return typeof value === 'string' && (SCENE_IDS as readonly string[]).includes(value);
}

function isFpsCap(value: unknown): value is RenderFpsCap {
  return value === 30 || value === 60 || value === 120 || value === 'uncapped';
}

function isInterpolationMode(value: unknown): value is RenderInterpolationMode {
  return value === 'interpolated' || value === 'classic_50hz_snap';
}

function isArtPackMode(value: unknown): value is ArtPackMode {
  return value === 'builtin' || value === 'custom';
}

function isColorBlindMode(value: unknown): value is ColorBlindMode {
  return (
    value === 'none' ||
    value === 'protanopia' ||
    value === 'deuteranopia' ||
    value === 'tritanopia' ||
    value === 'high_contrast'
  );
}

function isControlMode(value: unknown): value is ControlModeType {
  return value === 'Manual' || value === 'AimAssist' || value === 'AutoFire';
}

function isCursorSize(value: unknown): value is RenderSettings['cursorSize'] {
  return value === 'small' || value === 'medium' || value === 'large';
}

function isMapRegionState(value: unknown): value is MapRegionState {
  return value === 'Locked' || value === 'Unlocked' || value === 'Scanned';
}

function sanitizeBoolRecord<K extends string>(
  raw: unknown,
  keys: readonly K[],
  defaultValue = false,
): Record<K, boolean> {
  const out = createEmptyRecord(keys, defaultValue);
  if (!isRecord(raw)) return out;
  for (const key of keys) {
    if (typeof raw[key] === 'boolean') {
      out[key] = raw[key];
    }
  }
  return out;
}

function sanitizeStringBoolMap(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'boolean' && k.length > 0 && k.length <= 128) {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeStringNumberMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && k.length > 0 && k.length <= 128) {
      out[k] = Math.floor(v);
    }
  }
  return out;
}

export function sanitizeRenderSettings(raw: unknown): RenderSettings {
  const def = createDefaultRenderSettings();
  if (!isRecord(raw)) return def;
  return {
    fpsCap: isFpsCap(raw.fpsCap) ? raw.fpsCap : def.fpsCap,
    interpolationMode: isInterpolationMode(raw.interpolationMode)
      ? raw.interpolationMode
      : def.interpolationMode,
    artPackMode: isArtPackMode(raw.artPackMode) ? raw.artPackMode : def.artPackMode,
    colorBlindMode: isColorBlindMode(raw.colorBlindMode) ? raw.colorBlindMode : def.colorBlindMode,
    screenShake: finiteNumber(raw.screenShake, def.screenShake, 0, 1),
    screenFlash: boolVal(raw.screenFlash, def.screenFlash),
    lensDistortion: boolVal(raw.lensDistortion, def.lensDistortion),
    bloomEnabled: boolVal(raw.bloomEnabled, def.bloomEnabled),
    radialLightingEnabled: boolVal(raw.radialLightingEnabled, def.radialLightingEnabled),
    cursorSize: isCursorSize(raw.cursorSize) ? raw.cursorSize : def.cursorSize,
    showFpsOverlay: boolVal(raw.showFpsOverlay, def.showFpsOverlay),
  };
}

export function sanitizeGameOptions(raw: unknown): GameOptions {
  const def = createDefaultGameOptions();
  if (!isRecord(raw)) return def;

  const keybinds: Record<string, string> = { ...DEFAULT_KEYBINDS };
  if (isRecord(raw.keybinds)) {
    for (const [action, code] of Object.entries(raw.keybinds)) {
      if (typeof code === 'string' && code.length > 0 && code.length <= 32) {
        keybinds[action] = code;
      }
    }
    // Migrate legacy conflicting defaults from early Wave 1 builds cleanly
    if (keybinds.slowMove === 'ShiftLeft' && keybinds.boost === 'ShiftLeft') {
      keybinds.slowMove = DEFAULT_KEYBINDS.slowMove;
    }
    if (
      keybinds.interact === 'KeyE' &&
      keybinds.powerBomb === 'Digit1' &&
      keybinds.powerSlow === 'Digit2' &&
      keybinds.powerAlly === 'Digit3'
    ) {
      keybinds.powerBomb = DEFAULT_KEYBINDS.powerBomb;
      keybinds.powerSlow = DEFAULT_KEYBINDS.powerSlow;
      keybinds.powerAlly = DEFAULT_KEYBINDS.powerAlly;
      keybinds.interact = DEFAULT_KEYBINDS.interact;
    }
  }

  return {
    controlMode: isControlMode(raw.controlMode) ? raw.controlMode : def.controlMode,
    masterVolume: finiteNumber(raw.masterVolume, def.masterVolume, 0, 1),
    musicVolume: finiteNumber(raw.musicVolume, def.musicVolume, 0, 1),
    sfxVolume: finiteNumber(raw.sfxVolume, def.sfxVolume, 0, 1),
    rumble: boolVal(raw.rumble, def.rumble),
    gameSpeed: finiteNumber(raw.gameSpeed, def.gameSpeed, 0.5, 1.0),
    invincibility: boolVal(raw.invincibility, def.invincibility),
    infiniteEnergy: boolVal(raw.infiniteEnergy, def.infiniteEnergy),
    keybinds,
    render: sanitizeRenderSettings(raw.render),
  };
}

export function sanitizeSaveSlot(raw: unknown, slotIndex: number): SaveSlotData {
  const def = createEmptySaveSlot(slotIndex);
  if (!isRecord(raw)) return def;

  const difficulty: DifficultyId = isDifficultyId(raw.difficulty) ? raw.difficulty : def.difficulty;
  const difficultyLowestChosen: DifficultyId = isDifficultyId(raw.difficultyLowestChosen)
    ? raw.difficultyLowestChosen
    : difficulty;

  const rawPlayer = isRecord(raw.player) ? raw.player : {};
  const rawWorld = isRecord(raw.world) ? raw.world : {};
  const rawStats = isRecord(raw.gameStats) ? raw.gameStats : {};

  const statsLevels = createDefaultSpendableStats();
  if (isRecord(rawPlayer.statsLevels)) {
    for (const statId of SPENDABLE_STAT_IDS) {
      const spec = SPENDABLE_STAT_SPECS[statId];
      statsLevels[statId] = Math.floor(
        finiteNumber(rawPlayer.statsLevels[statId], statsLevels[statId], 0, spec.maxLevel),
      );
    }
  }

  const unlockedRegions = createEmptyRecord(MAP_REGION_IDS, 'Locked' as MapRegionState);
  unlockedRegions.Green = 'Unlocked';
  if (isRecord(rawWorld.unlockedRegions)) {
    for (const regionId of MAP_REGION_IDS) {
      const v = rawWorld.unlockedRegions[regionId];
      if (isMapRegionState(v)) {
        unlockedRegions[regionId as MapRegionId] = v;
      }
    }
  }

  const arenaCleared = Array.from({ length: ARENA_STAGE_COUNT }, (_, i) =>
    Array.isArray(rawWorld.arenaStageCleared) ? Boolean(rawWorld.arenaStageCleared[i]) : false,
  );
  const arenaHitless = Array.from({ length: ARENA_STAGE_COUNT }, (_, i) =>
    Array.isArray(rawWorld.arenaStageHitless) ? Boolean(rawWorld.arenaStageHitless[i]) : false,
  );

  const currentScene: SceneId = isSceneId(rawWorld.currentScene)
    ? rawWorld.currentScene
    : def.world.currentScene;
  const currentCheckpoint =
    typeof rawWorld.currentCheckpoint === 'string' && rawWorld.currentCheckpoint.length > 0
      ? rawWorld.currentCheckpoint
      : def.world.currentCheckpoint;

  const discoveredCheckpoints = sanitizeStringBoolMap(rawWorld.discoveredCheckpoints);
  if (Object.keys(discoveredCheckpoints).length === 0) {
    discoveredCheckpoints[currentCheckpoint] = true;
  }

  return {
    slotIndex,
    empty: boolVal(raw.empty, def.empty),
    updatedAtIso: typeof raw.updatedAtIso === 'string' ? raw.updatedAtIso : null,
    difficulty,
    difficultyLowestChosen,
    accessibilityChanged: boolVal(raw.accessibilityChanged, false),
    player: {
      hpMaxQuarters: Math.floor(
        finiteNumber(
          rawPlayer.hpMaxQuarters,
          def.player.hpMaxQuarters,
          HP_CONSTANTS.minQuarters,
          HP_CONSTANTS.maxQuarters,
        ),
      ),
      energyMax: finiteNumber(
        rawPlayer.energyMax,
        def.player.energyMax,
        ENERGY_CONSTANTS.minPool,
        ENERGY_CONSTANTS.maxPool,
      ),
      xpTotal: Math.floor(finiteNumber(rawPlayer.xpTotal, 0, 0)),
      level: Math.floor(finiteNumber(rawPlayer.level, 1, 1)),
      statsPoints: Math.floor(finiteNumber(rawPlayer.statsPoints, 0, 0)),
      bulletNumberLevel: Math.floor(finiteNumber(rawPlayer.bulletNumberLevel, 0, 0, 5)),
      statsLevels,
      skills: sanitizeBoolRecord(rawPlayer.skills, SKILL_IDS, false),
      powersUnlocked: sanitizeBoolRecord(rawPlayer.powersUnlocked, POWER_IDS, false),
      modulesOwned: sanitizeBoolRecord(rawPlayer.modulesOwned, MODULE_IDS, false),
      modulesEquipped: sanitizeBoolRecord(rawPlayer.modulesEquipped, MODULE_IDS, false),
      superCrystals: Math.floor(finiteNumber(rawPlayer.superCrystals, 0, 0)),
      scarabs: Math.floor(finiteNumber(rawPlayer.scarabs, 0, 0)),
      loreTablets: Math.floor(finiteNumber(rawPlayer.loreTablets, 0, 0)),
      dungeonKeys: sanitizeStringNumberMap(rawPlayer.dungeonKeys),
      bossKeys: sanitizeStringBoolMap(rawPlayer.bossKeys),
      crystalBossKeys: Math.floor(finiteNumber(rawPlayer.crystalBossKeys, 0, 0, 8)),
    },
    world: {
      currentScene,
      currentCheckpoint,
      collectedWorldPickups: sanitizeStringBoolMap(rawWorld.collectedWorldPickups),
      purchasedShopItems: sanitizeStringBoolMap(rawWorld.purchasedShopItems),
      defeatedBosses: sanitizeStringBoolMap(rawWorld.defeatedBosses),
      freedNpcs: sanitizeBoolRecord(rawWorld.freedNpcs, NPC_IDS, false),
      unlockedRegions,
      discoveredCheckpoints,
      openedDoors: sanitizeStringBoolMap(rawWorld.openedDoors),
      completedRaces: sanitizeStringBoolMap(rawWorld.completedRaces),
      arenaStageCleared: arenaCleared,
      arenaStageHitless: arenaHitless,
      finalBossBeaten: boolVal(rawWorld.finalBossBeaten, false),
      trueLastBossBeaten: boolVal(rawWorld.trueLastBossBeaten, false),
      dungeon5Destroyed: boolVal(rawWorld.dungeon5Destroyed, false),
      creditsSeen: boolVal(rawWorld.creditsSeen, false),
    },
    gameStats: {
      playerDeaths: Math.floor(finiteNumber(rawStats.playerDeaths, 0, 0)),
      playtimeSeconds: finiteNumber(rawStats.playtimeSeconds, 0, 0),
      scarabsCaught: Math.floor(finiteNumber(rawStats.scarabsCaught, 0, 0)),
      coconutsDestroyed: Math.floor(finiteNumber(rawStats.coconutsDestroyed, 0, 0)),
      enemiesDestroyed: Math.floor(finiteNumber(rawStats.enemiesDestroyed, 0, 0)),
      size3Destroyed: Math.floor(finiteNumber(rawStats.size3Destroyed, 0, 0)),
    },
  };
}

export function sanitizeSaveRoot(raw: unknown): SaveRootData {
  const def = createDefaultSaveRoot();
  if (!isRecord(raw)) return def;

  const rawSlots = Array.isArray(raw.slots) ? raw.slots : [];
  const slots: [SaveSlotData, SaveSlotData, SaveSlotData] = [
    sanitizeSaveSlot(rawSlots[0], 0),
    sanitizeSaveSlot(rawSlots[1], 1),
    sanitizeSaveSlot(rawSlots[2], 2),
  ];

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    lastSlotIndex: Math.floor(finiteNumber(raw.lastSlotIndex, 0, 0, SAVE_SLOT_COUNT - 1)),
    options: sanitizeGameOptions(raw.options),
    achievements: sanitizeBoolRecord(raw.achievements, ACHIEVEMENT_IDS, false),
    slots,
  };
}

function getBrowserLocalStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Private browsing or blocked storage
  }
  return null;
}

export class SaveManager {
  private readonly storageKey: string;
  private readonly storage: StorageLike | null;
  private root: SaveRootData;
  private corruptedRecoveryCount = 0;

  constructor(storageKey: string = SAVE_STORAGE_KEY, storage?: StorageLike | null) {
    this.storageKey = storageKey;
    this.storage = storage !== undefined ? storage : getBrowserLocalStorage();
    this.root = this.load();
  }

  public getCorruptedRecoveryCount(): number {
    return this.corruptedRecoveryCount;
  }

  public getRoot(): SaveRootData {
    return this.root;
  }

  public getOptions(): GameOptions {
    return this.root.options;
  }

  public getSlot(slotIndex: number): SaveSlotData {
    const idx = Math.max(0, Math.min(SAVE_SLOT_COUNT - 1, Math.floor(slotIndex)));
    return this.root.slots[idx];
  }

  public load(): SaveRootData {
    if (!this.storage) {
      this.root = createDefaultSaveRoot();
      return this.root;
    }
    try {
      const rawText = this.storage.getItem(this.storageKey);
      if (!rawText) {
        this.root = createDefaultSaveRoot();
        return this.root;
      }
      const parsed: unknown = JSON.parse(rawText);
      if (!isRecord(parsed)) {
        this.corruptedRecoveryCount += 1;
        this.root = createDefaultSaveRoot();
        return this.root;
      }
      this.root = sanitizeSaveRoot(parsed);
      return this.root;
    } catch {
      this.corruptedRecoveryCount += 1;
      this.root = createDefaultSaveRoot();
      return this.root;
    }
  }

  public save(nextRoot?: SaveRootData): boolean {
    if (nextRoot) {
      this.root = sanitizeSaveRoot(nextRoot);
    }
    if (!this.storage) return false;
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.root));
      return true;
    } catch {
      return false;
    }
  }

  public updateOptions(patch: Partial<GameOptions>): GameOptions {
    const cur = this.root.options;
    const merged: GameOptions = sanitizeGameOptions({
      ...cur,
      ...patch,
      keybinds: patch.keybinds ? { ...cur.keybinds, ...patch.keybinds } : { ...cur.keybinds },
      render: patch.render ? { ...cur.render, ...patch.render } : { ...cur.render },
    });
    this.root.options = merged;
    this.save();
    return merged;
  }

  public startNewSlot(slotIndex: number, difficulty: DifficultyId): SaveSlotData {
    const idx = Math.max(0, Math.min(SAVE_SLOT_COUNT - 1, Math.floor(slotIndex)));
    const fresh = createEmptySaveSlot(idx, difficulty);
    fresh.empty = false;
    fresh.updatedAtIso = new Date().toISOString();
    this.root.slots[idx] = fresh;
    this.root.lastSlotIndex = idx;
    this.save();
    return fresh;
  }

  public deleteSlot(slotIndex: number): SaveSlotData {
    const idx = Math.max(0, Math.min(SAVE_SLOT_COUNT - 1, Math.floor(slotIndex)));
    const cleared = createEmptySaveSlot(idx);
    this.root.slots[idx] = cleared;
    this.save();
    return cleared;
  }

  public saveSlotFromSimState(state: SimState, accessibilityChanged?: boolean): SaveSlotData {
    const idx = Math.max(0, Math.min(SAVE_SLOT_COUNT - 1, Math.floor(state.slotIndex)));
    const prev = this.root.slots[idx];
    const nowIso = new Date().toISOString();
    const synced = syncStateToSaveSlot(state, prev, nowIso);
    synced.empty = false;
    if (accessibilityChanged) {
      synced.accessibilityChanged = true;
    }

    // Merge achievements globally across all save slots
    for (const id of ACHIEVEMENT_IDS) {
      if (state.achievements[id as AchievementId]) {
        this.root.achievements[id as AchievementId] = true;
      }
    }

    this.root.slots[idx] = synced;
    this.root.lastSlotIndex = idx;
    this.save();
    return synced;
  }

  public resetAll(): SaveRootData {
    this.root = createDefaultSaveRoot();
    if (this.storage) {
      try {
        this.storage.removeItem(this.storageKey);
      } catch {
        // ignore
      }
    }
    this.save();
    return this.root;
  }
}
