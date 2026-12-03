import {
  DEFAULT_KEYBINDS,
  DIFFICULTY_IDS,
  type ArtPackMode,
  type ColorBlindMode,
  type ControlModeType,
  type DifficultyId,
  type GameOptions,
  type InputDeviceKind,
  type MenuNavAction,
  type RenderFpsCap,
  type RenderInterpolationMode,
} from '../contracts';
import { formatKeyCode, renderControlGlyphSvg } from './Glyphs';
import type { CustomPackUiStatus } from './TitleScreen';

export interface OptionsScreenCallbacks {
  onUpdateOptions(patch: Partial<GameOptions>): void;
  onChangeDifficulty?(difficulty: DifficultyId): void;
  onLoadCustomPack(): void;
  onToggleArtPackMode(mode: ArtPackMode): void;
  onRebindListeningChange?(listening: boolean): void;
  onClose(): void;
}

export interface OptionsRenderState {
  readonly options: GameOptions;
  readonly difficulty: DifficultyId;
  readonly activeDevice: InputDeviceKind;
  readonly customPack: CustomPackUiStatus;
}

type OptionsTab = 'gameplay' | 'graphics' | 'audio' | 'controls';
const TABS: readonly OptionsTab[] = ['gameplay', 'graphics', 'audio', 'controls'];

const FPS_CAPS: readonly RenderFpsCap[] = [30, 60, 120, 'uncapped'];
const INTERP_MODES: readonly RenderInterpolationMode[] = [
  'interpolated',
  'classic_50hz_snap',
];
const CONTROL_MODES: readonly ControlModeType[] = [
  'Manual',
  'AimAssist',
  'AutoFire',
];
const COLORBLIND_MODES: readonly ColorBlindMode[] = [
  'none',
  'protanopia',
  'deuteranopia',
  'tritanopia',
  'high_contrast',
];
const CURSOR_SIZES: readonly ('small' | 'medium' | 'large')[] = [
  'small',
  'medium',
  'large',
];

const KEYBIND_ACTIONS: readonly { key: string; label: string; fallback: string }[] = [
  { key: 'moveUp', label: 'Move Up', fallback: 'KeyW' },
  { key: 'moveDown', label: 'Move Down', fallback: 'KeyS' },
  { key: 'moveLeft', label: 'Move Left', fallback: 'KeyA' },
  { key: 'moveRight', label: 'Move Right', fallback: 'KeyD' },
  { key: 'fire', label: 'Primary Fire', fallback: 'Mouse0' },
  { key: 'supershot', label: 'Supershot', fallback: 'Mouse2' },
  { key: 'dashBoost', label: 'Dash', fallback: 'Space' },
  { key: 'boost', label: 'Boost', fallback: 'ShiftLeft' },
  { key: 'slowMove', label: 'Focus / Slow Move', fallback: 'ControlLeft' },
  { key: 'powerBomb', label: 'Power: Bomb', fallback: 'Digit1' },
  { key: 'powerSlow', label: 'Power: Slow', fallback: 'Digit2' },
  { key: 'powerAlly', label: 'Power: Ally', fallback: 'Digit3' },
  { key: 'interact', label: 'Interact', fallback: 'KeyF' },
  { key: 'teleport', label: 'Teleport (Hold)', fallback: 'KeyT' },
  { key: 'map', label: 'World Map', fallback: 'KeyM' },
  { key: 'upgrades', label: 'Inventory / Upgrades', fallback: 'Tab' },
  { key: 'pause', label: 'Pause Menu', fallback: 'Escape' },
];

function cycleValue<T>(list: readonly T[], current: T, delta: number): T {
  const idx = list.indexOf(current);
  const start = idx >= 0 ? idx : 0;
  return list[(start + delta + list.length) % list.length];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatColorBlindLabel(mode: ColorBlindMode): string {
  switch (mode) {
    case 'none':
      return 'None';
    case 'protanopia':
      return 'Protanopia';
    case 'deuteranopia':
      return 'Deuteranopia';
    case 'tritanopia':
      return 'Tritanopia';
    case 'high_contrast':
      return 'High Contrast';
  }
}

/**
 * Interactive Storybook Options Panel covering:
 * - FPS Cap (30/60/120/Uncapped) + 50 Hz Classic Snap
 * - Difficulty, Control Mode (Manual/AimAssist/AutoFire), ColorBlind Mode
 * - Accessibility (Game Speed 50%-100%, Invincibility, Infinite Energy)
 * - Audio Sliders (Master/Music/SFX) & Rumble toggle
 * - Screen Shake, Screen Flash, Bloom, 2D Radial Lighting, Lens Distortion, Cursor Size, FPS Pill
 * - Art Pack Mode Toggle & Load Custom Pack
 * - Interactive Keybinds Remapper + Reset Defaults
 * Full Gamepad D-Pad/Left-Stick/Bumper + Keyboard + Mouse + Touch support!
 */
export class OptionsScreen {
  private rootEl: HTMLDivElement | null = null;
  private callbacks: OptionsScreenCallbacks;

  private activeTab: OptionsTab = 'gameplay';
  private focusedRow = 0;
  private listeningBindKey: string | null = null;
  private lastSig = '';
  private lastState: OptionsRenderState | null = null;

  private readonly handleCaptureKeyDownBound: (e: KeyboardEvent) => void;
  private readonly handleCaptureMouseDownBound: (e: MouseEvent) => void;

  constructor(callbacks: OptionsScreenCallbacks) {
    this.callbacks = callbacks;
    this.handleCaptureKeyDownBound = this.onCaptureKeyDown.bind(this);
    this.handleCaptureMouseDownBound = this.onCaptureMouseDown.bind(this);
  }

  mount(parent: HTMLElement): void {
    if (typeof document === 'undefined') return;
    this.dispose();
    const root = document.createElement('div');
    root.className = 'km-screen-backdrop km-options-screen';
    root.style.display = 'none';
    root.addEventListener('click', (e) => this.handleClick(e));
    root.addEventListener('input', (e) => this.handleRangeInput(e));
    parent.appendChild(root);
    this.rootEl = root;
  }

  setVisible(visible: boolean): void {
    if (!this.rootEl) return;
    this.rootEl.style.display = visible ? 'flex' : 'none';
    if (!visible) {
      this.stopListeningForRebind();
    }
  }

  update(state: OptionsRenderState): void {
    this.lastState = state;
    if (!this.rootEl) return;
    const sig = this.computeSignature(state);
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    this.render(state);
  }

  handleMenuNav(action: MenuNavAction): void {
    if (this.listeningBindKey !== null) {
      if (action === 'cancel') {
        this.stopListeningForRebind();
        this.invalidateAndRender();
      }
      return;
    }

    const state = this.lastState;
    if (!state) return;

    if (action === 'cancel') {
      this.callbacks.onClose();
      return;
    }

    if (action === 'tabLeft' || action === 'tabRight') {
      const idx = TABS.indexOf(this.activeTab);
      const delta = action === 'tabRight' ? 1 : -1;
      this.activeTab = TABS[(idx + delta + TABS.length) % TABS.length];
      this.focusedRow = 0;
      this.invalidateAndRender();
      return;
    }

    const rowCount = this.getRowCountForTab(this.activeTab);
    if (action === 'up') {
      this.focusedRow = (this.focusedRow - 1 + rowCount) % rowCount;
      this.invalidateAndRender();
      return;
    }
    if (action === 'down') {
      this.focusedRow = (this.focusedRow + 1) % rowCount;
      this.invalidateAndRender();
      return;
    }

    if (action === 'left' || action === 'right' || action === 'confirm') {
      const delta = action === 'left' ? -1 : 1;
      this.applyRowNavAction(state, this.focusedRow, delta, action === 'confirm');
    }
  }

  dispose(): void {
    this.stopListeningForRebind();
    if (this.rootEl && this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.rootEl = null;
    this.lastSig = '';
  }

  private getRowCountForTab(tab: OptionsTab): number {
    switch (tab) {
      case 'gameplay':
        return 5;
      case 'graphics':
        return 11;
      case 'audio':
        return 4;
      case 'controls':
        return KEYBIND_ACTIONS.length + 1; // + Reset Defaults
    }
  }

  private applyRowNavAction(
    state: OptionsRenderState,
    row: number,
    delta: number,
    isConfirm: boolean,
  ): void {
    const { options } = state;

    if (this.activeTab === 'gameplay') {
      switch (row) {
        case 0:
          this.callbacks.onChangeDifficulty?.(
            cycleValue(DIFFICULTY_IDS, state.difficulty, delta),
          );
          break;
        case 1:
          this.callbacks.onUpdateOptions({
            controlMode: cycleValue(CONTROL_MODES, options.controlMode, delta),
          });
          break;
        case 2:
          this.callbacks.onUpdateOptions({
            gameSpeed: Number(
              clamp(options.gameSpeed + delta * 0.05, 0.5, 1.0).toFixed(2),
            ),
          });
          break;
        case 3:
          this.callbacks.onUpdateOptions({ invincibility: !options.invincibility });
          break;
        case 4:
          this.callbacks.onUpdateOptions({ infiniteEnergy: !options.infiniteEnergy });
          break;
      }
      return;
    }

    if (this.activeTab === 'graphics') {
      const r = options.render;
      switch (row) {
        case 0:
          this.callbacks.onUpdateOptions({
            render: { ...r, fpsCap: cycleValue(FPS_CAPS, r.fpsCap, delta) },
          });
          break;
        case 1:
          this.callbacks.onUpdateOptions({
            render: {
              ...r,
              interpolationMode: cycleValue(INTERP_MODES, r.interpolationMode, delta),
            },
          });
          break;
        case 2:
          this.callbacks.onToggleArtPackMode(
            state.customPack.mode === 'custom' ? 'builtin' : 'custom',
          );
          break;
        case 3:
          if (isConfirm) this.callbacks.onLoadCustomPack();
          break;
        case 4:
          this.callbacks.onUpdateOptions({
            render: {
              ...r,
              colorBlindMode: cycleValue(COLORBLIND_MODES, r.colorBlindMode, delta),
            },
          });
          break;
        case 5:
          this.callbacks.onUpdateOptions({
            render: {
              ...r,
              screenShake: Number(
                clamp(r.screenShake + delta * 0.1, 0, 1).toFixed(2),
              ),
            },
          });
          break;
        case 6:
          this.callbacks.onUpdateOptions({
            render: { ...r, screenFlash: !r.screenFlash },
          });
          break;
        case 7:
          this.callbacks.onUpdateOptions({
            render: { ...r, bloomEnabled: !r.bloomEnabled },
          });
          break;
        case 8:
          this.callbacks.onUpdateOptions({
            render: { ...r, radialLightingEnabled: !r.radialLightingEnabled },
          });
          break;
        case 9:
          this.callbacks.onUpdateOptions({
            render: {
              ...r,
              cursorSize: cycleValue(CURSOR_SIZES, r.cursorSize, delta),
            },
          });
          break;
        case 10:
          this.callbacks.onUpdateOptions({
            render: { ...r, showFpsOverlay: !r.showFpsOverlay },
          });
          break;
      }
      return;
    }

    if (this.activeTab === 'audio') {
      switch (row) {
        case 0:
          this.callbacks.onUpdateOptions({
            masterVolume: Number(
              clamp(options.masterVolume + delta * 0.05, 0, 1).toFixed(2),
            ),
          });
          break;
        case 1:
          this.callbacks.onUpdateOptions({
            musicVolume: Number(
              clamp(options.musicVolume + delta * 0.05, 0, 1).toFixed(2),
            ),
          });
          break;
        case 2:
          this.callbacks.onUpdateOptions({
            sfxVolume: Number(
              clamp(options.sfxVolume + delta * 0.05, 0, 1).toFixed(2),
            ),
          });
          break;
        case 3:
          this.callbacks.onUpdateOptions({ rumble: !options.rumble });
          break;
      }
      return;
    }

    if (this.activeTab === 'controls' && isConfirm) {
      if (row < KEYBIND_ACTIONS.length) {
        this.startListeningForRebind(KEYBIND_ACTIONS[row].key);
      } else {
        this.resetDefaultKeybinds();
      }
    }
  }

  private handleClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target || !this.lastState) return;
    if (this.listeningBindKey !== null) return;

    const el = target.closest('[data-opt-action]') as HTMLElement | null;
    if (!el) return;
    const action = el.getAttribute('data-opt-action');
    const opts = this.lastState.options;

    switch (action) {
      case 'close':
        this.callbacks.onClose();
        break;
      case 'tab': {
        const tab = el.getAttribute('data-tab') as OptionsTab | null;
        if (tab && TABS.includes(tab)) {
          this.activeTab = tab;
          this.focusedRow = 0;
          this.invalidateAndRender();
        }
        break;
      }
      case 'cycle-diff':
        this.callbacks.onChangeDifficulty?.(
          cycleValue(DIFFICULTY_IDS, this.lastState.difficulty, 1),
        );
        break;
      case 'cycle-control-mode':
        this.callbacks.onUpdateOptions({
          controlMode: cycleValue(CONTROL_MODES, opts.controlMode, 1),
        });
        break;
      case 'toggle-invincibility':
        this.callbacks.onUpdateOptions({ invincibility: !opts.invincibility });
        break;
      case 'toggle-inf-energy':
        this.callbacks.onUpdateOptions({ infiniteEnergy: !opts.infiniteEnergy });
        break;
      case 'cycle-fps':
        this.callbacks.onUpdateOptions({
          render: {
            ...opts.render,
            fpsCap: cycleValue(FPS_CAPS, opts.render.fpsCap, 1),
          },
        });
        break;
      case 'toggle-snap':
        this.callbacks.onUpdateOptions({
          render: {
            ...opts.render,
            interpolationMode:
              opts.render.interpolationMode === 'classic_50hz_snap'
                ? 'interpolated'
                : 'classic_50hz_snap',
          },
        });
        break;
      case 'toggle-art':
        this.callbacks.onToggleArtPackMode(
          this.lastState.customPack.mode === 'custom' ? 'builtin' : 'custom',
        );
        break;
      case 'load-pack':
        this.callbacks.onLoadCustomPack();
        break;
      case 'cycle-colorblind':
        this.callbacks.onUpdateOptions({
          render: {
            ...opts.render,
            colorBlindMode: cycleValue(
              COLORBLIND_MODES,
              opts.render.colorBlindMode,
              1,
            ),
          },
        });
        break;
      case 'toggle-flash':
        this.callbacks.onUpdateOptions({
          render: { ...opts.render, screenFlash: !opts.render.screenFlash },
        });
        break;
      case 'toggle-bloom':
        this.callbacks.onUpdateOptions({
          render: { ...opts.render, bloomEnabled: !opts.render.bloomEnabled },
        });
        break;
      case 'toggle-lighting':
        this.callbacks.onUpdateOptions({
          render: {
            ...opts.render,
            radialLightingEnabled: !opts.render.radialLightingEnabled,
          },
        });
        break;
      case 'cycle-cursor':
        this.callbacks.onUpdateOptions({
          render: {
            ...opts.render,
            cursorSize: cycleValue(CURSOR_SIZES, opts.render.cursorSize, 1),
          },
        });
        break;
      case 'toggle-fps-pill':
        this.callbacks.onUpdateOptions({
          render: {
            ...opts.render,
            showFpsOverlay: !opts.render.showFpsOverlay,
          },
        });
        break;
      case 'toggle-rumble':
        this.callbacks.onUpdateOptions({ rumble: !opts.rumble });
        break;
      case 'rebind': {
        const key = el.getAttribute('data-bind-key');
        if (key) {
          this.startListeningForRebind(key);
        }
        break;
      }
      case 'reset-binds':
        this.resetDefaultKeybinds();
        break;
      default:
        break;
    }
  }

  private handleRangeInput(e: Event): void {
    const input = e.target as HTMLInputElement | null;
    if (!input || !this.lastState) return;
    const rangeKey = input.getAttribute('data-opt-range');
    if (!rangeKey) return;
    const val = Number(input.value);
    if (!Number.isFinite(val)) return;

    const opts = this.lastState.options;
    switch (rangeKey) {
      case 'gameSpeed':
        this.callbacks.onUpdateOptions({ gameSpeed: clamp(val, 0.5, 1.0) });
        break;
      case 'screenShake':
        this.callbacks.onUpdateOptions({
          render: { ...opts.render, screenShake: clamp(val, 0, 1) },
        });
        break;
      case 'masterVolume':
        this.callbacks.onUpdateOptions({ masterVolume: clamp(val, 0, 1) });
        break;
      case 'musicVolume':
        this.callbacks.onUpdateOptions({ musicVolume: clamp(val, 0, 1) });
        break;
      case 'sfxVolume':
        this.callbacks.onUpdateOptions({ sfxVolume: clamp(val, 0, 1) });
        break;
    }
  }

  private startListeningForRebind(bindKey: string): void {
    this.listeningBindKey = bindKey;
    this.callbacks.onRebindListeningChange?.(true);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.handleCaptureKeyDownBound, true);
      window.addEventListener('mousedown', this.handleCaptureMouseDownBound, true);
    }
    this.invalidateAndRender();
  }

  private stopListeningForRebind(): void {
    if (this.listeningBindKey === null) return;
    this.listeningBindKey = null;
    this.callbacks.onRebindListeningChange?.(false);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleCaptureKeyDownBound, true);
      window.removeEventListener('mousedown', this.handleCaptureMouseDownBound, true);
    }
  }

  private onCaptureKeyDown(e: KeyboardEvent): void {
    if (this.listeningBindKey === null) return;
    e.preventDefault();
    e.stopPropagation();

    if (e.code === 'Escape' && this.listeningBindKey !== 'pause') {
      this.stopListeningForRebind();
      this.invalidateAndRender();
      return;
    }
    this.commitRebind(this.listeningBindKey, e.code);
  }

  private onCaptureMouseDown(e: MouseEvent): void {
    if (this.listeningBindKey === null) return;
    e.preventDefault();
    e.stopPropagation();
    this.commitRebind(this.listeningBindKey, `Mouse${e.button}`);
  }

  private commitRebind(bindKey: string, code: string): void {
    const prev = this.lastState?.options.keybinds ?? DEFAULT_KEYBINDS;
    const nextBinds: Record<string, string> = {
      ...prev,
      [bindKey]: code,
    };
    this.stopListeningForRebind();
    this.callbacks.onUpdateOptions({ keybinds: nextBinds });
    this.invalidateAndRender();
  }

  private resetDefaultKeybinds(): void {
    this.callbacks.onUpdateOptions({
      keybinds: {
        ...DEFAULT_KEYBINDS,
        boost: 'ShiftLeft',
        slowMove: 'ControlLeft',
        interact: 'KeyF',
      },
    });
  }

  private invalidateAndRender(): void {
    this.lastSig = '';
    if (this.lastState) {
      this.update(this.lastState);
    }
  }

  private computeSignature(state: OptionsRenderState): string {
    const o = state.options;
    const r = o.render;
    const kbSig = KEYBIND_ACTIONS.map((a) => o.keybinds[a.key] ?? a.fallback).join(',');
    return `${this.activeTab}:${this.focusedRow}:${this.listeningBindKey ?? ''}|${state.difficulty}:${o.controlMode}:${o.gameSpeed}:${o.invincibility}:${o.infiniteEnergy}:${o.masterVolume}:${o.musicVolume}:${o.sfxVolume}:${o.rumble}|${r.fpsCap}:${r.interpolationMode}:${r.artPackMode}:${r.colorBlindMode}:${r.screenShake}:${r.screenFlash}:${r.bloomEnabled}:${r.radialLightingEnabled}:${r.cursorSize}:${r.showFpsOverlay}|${state.customPack.mode}:${state.customPack.available}|${state.activeDevice}|${kbSig}`;
  }

  private render(state: OptionsRenderState): void {
    if (!this.rootEl) return;
    const { options, activeDevice } = state;

    const contentHtml =
      this.activeTab === 'gameplay'
        ? this.renderGameplayTab(state)
        : this.activeTab === 'graphics'
          ? this.renderGraphicsTab(state)
          : this.activeTab === 'audio'
            ? this.renderAudioTab(state)
            : this.renderControlsTab(state);

    this.rootEl.innerHTML = `
      <div class="km-modal-panel km-options-panel">
        <div class="km-modal-header">
          <div>
            <h2 class="km-modal-title">Options &amp; Accessibility</h2>
            <span class="km-modal-subtitle">Active Input: ${activeDevice.replace('_', ' ').toUpperCase()}</span>
          </div>
          <button type="button" class="km-btn km-btn-secondary" data-opt-action="close" data-ui-interactive="true">
            ${renderControlGlyphSvg('cancel', activeDevice, options.keybinds, 18)} Back
          </button>
        </div>

        <div class="km-tab-bar" role="tablist">
          <button type="button" class="km-tab-btn ${this.activeTab === 'gameplay' ? 'km-tab-active' : ''}" data-opt-action="tab" data-tab="gameplay" data-ui-interactive="true">Gameplay</button>
          <button type="button" class="km-tab-btn ${this.activeTab === 'graphics' ? 'km-tab-active' : ''}" data-opt-action="tab" data-tab="graphics" data-ui-interactive="true">Graphics</button>
          <button type="button" class="km-tab-btn ${this.activeTab === 'audio' ? 'km-tab-active' : ''}" data-opt-action="tab" data-tab="audio" data-ui-interactive="true">Audio</button>
          <button type="button" class="km-tab-btn ${this.activeTab === 'controls' ? 'km-tab-active' : ''}" data-opt-action="tab" data-tab="controls" data-ui-interactive="true">Keybinds</button>
        </div>

        <div class="km-modal-scroll-body">
          ${contentHtml}
        </div>

        <div class="km-modal-footer-hints">
          <span class="km-hint-item">${renderControlGlyphSvg('dash', activeDevice, options.keybinds, 18)}/${renderControlGlyphSvg('supershot', activeDevice, options.keybinds, 18)} Switch Tab</span>
          <span class="km-hint-item">${renderControlGlyphSvg('move', activeDevice, options.keybinds, 18)} Adjust Setting</span>
          <span class="km-hint-item">${renderControlGlyphSvg('cancel', activeDevice, options.keybinds, 18)} Back</span>
        </div>
      </div>
    `;
  }

  private renderGameplayTab(state: OptionsRenderState): string {
    const o = state.options;
    const speedPct = Math.round(o.gameSpeed * 100);
    return `
      <div class="km-opt-list">
        ${this.renderCycleRow(0, 'Difficulty Preset', 'Adjusts enemy HP, bullet speed, and incoming damage.', state.difficulty, 'cycle-diff')}
        ${this.renderCycleRow(1, 'Control Mode', 'Manual aim, Aim Assist soft-lock, or Auto-Fire.', o.controlMode, 'cycle-control-mode')}
        ${this.renderSliderRow(2, 'Accessibility: Game Speed', 'Slow down simulation pace (50% – 100%).', 'gameSpeed', o.gameSpeed, 0.5, 1.0, 0.05, `${speedPct}%`)}
        ${this.renderToggleRow(3, 'Accessibility: Invincibility', 'Ignore all incoming enemy and hazard damage.', o.invincibility, 'toggle-invincibility')}
        ${this.renderToggleRow(4, 'Accessibility: Infinite Energy', 'Boost and Supershot never deplete energy.', o.infiniteEnergy, 'toggle-inf-energy')}
      </div>
    `;
  }

  private renderGraphicsTab(state: OptionsRenderState): string {
    const r = state.options.render;
    const fpsLabel = r.fpsCap === 'uncapped' ? 'Uncapped' : `${r.fpsCap} FPS`;
    const snapOn = r.interpolationMode === 'classic_50hz_snap';
    const artLabel =
      state.customPack.mode === 'custom' ? 'Custom Pack' : 'Built-In Gouache';

    return `
      <div class="km-opt-list">
        ${this.renderCycleRow(0, 'Render FPS Cap', 'Decoupled from 50 Hz fixed simulation.', fpsLabel, 'cycle-fps')}
        ${this.renderToggleRow(1, '50 Hz Classic Snap', 'Snap rendering directly to 50 Hz sim ticks instead of smooth interpolation.', snapOn, 'toggle-snap')}
        ${this.renderCycleRow(2, 'Art Pack Mode', state.customPack.available ? 'Switch live between Built-In Art and Custom Pack.' : 'Load a local pack folder to enable Custom Pack mode.', artLabel, 'toggle-art')}
        ${this.renderButtonRow(3, 'Load Custom Art Pack', 'Select an extracted local asset folder (never uploaded).', 'LOAD CUSTOM PACK', 'load-pack')}
        ${this.renderCycleRow(4, 'ColorBlind / Contrast Mode', 'Adapts projectile & HUD contrast palettes.', formatColorBlindLabel(r.colorBlindMode), 'cycle-colorblind')}
        ${this.renderSliderRow(5, 'Screen Shake Intensity', 'Scale impact and explosion camera shake.', 'screenShake', r.screenShake, 0, 1, 0.05, `${Math.round(r.screenShake * 100)}%`)}
        ${this.renderToggleRow(6, 'Screen Flash', 'Toggle hit and boss transformation flashes.', r.screenFlash, 'toggle-flash')}
        ${this.renderToggleRow(7, 'Gouache Bloom', 'Soft additive glow around bullets and crystals.', r.bloomEnabled, 'toggle-bloom')}
        ${this.renderToggleRow(8, '2D Radial Lighting', 'Dynamic cave & dungeon lantern lighting pass.', r.radialLightingEnabled, 'toggle-lighting')}
        ${this.renderCycleRow(9, 'Aim Cursor Size', 'Pointer reticle scale for Mouse mode.', r.cursorSize.toUpperCase(), 'cycle-cursor')}
        ${this.renderToggleRow(10, 'Show FPS / Hz Overlay', 'Display live FPS, 50 Hz tick pace, and backend in HUD.', r.showFpsOverlay, 'toggle-fps-pill')}
      </div>
    `;
  }

  private renderAudioTab(state: OptionsRenderState): string {
    const o = state.options;
    return `
      <div class="km-opt-list">
        ${this.renderSliderRow(0, 'Master Volume', 'Overall audio loudness across music and effects.', 'masterVolume', o.masterVolume, 0, 1, 0.05, `${Math.round(o.masterVolume * 100)}%`)}
        ${this.renderSliderRow(1, 'Music Volume', 'Biome soundtrack and boss themes.', 'musicVolume', o.musicVolume, 0, 1, 0.05, `${Math.round(o.musicVolume * 100)}%`)}
        ${this.renderSliderRow(2, 'SFX Volume', 'Blasters, impacts, dashes, and crystal chimes.', 'sfxVolume', o.sfxVolume, 0, 1, 0.05, `${Math.round(o.sfxVolume * 100)}%`)}
        ${this.renderToggleRow(3, 'Controller Rumble', 'Dual-motor haptic feedback on supported gamepads.', o.rumble, 'toggle-rumble')}
      </div>
    `;
  }

  private renderControlsTab(state: OptionsRenderState): string {
    const kb = state.options.keybinds;
    const rows = KEYBIND_ACTIONS.map((item, idx) => {
      const listening = this.listeningBindKey === item.key;
      const code = kb[item.key] || item.fallback;
      const focused = this.focusedRow === idx;
      return `
        <div class="km-opt-row ${focused ? 'km-focused' : ''}">
          <div class="km-opt-label">
            <strong>${item.label}</strong>
          </div>
          <button type="button" class="km-btn ${listening ? 'km-btn-gold' : 'km-btn-secondary'} km-bind-btn"
            data-opt-action="rebind" data-bind-key="${item.key}" data-ui-interactive="true">
            ${listening ? 'Press key or click...' : formatKeyCode(code)}
          </button>
        </div>
      `;
    }).join('');

    const resetFocused = this.focusedRow === KEYBIND_ACTIONS.length;
    return `
      <div class="km-opt-list">
        ${rows}
        <div class="km-opt-row ${resetFocused ? 'km-focused' : ''}">
          <div class="km-opt-label">
            <strong>Restore Default Keybinds</strong>
            <span>Resets all keyboard and mouse actions to defaults.</span>
          </div>
          <button type="button" class="km-btn km-btn-danger-ghost" data-opt-action="reset-binds" data-ui-interactive="true">
            Reset Defaults
          </button>
        </div>
      </div>
    `;
  }

  private renderCycleRow(
    rowIdx: number,
    label: string,
    desc: string,
    valueText: string,
    action: string,
  ): string {
    return `
      <div class="km-opt-row ${this.focusedRow === rowIdx ? 'km-focused' : ''}">
        <div class="km-opt-label">
          <strong>${label}</strong>
          <span>${desc}</span>
        </div>
        <button type="button" class="km-btn km-btn-secondary km-opt-val-btn" data-opt-action="${action}" data-ui-interactive="true">
          ◀ ${valueText} ▶
        </button>
      </div>
    `;
  }

  private renderToggleRow(
    rowIdx: number,
    label: string,
    desc: string,
    value: boolean,
    action: string,
  ): string {
    return `
      <div class="km-opt-row ${this.focusedRow === rowIdx ? 'km-focused' : ''}">
        <div class="km-opt-label">
          <strong>${label}</strong>
          <span>${desc}</span>
        </div>
        <button type="button" class="km-btn ${value ? 'km-btn-teal' : 'km-btn-secondary'} km-opt-toggle-btn"
          data-opt-action="${action}" data-on="${value}" data-ui-interactive="true">
          ${value ? 'ON' : 'OFF'}
        </button>
      </div>
    `;
  }

  private renderButtonRow(
    rowIdx: number,
    label: string,
    desc: string,
    btnText: string,
    action: string,
  ): string {
    return `
      <div class="km-opt-row ${this.focusedRow === rowIdx ? 'km-focused' : ''}">
        <div class="km-opt-label">
          <strong>${label}</strong>
          <span>${desc}</span>
        </div>
        <button type="button" class="km-btn km-btn-teal" data-opt-action="${action}" data-ui-interactive="true">
          ${btnText}
        </button>
      </div>
    `;
  }

  private renderSliderRow(
    rowIdx: number,
    label: string,
    desc: string,
    rangeKey: string,
    value: number,
    min: number,
    max: number,
    step: number,
    display: string,
  ): string {
    return `
      <div class="km-opt-row ${this.focusedRow === rowIdx ? 'km-focused' : ''}">
        <div class="km-opt-label">
          <strong>${label}</strong>
          <span>${desc}</span>
        </div>
        <div class="km-opt-slider-wrap">
          <input type="range" class="km-slider" data-opt-range="${rangeKey}"
            min="${min}" max="${max}" step="${step}" value="${value}" data-ui-interactive="true" />
          <span class="km-slider-val">${display}</span>
        </div>
      </div>
    `;
  }
}
