/**
 * Krunked Minishoot Adventures — GameApp Composition Root
 *
 * Orchestrates:
 * - Decoupled 50 Hz fixed-step simulation (`FIXED_DT = 0.02`, `MAX_ALLOWED_TIMESTEP = 0.1`)
 * - Frame-paced WebGL2 / Canvas2D rendering (`fpsCap: 30 | 60 | 120 | 'uncapped'`,
 *   `interpolated` vs `classic_50hz_snap`)
 * - `AssetRegistry` Built-In Gouache Atlas <-> Custom Pack live hot-swap + silent
 *   `/__minishoot_pack__/manifest.json` startup probe
 * - `InputManager` (Keyboard/Mouse + AxisBaselineCalibrator Gamepad + strictly touch-activated overlay)
 * - `AudioEngine` (autoplay unlock, spatial SFX, adaptive music, engine loops, slow-mo filter, custom audio)
 * - `UiManager` (Title, Save Slots, HUD, Inventory/Stats/Modules, Shop, Dialog, Options, Pause, Map, Arena)
 * - `SaveManager` (auto-save on checkpoints/pickups/bosses/shops/options)
 * - `DebugDrawer` (F9) & `window.__KRUNKED_DEBUG__` (`DebugBridge`)
 */

import {
  FIXED_DT,
  MAX_ALLOWED_TIMESTEP,
  MAX_SUBSTEPS,
  MODULE_IDS,
  POWER_IDS,
  SCENE_IDS,
  SIM_HZ,
  SKILL_IDS,
  createNeutralInputFrame,
  type ArtPackMode,
  type DebugBridge,
  type DifficultyId,
  type GameOptions,
  type InputDeviceKind,
  type InputFrame,
  type ModuleId,
  type RenderSettings,
  type RenderSnapshot,
  type SceneId,
  type SimEvent,
  type SimState,
  type SkillId,
  type SpendableStatId,
  type Vec2,
} from '../contracts';
import {
  AssetRegistry,
  type AssetRegistryChangeEvent,
} from '../assets';
import { AudioEngine } from '../audio';
import {
  getBiomeProfile,
  getRaceDef,
  getSceneDef,
  getShopItemsForNpc,
  NPC_NAMES,
  RACE_BONUS_TORCH_INDICES,
} from '../data';
import { InputManager } from '../input';
import { GameRenderer } from '../render';
import {
  createInitialSimState,
  createRenderSnapshot,
  downgradeStat,
  grantModule,
  hashSimState,
  stepSim,
  toggleModuleEquipped,
  unlockPower,
  upgradeStat,
  type SimWorldHooks,
} from '../sim';
import { notifyArenaPlayerDamaged, startArenaStage } from '../sim/arena';
import { spawnBossIntoState } from '../sim/bosses';
import { checkAchievements, purchaseShopItem } from '../sim/progression';
import { startRace } from '../sim/races';
import { createWorldHooks, loadSceneIntoState } from '../sim/world';
import { UiManager, type CustomPackUiStatus } from '../ui';
import { DebugDrawer } from './DebugDrawer';
import { SaveManager } from './SaveManager';

const APP_VERSION = '1.0.0';

const DIFFICULTY_RANK: Record<DifficultyId, number> = {
  Explorer: 0,
  Original: 1,
  Advanced: 2,
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export interface GameAppOptions {
  readonly appContainer?: HTMLElement | null;
  readonly canvas?: HTMLCanvasElement | null;
  readonly autoStartLoop?: boolean;
  readonly exposeDebugBridge?: boolean;
  readonly storageKey?: string;
}

export class GameApp {
  public readonly saveManager: SaveManager;
  public readonly assets: AssetRegistry;
  public readonly renderer: GameRenderer;
  public readonly input: InputManager;
  public readonly audio: AudioEngine;
  public readonly ui: UiManager;
  public readonly debugDrawer: DebugDrawer;
  public readonly worldHooks: SimWorldHooks;

  private readonly appContainer: HTMLElement | null;
  private readonly canvas: HTMLCanvasElement | null;

  private state: SimState;
  private prevSnapshot: RenderSnapshot | null = null;
  private accumulator = 0;
  private lastFrameMs = 0;
  private lastRenderMs = 0;
  private rafId: number | null = null;
  private running = false;
  private disposed = false;

  // Edge-input latches bridging high-FPS (60/120/uncapped) rAF polling to 50 Hz fixed sim ticks
  private pendingDashPressed = false;
  private pendingPowerBombPressed = false;
  private pendingPowerSlowPressed = false;
  private pendingPowerAllyPressed = false;
  private pendingInteractPressed = false;

  private customPackLoading = false;
  private customPackError: string | null = null;
  private unsubAssets: (() => void) | null = null;
  private readonly onResizeBound: () => void;

  constructor(opts: GameAppOptions = {}) {
    this.saveManager = new SaveManager(opts.storageKey);
    const options = this.saveManager.getOptions();

    if (opts.appContainer !== undefined) {
      this.appContainer = opts.appContainer;
    } else if (typeof document !== 'undefined') {
      this.appContainer = document.getElementById('app');
    } else {
      this.appContainer = null;
    }

    if (opts.canvas !== undefined) {
      this.canvas = opts.canvas;
    } else if (typeof document !== 'undefined') {
      const el = document.getElementById('game-canvas');
      this.canvas = el instanceof HTMLCanvasElement ? el : null;
    } else {
      this.canvas = null;
    }

    this.worldHooks = createWorldHooks();
    this.assets = new AssetRegistry();
    this.renderer = new GameRenderer(this.canvas);
    this.audio = new AudioEngine({
      masterVolume: options.masterVolume,
      musicVolume: options.musicVolume,
      sfxVolume: options.sfxVolume,
      autoBindUnlockListeners: typeof window !== 'undefined',
    });

    this.input = new InputManager({
      controlMode: options.controlMode,
      clientToWorld: (cx, cy) => this.renderer.screenToWorld(cx, cy),
    });

    // Boot cleanly into Title screen with Cave diorama rendered live in background
    const bootSlot = this.saveManager.getSlot(this.saveManager.getRoot().lastSlotIndex);
    this.state = this.createHydratedStateFromSlot(bootSlot, 'Title');
    this.prevSnapshot = createRenderSnapshot(this.state);

    this.ui = new UiManager({
      onStartNewGame: (slotIndex, difficulty) => this.startNewGame(slotIndex, difficulty),
      onContinueGame: (slotIndex) => this.continueGame(slotIndex),
      onDeleteSlot: (slotIndex) => {
        this.saveManager.deleteSlot(slotIndex);
        this.audio.playSfx('MenuCancel');
        this.refreshUiNow();
      },
      onLoadCustomPack: () => {
        void this.handlePickCustomPack();
      },
      onToggleArtPackMode: (mode) => this.setArtPackMode(mode),
      onUpdateOptions: (patch) => this.updateOptions(patch),
      onChangeDifficulty: (difficulty) => this.setDifficulty(difficulty),
      onRebindListeningChange: (listening) => this.input.setSuspendedForRebind(listening),
      onUpgradeStat: (stat) => this.handleUpgradeStat(stat),
      onDowngradeStat: (stat) => this.handleDowngradeStat(stat),
      onToggleModule: (moduleId) => this.handleToggleModule(moduleId),
      onCloseInventory: () => this.resumePlaying(),
      onBuyShopItem: (itemId) => this.handleBuyShopItem(itemId),
      onCloseShop: () => {
        this.state.activeMerchantNpc = null;
        this.resumePlaying();
      },
      onAdvanceDialog: () => this.handleAdvanceDialog(),
      onCloseDialog: () => {
        this.state.dialog = null;
        this.resumePlaying();
      },
      onResume: () => this.resumePlaying(),
      onOpenInventory: () => {
        this.state.mode = 'Upgrades';
        this.audio.playSfx('MenuSubmit');
        this.refreshUiNow();
      },
      onOpenMap: () => {
        this.state.mode = 'Map';
        this.audio.playSfx('MenuSubmit');
        this.refreshUiNow();
      },
      onSaveGame: () => {
        this.saveNow();
        this.ui.pushSimEvents([{ type: 'toast', text: 'Progress Saved', tone: 'info' }]);
        this.audio.playSfx('CheckpointActivation');
        this.refreshUiNow();
      },
      onReturnToTitle: () => this.returnToTitle(),
      onRespawn: () => this.respawnAtCheckpoint(),
      onContinueAfterVictory: () => this.resumePlaying(),
      onOpenCredits: () => {
        this.state.mode = 'Credits';
        this.state.activeMusicClip = 'Credits';
        this.audio.playMusic('Credits', 0.8);
        this.refreshUiNow();
      },
      onTeleportToCheckpoint: (cpId, sceneId, pos) =>
        this.teleportToCheckpoint(cpId, sceneId, pos),
      onStartArenaStage: (stageIndex) => this.startArenaStageAt(stageIndex),
    });

    this.debugDrawer = new DebugDrawer({
      onWarp: (sceneId, pos, bossId) => {
        if (this.state.mode === 'Title') {
          this.state.mode = 'Playing';
        }
        this.warpToScene(sceneId, pos);
        if (bossId) {
          // Ensure any BossDoor in this scene is open when warping directly into a boss arena
          const sc = getSceneDef(sceneId);
          for (const obs of sc.obstacles) {
            if (obs.tileKind === 'BossDoor') {
              this.state.openedDoors[obs.id] = true;
            }
          }
          const evs: SimEvent[] = [];
          spawnBossIntoState(this.state, bossId, (ev) => evs.push(ev));
          this.dispatchSimEvents(evs);
        }
        this.refreshUiNow();
      },
      onGrantGun: (level) => {
        this.state.player.bulletNumberLevel = Math.max(0, Math.min(5, Math.floor(level)));
        this.saveNow();
        this.refreshUiNow();
      },
      onGrantAllSkills: () => {
        for (const s of SKILL_IDS) this.state.player.skills[s] = true;
        this.saveNow();
        this.refreshUiNow();
      },
      onGrantAllPowers: () => {
        const evs: SimEvent[] = [];
        for (const p of POWER_IDS) {
          unlockPower(this.state, p, (ev) => evs.push(ev));
          this.state.player.powerCharge[p] = 1.0;
        }
        this.dispatchSimEvents(evs);
        this.saveNow();
        this.refreshUiNow();
      },
      onGrantAllModules: () => {
        const evs: SimEvent[] = [];
        for (const m of MODULE_IDS) {
          grantModule(this.state, m, true, (ev) => evs.push(ev));
        }
        this.dispatchSimEvents(evs);
        this.saveNow();
        this.refreshUiNow();
      },
      onGrantSp: (amount) => {
        this.state.player.statsPoints += amount;
        this.saveNow();
        this.refreshUiNow();
      },
      onGrantCurrencies: (sc, scarabs) => {
        this.state.player.superCrystals += sc;
        this.state.player.scarabs += scarabs;
        this.saveNow();
        this.refreshUiNow();
      },
      onFullHeal: () => {
        this.state.player.hpQuarters = this.state.player.hpMaxQuarters;
        this.state.player.energy = this.state.player.energyMax;
        this.refreshUiNow();
      },
      onToggleInvincibility: () => {
        this.updateOptions({ invincibility: !this.saveManager.getOptions().invincibility });
      },
      onToggleInfiniteEnergy: () => {
        this.updateOptions({ infiniteEnergy: !this.saveManager.getOptions().infiniteEnergy });
      },
      onStepFixed: (ticks) => {
        this.stepFixed(ticks);
      },
      onToggleSyntheticTouch: () => {
        this.input.setSyntheticTouch(!this.input.isTouchActive());
        this.refreshUiNow();
      },
      onToggleArtPackMode: () => {
        const next: ArtPackMode =
          this.assets.getEffectiveArtPackMode() === 'custom' ? 'builtin' : 'custom';
        this.setArtPackMode(next);
      },
      onStartArenaStage: (stageIndex) => {
        this.startArenaStageAt(stageIndex);
      },
      onStartRace: (raceId) => {
        this.startRaceById(raceId);
      },
      onResetSave: () => {
        this.resetSave();
      },
    });

    // Mount DOM subsystems safely when in browser
    if (this.appContainer) {
      this.input.mount(this.appContainer, this.canvas);
      this.ui.mount(this.appContainer);
      this.debugDrawer.mount(this.appContainer);
    }

    // Subscribe to AssetRegistry live atlas & audio hot-swaps
    this.unsubAssets = this.assets.subscribe((ev) => this.handleAssetsChanged(ev));

    // Synchronously upload initial built-in gouache atlas before async custom-pack probe
    const initialAtlas = this.assets.getRenderAtlasSource();
    if (initialAtlas) {
      this.renderer.setAtlas(initialAtlas);
    }

    this.onResizeBound = () => {
      this.renderer.resize();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.onResizeBound);
    }

    // Fire silent non-blocking custom pack startup probe (/__minishoot_pack__/manifest.json + IndexedDB)
    void this.initAssetsAsync();

    // Expose DebugBridge globally unless disabled
    if (opts.exposeDebugBridge !== false && typeof window !== 'undefined') {
      window.__KRUNKED_DEBUG__ = this.createDebugBridge();
    }

    // Initial Title UI & Title music sync
    this.audio.playMusic('TitleScreen', 0.25);
    this.refreshUiNow();

    if (opts.autoStartLoop !== false) {
      this.start();
    }
  }

  // =========================================================================
  // Asset Registry & Live Custom Pack Hot-Swap
  // =========================================================================

  private async initAssetsAsync(): Promise<void> {
    const opts = this.saveManager.getOptions();
    try {
      await this.assets.init({
        probeDevMiddleware: true,
        restoreIndexedDb: true,
        autoActivateCustom: opts.render.artPackMode === 'custom',
        initialArtPackMode: opts.render.artPackMode,
        colorBlindMode: opts.render.colorBlindMode,
      });
    } catch {
      // Built-in gouache atlas remains active cleanly
    }
    this.syncCustomAudioResolver();
    this.refreshUiNow();
  }

  private handleAssetsChanged(ev: AssetRegistryChangeEvent): void {
    if (this.disposed) return;
    if (ev.atlas) {
      this.renderer.setAtlas(ev.atlas);
    }
    this.syncCustomAudioResolver();
    this.refreshUiNow();
  }

  private syncCustomAudioResolver(): void {
    if (this.assets.isCustomPackActive()) {
      this.audio.setCustomAudioResolver((clipName) => this.assets.getAudioUrl(clipName));
    } else {
      this.audio.setCustomAudioResolver(null);
    }
  }

  private async handlePickCustomPack(): Promise<void> {
    if (this.customPackLoading) return;
    this.customPackLoading = true;
    this.customPackError = null;
    this.refreshUiNow();
    try {
      const summary = await this.assets.pickCustomPackDirectory(true);
      if (summary.available) {
        this.saveManager.updateOptions({
          render: { ...this.saveManager.getOptions().render, artPackMode: 'custom' },
        });
        this.ui.pushSimEvents([
          {
            type: 'toast',
            text: `Custom Pack loaded (${summary.decodedTextureCount} textures)`,
            tone: 'reward',
          },
        ]);
      }
    } catch (err) {
      this.customPackError = err instanceof Error ? err.message : 'Failed to load Custom Pack';
    } finally {
      this.customPackLoading = false;
      this.refreshUiNow();
    }
  }

  public setArtPackMode(mode: ArtPackMode): void {
    this.assets.setArtPackMode(mode);
    this.saveManager.updateOptions({
      render: { ...this.saveManager.getOptions().render, artPackMode: mode },
    });
    this.refreshUiNow();
  }

  private getCustomPackUiStatus(): CustomPackUiStatus {
    const summary = this.assets.getCustomPackSummary();
    return {
      available: summary.available,
      mode: this.assets.getEffectiveArtPackMode(),
      label: summary.available
        ? `${summary.source === 'dev_middleware' ? 'Dev Pack' : 'Folder Pack'} (${summary.mappedSpriteCount} sprites)`
        : undefined,
      textureCount: summary.decodedTextureCount,
      loading: this.customPackLoading,
      error: this.customPackError,
    };
  }

  // =========================================================================
  // Game Lifecycle & Mode Transitions
  // =========================================================================

  private createHydratedStateFromSlot(
    slot: ReturnType<SaveManager['getSlot']>,
    mode: SimState['mode'],
  ): SimState {
    const scene = getSceneDef(slot.world.currentScene);
    const state = createInitialSimState(slot, scene);
    // Re-populate using full worldcraft loader so NPCs, crystal walls, and enemies match 1:1
    const cp = scene.checkpoints.find((c) => c.id === slot.world.currentCheckpoint);
    const spawnPos = cp ? cp.pos : scene.defaultSpawn;
    loadSceneIntoState(state, scene.id, spawnPos);
    state.camera.pos = { x: spawnPos.x, y: spawnPos.y };
    state.camera.prevPos = { x: spawnPos.x, y: spawnPos.y };
    state.mode = mode;

    // Sync global achievements into SimState
    const globalAch = this.saveManager.getRoot().achievements;
    for (const [k, v] of Object.entries(globalAch)) {
      if (v) {
        state.achievements[k as keyof typeof state.achievements] = true;
      }
    }

    if (mode === 'Title') {
      state.activeMusicClip = 'TitleScreen';
    }
    return state;
  }

  public startNewGame(slotIndex: number, difficulty: DifficultyId): void {
    const slot = this.saveManager.startNewSlot(slotIndex, difficulty);
    this.state = this.createHydratedStateFromSlot(slot, 'Playing');
    this.prevSnapshot = createRenderSnapshot(this.state);
    this.accumulator = 0;
    this.ui.closeOptions();
    void this.audio.unlock();
    this.audio.playSfx('PlayerSpawn');
    this.audio.playMusic(this.state.activeMusicClip, 0.6);
    this.refreshUiNow();
  }

  public continueGame(slotIndex: number): void {
    const slot = this.saveManager.getSlot(slotIndex);
    if (slot.empty) {
      this.startNewGame(slotIndex, slot.difficulty);
      return;
    }
    this.saveManager.getRoot().lastSlotIndex = slotIndex;
    this.saveManager.save();
    this.state = this.createHydratedStateFromSlot(slot, 'Playing');
    this.prevSnapshot = createRenderSnapshot(this.state);
    this.accumulator = 0;
    this.ui.closeOptions();
    void this.audio.unlock();
    this.audio.playSfx('MenuSubmit');
    this.audio.playMusic(this.state.activeMusicClip, 0.6);
    this.refreshUiNow();
  }

  public returnToTitle(): void {
    if (this.state.mode !== 'Title') {
      this.saveNow();
    }
    this.ui.closeOptions();
    this.state.mode = 'Title';
    this.state.dialog = null;
    this.state.activeMerchantNpc = null;
    this.state.activeMusicClip = 'TitleScreen';
    this.audio.updateEngineLoops(false, false, 0);
    this.audio.playMusic('TitleScreen', 0.65);
    this.refreshUiNow();
  }

  public resumePlaying(): void {
    this.ui.closeOptions();
    if (this.state.mode !== 'Title') {
      this.state.mode = 'Playing';
    }
    this.audio.playSfx('MenuCancel');
    this.refreshUiNow();
  }

  public respawnAtCheckpoint(): void {
    const targetScene = getSceneDef(this.state.sceneId);
    const cp =
      targetScene.checkpoints.find((c) => c.id === this.state.activeCheckpointId) ??
      targetScene.checkpoints[0];
    const spawnPos = cp ? cp.pos : targetScene.defaultSpawn;

    this.state.player.hpQuarters = this.state.player.hpMaxQuarters;
    this.state.player.energy = this.state.player.energyMax;
    this.state.player.invulnTimer = 1.5;
    this.state.player.ranOutSupershoting = false;
    this.state.arena.active = false;
    this.state.race.active = false;

    const evs: SimEvent[] = [];
    loadSceneIntoState(this.state, targetScene.id, spawnPos, (ev) => evs.push(ev));
    this.state.mode = 'Playing';
    this.prevSnapshot = createRenderSnapshot(this.state);
    this.audio.playSfx('PlayerSpawn');
    this.dispatchSimEvents(evs);
    this.saveNow();
    this.refreshUiNow();
  }

  public teleportToCheckpoint(checkpointId: string, sceneId?: SceneId, pos?: Vec2): void {
    if (sceneId) {
      const sc = getSceneDef(sceneId);
      const cp = sc.checkpoints.find((c) => c.id === checkpointId);
      const targetPos = pos ?? cp?.pos ?? sc.defaultSpawn;
      this.state.activeCheckpointId = cp?.id ?? checkpointId;
      this.state.discoveredCheckpoints[this.state.activeCheckpointId] = true;
      this.warpToScene(sc.id, targetPos);
      this.state.mode = 'Playing';
      this.audio.playSfx('Teleport');
      this.saveNow();
      this.refreshUiNow();
      return;
    }

    for (const sid of SCENE_IDS) {
      const sc = getSceneDef(sid);
      const cp = sc.checkpoints.find((c) => c.id === checkpointId);
      if (cp) {
        this.state.activeCheckpointId = cp.id;
        this.state.discoveredCheckpoints[cp.id] = true;
        this.warpToScene(sc.id, pos ?? cp.pos);
        this.state.mode = 'Playing';
        this.audio.playSfx('Teleport');
        this.saveNow();
        this.refreshUiNow();
        return;
      }
    }
  }

  // =========================================================================
  // UI Callback Handlers (Options, Stats, Modules, Shop, Dialog)
  // =========================================================================

  public updateOptions(patch: Partial<GameOptions>): void {
    const prev = this.saveManager.getOptions();
    const next = this.saveManager.updateOptions(patch);

    this.audio.setVolumes(next.masterVolume, next.musicVolume, next.sfxVolume);
    this.input.setControlMode(next.controlMode);

    if (next.render.colorBlindMode !== prev.render.colorBlindMode) {
      this.assets.setColorBlindMode(next.render.colorBlindMode);
    }
    if (next.render.artPackMode !== prev.render.artPackMode) {
      this.assets.setArtPackMode(next.render.artPackMode);
    }

    if (next.invincibility || next.infiniteEnergy || next.gameSpeed < 1.0) {
      const slot = this.saveManager.getSlot(this.state.slotIndex);
      if (!slot.empty) {
        slot.accessibilityChanged = true;
        this.saveManager.save();
      }
    }
    this.refreshUiNow();
  }

  public setDifficulty(difficulty: DifficultyId): void {
    this.state.difficulty = difficulty;
    if (DIFFICULTY_RANK[difficulty] < DIFFICULTY_RANK[this.state.difficultyLowestChosen]) {
      this.state.difficultyLowestChosen = difficulty;
    }
    this.saveNow();
    this.refreshUiNow();
  }

  private handleUpgradeStat(stat: SpendableStatId): void {
    const evs: SimEvent[] = [];
    const ok = upgradeStat(this.state, stat, (ev) => evs.push(ev));
    this.dispatchSimEvents(evs);
    if (ok) this.saveNow();
    this.refreshUiNow();
  }

  private handleDowngradeStat(stat: SpendableStatId): void {
    const evs: SimEvent[] = [];
    const ok = downgradeStat(this.state, stat, (ev) => evs.push(ev));
    this.dispatchSimEvents(evs);
    if (ok) this.saveNow();
    this.refreshUiNow();
  }

  private handleToggleModule(moduleId: ModuleId): void {
    const ok = toggleModuleEquipped(this.state, moduleId);
    if (ok) {
      this.audio.playSfx('MenuSubmit');
      this.saveNow();
    } else {
      this.audio.playSfx('Failure');
    }
    this.refreshUiNow();
  }

  private handleBuyShopItem(itemId: string): void {
    const evs: SimEvent[] = [];
    const res = purchaseShopItem(this.state, itemId, (ev) => evs.push(ev));
    this.dispatchSimEvents(evs);
    if (res.ok) {
      this.saveNow();
    }
    this.refreshUiNow();
  }

  private handleAdvanceDialog(): void {
    const dlg = this.state.dialog;
    if (!dlg) {
      this.resumePlaying();
      return;
    }
    if (dlg.lineIndex + 1 < dlg.lines.length) {
      dlg.lineIndex += 1;
      this.audio.playSfx('MenuNavigation');
    } else {
      this.state.dialog = null;
      this.state.mode = 'Playing';
      this.audio.playSfx('MenuSubmit');
    }
    this.refreshUiNow();
  }

  // =========================================================================
  // Main Decoupled 50 Hz Simulation + Frame-Paced Render Loop
  // =========================================================================

  public start(): void {
    if (this.running || this.disposed) return;
    if (typeof requestAnimationFrame !== 'function') return;
    this.running = true;
    this.lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastRenderMs = this.lastFrameMs;
    this.rafId = requestAnimationFrame(this.loopBound);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private readonly loopBound = (nowMs: number): void => {
    if (!this.running || this.disposed) return;
    this.tickFrame(nowMs);
    this.rafId = requestAnimationFrame(this.loopBound);
  };

  private tickFrame(nowMs: number): void {
    const options = this.saveManager.getOptions();
    const rawDtSec = Math.min(
      Math.max(0, (nowMs - this.lastFrameMs) / 1000),
      MAX_ALLOWED_TIMESTEP,
    );
    this.lastFrameMs = nowMs;

    // 1. Poll unified multi-device InputManager
    const polledInput = this.input.poll(nowMs, options, this.state.player.pos);

    // 2. Global menu toggles & non-gameplay menu navigation
    this.handleOverlayTogglesAndNav(polledInput);

    // 3. Fixed 50 Hz deterministic simulation accumulator when actively Playing
    const isPlaying = this.state.mode === 'Playing' && !this.ui.isOptionsOpen();
    this.input.setGameplayActive(isPlaying);
    if (isPlaying) {
      // Latch one-shot gameplay edge presses across render frames where accumulator < FIXED_DT
      if (polledInput.dashPressed) this.pendingDashPressed = true;
      if (polledInput.powerBombPressed) this.pendingPowerBombPressed = true;
      if (polledInput.powerSlowPressed) this.pendingPowerSlowPressed = true;
      if (polledInput.powerAllyPressed) this.pendingPowerAllyPressed = true;
      if (polledInput.interactPressed) this.pendingInteractPressed = true;

      this.accumulator += rawDtSec * options.gameSpeed;
      let steps = 0;
      let stepInput: InputFrame = {
        ...polledInput,
        dashPressed: this.pendingDashPressed,
        powerBombPressed: this.pendingPowerBombPressed,
        powerSlowPressed: this.pendingPowerSlowPressed,
        powerAllyPressed: this.pendingPowerAllyPressed,
        interactPressed: this.pendingInteractPressed,
      };

      while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
        this.prevSnapshot = createRenderSnapshot(this.state);
        const events = stepSim(this.state, stepInput, options, this.worldHooks);
        this.dispatchSimEvents(events);

        // Clear latched edges ONLY once consumed by a real sim step, and strip for extra substeps
        if (steps === 0) {
          this.clearPendingGameplayEdges();
          stepInput = {
            ...stepInput,
            dashPressed: false,
            powerBombPressed: false,
            powerSlowPressed: false,
            powerAllyPressed: false,
            interactPressed: false,
            pausePressed: false,
            mapPressed: false,
            upgradesPressed: false,
            menuNav: null,
          };
        }

        this.accumulator -= FIXED_DT;
        steps += 1;

        if (this.state.mode !== 'Playing') {
          this.accumulator = 0;
          this.clearPendingGameplayEdges();
          break;
        }
      }
      if (steps >= MAX_SUBSTEPS && this.accumulator > FIXED_DT) {
        this.accumulator = FIXED_DT;
      }
    } else {
      this.clearPendingGameplayEdges();
      // Keep engine hum loops quiet while paused or on Title, and keep adaptive music synced to active mode/biome
      this.audio.updateEngineLoops(false, false, 0);
      this.audio.syncMusicFromState(this.state);
    }

    // 4. Frame-paced render honoring RenderSettings.fpsCap & interpolationMode
    const fpsCap = options.render.fpsCap;
    const minFrameIntervalMs = fpsCap === 'uncapped' ? 0 : 1000 / fpsCap;
    const elapsedRenderMs = nowMs - this.lastRenderMs;

    if (fpsCap === 'uncapped' || elapsedRenderMs >= minFrameIntervalMs - 1.5) {
      const renderDt = Math.min(0.1, Math.max(0.001, elapsedRenderMs / 1000));
      this.lastRenderMs = nowMs;

      const interpAlpha =
        options.render.interpolationMode === 'classic_50hz_snap' || !isPlaying
          ? 1.0
          : clamp01(this.accumulator / FIXED_DT);

      this.renderer.render(
        this.state,
        this.prevSnapshot,
        interpAlpha,
        this.buildRenderSceneContext(),
        options.render,
        renderDt,
      );

      this.refreshUiNow();

      if (this.debugDrawer.isOpen()) {
        const m = this.renderer.getMetrics();
        this.debugDrawer.update(
          this.state,
          options,
          {
            fps: m.fps,
            backend: m.backend,
            drawCalls: m.drawCalls,
            localPackLoaded: m.localPackLoaded,
            stateHash: hashSimState(this.state),
            activeDevice: this.input.getActiveDevice(),
            touchActive: this.input.isTouchActive(),
            artPackMode: this.assets.getEffectiveArtPackMode(),
            customPackAvailable: this.assets.isCustomPackAvailable(),
          },
          nowMs,
        );
      }
    }
  }

  private clearPendingGameplayEdges(): void {
    this.pendingDashPressed = false;
    this.pendingPowerBombPressed = false;
    this.pendingPowerSlowPressed = false;
    this.pendingPowerAllyPressed = false;
    this.pendingInteractPressed = false;
  }

  private handleOverlayTogglesAndNav(input: InputFrame): void {
    const mode = this.state.mode;

    if (input.pausePressed) {
      if (this.ui.isOptionsOpen()) {
        this.ui.closeOptions();
        this.audio.playSfx('MenuCancel');
        this.refreshUiNow();
        return;
      }
      if (mode === 'Playing') {
        this.state.mode = 'Paused';
        this.audio.playSfx('MenuSubmit');
        this.refreshUiNow();
        return;
      }
      if (
        mode === 'Paused' ||
        mode === 'Upgrades' ||
        mode === 'Map' ||
        mode === 'Shop' ||
        mode === 'Dialog' ||
        mode === 'ArenaSelect'
      ) {
        this.state.dialog = null;
        this.state.activeMerchantNpc = null;
        this.state.mode = 'Playing';
        this.audio.playSfx('MenuCancel');
        this.refreshUiNow();
        return;
      }
    }

    if (input.upgradesPressed && !this.ui.isOptionsOpen()) {
      if (mode === 'Playing') {
        this.state.mode = 'Upgrades';
        this.audio.playSfx('MenuSubmit');
        this.refreshUiNow();
        return;
      }
      if (mode === 'Upgrades') {
        this.state.mode = 'Playing';
        this.audio.playSfx('MenuCancel');
        this.refreshUiNow();
        return;
      }
    }

    if (input.mapPressed && !this.ui.isOptionsOpen()) {
      if (mode === 'Playing') {
        this.state.mode = 'Map';
        this.audio.playSfx('MenuSubmit');
        this.refreshUiNow();
        return;
      }
      if (mode === 'Map') {
        this.state.mode = 'Playing';
        this.audio.playSfx('MenuCancel');
        this.refreshUiNow();
        return;
      }
    }

    if (input.menuNav && (mode !== 'Playing' || this.ui.isOptionsOpen())) {
      this.ui.handleMenuNav(input.menuNav);
      if (input.menuNav === 'up' || input.menuNav === 'down' || input.menuNav === 'left' || input.menuNav === 'right') {
        this.audio.playSfx('MenuNavigation');
      }
    }
  }

  /**
   * Central single-pass event dispatcher so Renderer, Audio, Rumble, UI, Arena,
   * Achievements, and Auto-Save each process emitted `SimEvent[]` exactly once per tick.
   */
  private dispatchSimEvents(events: readonly SimEvent[]): void {
    const options = this.saveManager.getOptions();

    // Update Arena hitless medal tracker & check achievement triggers
    let shouldAutoSave = false;
    let shouldCheckAchievements = false;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'player_damaged':
          notifyArenaPlayerDamaged(this.state);
          break;
        case 'boss_defeated':
          shouldAutoSave = true;
          shouldCheckAchievements = true;
          if (ev.bossId === 'Dungeon5_Boss4' || ev.bossId === 'Snow_BossTrueLast') {
            this.state.mode = 'Victory';
          }
          break;
        case 'pickup_collected':
          if (
            ev.kind !== 'XpCrystal' &&
            ev.kind !== 'HpDrop' &&
            ev.kind !== 'EnergyDrop'
          ) {
            shouldAutoSave = true;
            shouldCheckAchievements = true;
          }
          break;
        case 'scene_transition':
        case 'npc_freed':
        case 'shop_purchased':
        case 'race_finished':
        case 'arena_stage_cleared':
        case 'achievement_unlocked':
        case 'level_up':
          shouldAutoSave = true;
          shouldCheckAchievements = true;
          break;
        case 'sfx':
          if (ev.sfx === 'CheckpointActivation') {
            shouldAutoSave = true;
          }
          break;
        default:
          break;
      }
    }

    // Also trigger achievement evaluation if needed, appending any newly unlocked events
    let finalEvents = events;
    if (shouldCheckAchievements) {
      const extra: SimEvent[] = [];
      checkAchievements(this.state, (ev) => extra.push(ev));
      if (extra.length > 0) {
        finalEvents = [...events, ...extra];
      }
    }

    // Fan out once to Renderer, Audio, Rumble, and HUD UI
    this.renderer.consumeSimEvents(finalEvents, this.state.player.pos, this.state.tick);
    this.audio.consumeEvents(finalEvents, this.state);
    this.input.consumeRumbleEvents(finalEvents, options);
    this.ui.pushSimEvents(finalEvents);

    if (shouldAutoSave && this.state.mode !== 'Title') {
      this.saveNow();
    }
  }

  private computeInteractPrompt(): string | null {
    if (this.state.mode !== 'Playing') return null;
    const p = this.state.player.pos;
    for (const npc of this.state.npcs) {
      const d = Math.hypot(p.x - npc.pos.x, p.y - npc.pos.y);
      if (d <= 2.8) {
        if (npc.crystalized) return `Free ${npc.displayName}`;
        if (npc.role === 'merchant' || npc.role === 'blacksmith') {
          return `Shop — ${npc.displayName}`;
        }
        return `Talk to ${npc.displayName}`;
      }
    }
    return null;
  }

  private refreshUiNow(): void {
    this.input.setGameplayActive(this.state.mode === 'Playing' && !this.ui.isOptionsOpen());
    this.audio.syncMusicFromState(this.state);
    const scene = getSceneDef(this.state.sceneId);
    const metrics = this.renderer.getMetrics();
    const merchantNpc = this.state.activeMerchantNpc;
    const shopItems = merchantNpc ? getShopItemsForNpc(merchantNpc) : undefined;
    const merchantTitle = merchantNpc ? NPC_NAMES[merchantNpc] : undefined;

    this.ui.update({
      state: this.state,
      saveRoot: this.saveManager.getRoot(),
      options: this.saveManager.getOptions(),
      activeDevice: this.input.getActiveDevice(),
      customPack: this.getCustomPackUiStatus(),
      scene,
      shopItems,
      merchantTitle,
      metrics: {
        fps: metrics.fps,
        backend: metrics.backend,
        drawCalls: metrics.drawCalls,
      },
      interactPrompt: this.computeInteractPrompt(),
    });
  }

  // =========================================================================
  // Public Control & DebugBridge Operations
  // =========================================================================

  public stepFixed(ticks: number, inputPatch?: Partial<InputFrame>): SimEvent[] {
    const count = Math.max(0, Math.floor(ticks));
    const options = this.saveManager.getOptions();
    const base = createNeutralInputFrame(this.input.getActiveDevice());
    const merged: InputFrame = { ...base, ...inputPatch };
    const collected: SimEvent[] = [];

    if (this.state.mode === 'Title' && count > 0) {
      this.state.mode = 'Playing';
    }

    for (let i = 0; i < count; i++) {
      this.prevSnapshot = createRenderSnapshot(this.state);
      const stepIn: InputFrame =
        i === 0
          ? merged
          : {
              ...merged,
              dashPressed: false,
              powerBombPressed: false,
              powerSlowPressed: false,
              powerAllyPressed: false,
              interactPressed: false,
              pausePressed: false,
              mapPressed: false,
              upgradesPressed: false,
              menuNav: null,
            };
      const evs = stepSim(this.state, stepIn, options, this.worldHooks);
      this.dispatchSimEvents(evs);
      collected.push(...evs);
    }

    // Re-render one crisp frame if running in browser
    this.renderer.render(
      this.state,
      this.prevSnapshot,
      1.0,
      this.buildRenderSceneContext(),
      options.render,
      FIXED_DT,
    );
    this.refreshUiNow();
    return collected;
  }

  private buildRenderSceneContext() {
    const scene = getSceneDef(this.state.sceneId);
    const biomeProfile = getBiomeProfile(this.state.biome);
    const activeRaceCourse =
      this.state.race.active && this.state.race.raceId
        ? getRaceDef(this.state.race.raceId) ?? null
        : null;
    const activeRaceBonusTorchIndices = activeRaceCourse
      ? RACE_BONUS_TORCH_INDICES[activeRaceCourse.id]
      : undefined;
    return {
      scene,
      biomeProfile,
      activeRaceCourse,
      activeRaceBonusTorchIndices,
    };
  }

  public warpToScene(sceneId: SceneId, pos?: Vec2): void {
    const evs: SimEvent[] = [];
    loadSceneIntoState(this.state, sceneId, pos, (ev) => evs.push(ev));
    this.state.camera.pos = { x: this.state.player.pos.x, y: this.state.player.pos.y };
    this.state.camera.prevPos = { x: this.state.player.pos.x, y: this.state.player.pos.y };
    this.prevSnapshot = createRenderSnapshot(this.state);
    this.dispatchSimEvents(evs);
    this.refreshUiNow();
  }

  public startRaceById(raceId: string): void {
    const course = getRaceDef(raceId);
    if (course && this.state.sceneId !== course.sceneId) {
      const startCp = course.checkpoints[0];
      const spawnPos = startCp ? { x: startCp.pos.x, y: startCp.pos.y - 3.0 } : undefined;
      this.warpToScene(course.sceneId, spawnPos);
    }
    if (this.state.mode === 'Title') {
      this.state.mode = 'Playing';
    }
    const evs: SimEvent[] = [];
    startRace(this.state, raceId, (ev) => evs.push(ev));
    this.state.camera.pos = { x: this.state.player.pos.x, y: this.state.player.pos.y };
    this.state.camera.prevPos = { x: this.state.player.pos.x, y: this.state.player.pos.y };
    this.prevSnapshot = createRenderSnapshot(this.state);
    this.dispatchSimEvents(evs);
    this.refreshUiNow();
  }

  public startArenaStageAt(stageIndex: number): void {
    if (this.state.sceneId !== 'CaveArena') {
      this.warpToScene('CaveArena', { x: 0, y: -8 });
    }
    this.state.mode = 'Playing';
    const evs: SimEvent[] = [];
    startArenaStage(this.state, stageIndex, (ev) => evs.push(ev));
    this.dispatchSimEvents(evs);
    this.refreshUiNow();
  }

  public saveNow(): void {
    if (this.state.mode === 'Title') {
      this.saveManager.save();
      return;
    }
    const opts = this.saveManager.getOptions();
    const accChanged = opts.invincibility || opts.infiniteEnergy || opts.gameSpeed < 1.0;
    this.saveManager.saveSlotFromSimState(this.state, accChanged);
  }

  public resetSave(): void {
    this.saveManager.resetAll();
    const freshSlot = this.saveManager.getSlot(0);
    this.state = this.createHydratedStateFromSlot(freshSlot, 'Title');
    this.prevSnapshot = createRenderSnapshot(this.state);
    this.ui.closeOptions();
    this.audio.playMusic('TitleScreen', 0.4);
    this.refreshUiNow();
  }

  public createDebugBridge(): DebugBridge {
    return {
      version: APP_VERSION,
      simHz: SIM_HZ,
      getState: () => this.state,
      getStateHash: () => hashSimState(this.state),
      getOptions: () => this.saveManager.getOptions(),
      getInputDevice: () => this.input.getActiveDevice(),
      getTouchOverlayState: () => this.input.getTouchOverlayState(),
      getGamepadCalibrations: () => this.input.getGamepadCalibrations(),
      stepFixed: (ticks, input) => this.stepFixed(ticks, input),
      warpToScene: (sceneId, pos) => this.warpToScene(sceneId, pos),
      setDifficulty: (difficulty) => this.setDifficulty(difficulty),
      grantSkill: (skill: SkillId) => {
        this.state.player.skills[skill] = true;
        this.refreshUiNow();
      },
      grantModule: (module: ModuleId, equip = true) => {
        const evs: SimEvent[] = [];
        grantModule(this.state, module, equip, (ev) => evs.push(ev));
        this.dispatchSimEvents(evs);
        this.refreshUiNow();
      },
      grantStatsPoints: (amount: number) => {
        this.state.player.statsPoints += amount;
        this.refreshUiNow();
      },
      grantCurrency: (currency, amount) => {
        if (currency === 'SuperCrystal') {
          this.state.player.superCrystals += amount;
        } else {
          this.state.player.scarabs += amount;
        }
        this.refreshUiNow();
      },
      setPlayerHpQuarters: (quarters: number) => {
        const clamped = Math.max(
          0,
          Math.min(this.state.player.hpMaxQuarters, Math.floor(quarters)),
        );
        this.state.player.hpQuarters = clamped;
        if (clamped === 0 && this.state.mode === 'Playing') {
          this.state.mode = 'GameOver';
        }
        this.refreshUiNow();
      },
      setRenderSettings: (patch: Partial<RenderSettings>) => {
        this.updateOptions({
          render: { ...this.saveManager.getOptions().render, ...patch },
        });
      },
      setArtPackMode: (mode: ArtPackMode) => this.setArtPackMode(mode),
      triggerSyntheticTouch: (active = true) => {
        this.input.setSyntheticTouch(active);
        this.refreshUiNow();
      },
      startRace: (raceId: string) => this.startRaceById(raceId),
      startArenaStage: (stageIndex: number) => this.startArenaStageAt(stageIndex),
      saveNow: () => this.saveNow(),
      resetSave: () => this.resetSave(),
      getRenderMetrics: () => this.renderer.getMetrics(),
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();

    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onResizeBound);
      if (window.__KRUNKED_DEBUG__) {
        delete window.__KRUNKED_DEBUG__;
      }
    }

    this.unsubAssets?.();
    this.unsubAssets = null;
    this.debugDrawer.dispose();
    this.ui.dispose();
    this.input.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    this.assets.dispose();
  }
}
