import {
  ACHIEVEMENT_IDS,
  DIFFICULTY_IDS,
  DIFFICULTY_MODIFIERS,
  type ArtPackMode,
  type DifficultyId,
  type GameOptions,
  type InputDeviceKind,
  type MenuNavAction,
  type SaveRootData,
  type SaveSlotData,
} from '../contracts';
import { SCENE_NAMES } from '../data';
import {
  renderControlGlyphSvg,
  renderCurrencyIconSvg,
  renderHeroShipCrestSvg,
  renderQuarterHeartSvg,
} from './Glyphs';

export interface CustomPackUiStatus {
  readonly available: boolean;
  readonly mode: ArtPackMode;
  readonly label?: string;
  readonly textureCount?: number;
  readonly loading?: boolean;
  readonly error?: string | null;
}

export interface TitleScreenCallbacks {
  onStartNewGame(slotIndex: number, difficulty: DifficultyId): void;
  onContinueGame(slotIndex: number): void;
  onDeleteSlot(slotIndex: number): void;
  onOpenOptions(): void;
  onLoadCustomPack(): void;
  onToggleArtPackMode(mode: ArtPackMode): void;
}

export interface TitleScreenRenderState {
  readonly saveRoot: SaveRootData;
  readonly options: GameOptions;
  readonly activeDevice: InputDeviceKind;
  readonly customPack: CustomPackUiStatus;
}

function formatPlaytime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  const remSec = s % 60;
  return `${mins}m ${String(remSec).padStart(2, '0')}s`;
}

/**
 * Branded Title Screen for Krunked Minishoot Adventures.
 * Features 3 Save Slots (New/Continue/Delete + Difficulty Explorer/Original/Advanced),
 * Options button, LOAD CUSTOM PACK button, and live USE BUILT-IN ART <-> USE CUSTOM PACK toggle pill.
 * 100% navigable via Gamepad D-Pad/Left-Stick, Keyboard, Mouse, and Touch.
 */
export class TitleScreen {
  private rootEl: HTMLDivElement | null = null;
  private callbacks: TitleScreenCallbacks;

  // Navigation state:
  // row 0..2 = Save slots 0..2
  // row 3 = Action bar (0: Options, 1: Load Custom Pack, 2: Toggle Art Pack)
  private focusRow = 0;
  private focusActionCol = 0;
  private selectedDifficulties: [DifficultyId, DifficultyId, DifficultyId] = [
    'Original',
    'Original',
    'Original',
  ];
  private pendingDeleteSlot: number | null = null;
  private lastRenderSig = '';
  private lastState: TitleScreenRenderState | null = null;

  constructor(callbacks: TitleScreenCallbacks) {
    this.callbacks = callbacks;
  }

  mount(parent: HTMLElement): void {
    if (typeof document === 'undefined') return;
    this.dispose();
    const root = document.createElement('div');
    root.className = 'km-screen-backdrop km-title-screen';
    root.style.display = 'none';
    root.addEventListener('click', (e) => this.handleClick(e));
    parent.appendChild(root);
    this.rootEl = root;
  }

  setVisible(visible: boolean): void {
    if (!this.rootEl) return;
    this.rootEl.style.display = visible ? 'flex' : 'none';
    if (!visible) {
      this.pendingDeleteSlot = null;
    }
  }

  update(state: TitleScreenRenderState): void {
    this.lastState = state;
    if (!this.rootEl) return;

    const sig = this.computeSignature(state);
    if (sig === this.lastRenderSig) return;
    this.lastRenderSig = sig;
    this.render(state);
  }

  handleMenuNav(action: MenuNavAction): void {
    const state = this.lastState;
    if (!state) return;

    if (this.pendingDeleteSlot !== null) {
      if (action === 'confirm') {
        const slot = this.pendingDeleteSlot;
        this.pendingDeleteSlot = null;
        this.callbacks.onDeleteSlot(slot);
        this.invalidateAndRender();
        return;
      }
      if (action === 'cancel' || action === 'left' || action === 'right') {
        this.pendingDeleteSlot = null;
        this.invalidateAndRender();
        return;
      }
      return;
    }

    if (action === 'up') {
      this.focusRow = (this.focusRow + 3) % 4;
      this.invalidateAndRender();
      return;
    }
    if (action === 'down') {
      this.focusRow = (this.focusRow + 1) % 4;
      this.invalidateAndRender();
      return;
    }
    if (action === 'left' || action === 'right') {
      const delta = action === 'right' ? 1 : -1;
      if (this.focusRow < 3) {
        const slot = state.saveRoot.slots[this.focusRow];
        if (slot && slot.empty) {
          const curIdx = DIFFICULTY_IDS.indexOf(
            this.selectedDifficulties[this.focusRow],
          );
          const nextIdx =
            (curIdx + delta + DIFFICULTY_IDS.length) % DIFFICULTY_IDS.length;
          this.selectedDifficulties[this.focusRow] = DIFFICULTY_IDS[nextIdx];
          this.invalidateAndRender();
        }
      } else {
        this.focusActionCol = (this.focusActionCol + delta + 3) % 3;
        this.invalidateAndRender();
      }
      return;
    }

    if (action === 'confirm') {
      if (this.focusRow < 3) {
        const slot = state.saveRoot.slots[this.focusRow];
        if (slot && slot.empty) {
          this.callbacks.onStartNewGame(
            this.focusRow,
            this.selectedDifficulties[this.focusRow],
          );
        } else {
          this.callbacks.onContinueGame(this.focusRow);
        }
      } else if (this.focusActionCol === 0) {
        this.callbacks.onOpenOptions();
      } else if (this.focusActionCol === 1) {
        this.callbacks.onLoadCustomPack();
      } else {
        this.toggleArtPack(state);
      }
      return;
    }

    if (action === 'cancel' && this.focusRow < 3) {
      const slot = state.saveRoot.slots[this.focusRow];
      if (slot && !slot.empty) {
        this.pendingDeleteSlot = this.focusRow;
        this.invalidateAndRender();
      }
    }
  }

  dispose(): void {
    if (this.rootEl && this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.rootEl = null;
    this.lastRenderSig = '';
  }

  private toggleArtPack(state: TitleScreenRenderState): void {
    const nextMode: ArtPackMode =
      state.customPack.mode === 'custom' ? 'builtin' : 'custom';
    this.callbacks.onToggleArtPackMode(nextMode);
  }

  private handleClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target || !this.lastState) return;

    const btn = target.closest('[data-title-action]') as HTMLElement | null;
    if (!btn) return;
    const action = btn.getAttribute('data-title-action');
    const slotAttr = btn.getAttribute('data-slot');
    const slotIndex = slotAttr !== null ? Number(slotAttr) : 0;

    switch (action) {
      case 'continue':
        this.focusRow = slotIndex;
        this.callbacks.onContinueGame(slotIndex);
        break;
      case 'new':
        this.focusRow = slotIndex;
        this.callbacks.onStartNewGame(
          slotIndex,
          this.selectedDifficulties[slotIndex] ?? 'Original',
        );
        break;
      case 'diff': {
        const diff = btn.getAttribute('data-diff') as DifficultyId | null;
        if (diff && DIFFICULTY_IDS.includes(diff)) {
          this.focusRow = slotIndex;
          this.selectedDifficulties[slotIndex] = diff;
          this.invalidateAndRender();
        }
        break;
      }
      case 'ask-delete':
        this.focusRow = slotIndex;
        this.pendingDeleteSlot = slotIndex;
        this.invalidateAndRender();
        break;
      case 'confirm-delete':
        this.pendingDeleteSlot = null;
        this.callbacks.onDeleteSlot(slotIndex);
        this.invalidateAndRender();
        break;
      case 'cancel-delete':
        this.pendingDeleteSlot = null;
        this.invalidateAndRender();
        break;
      case 'options':
        this.focusRow = 3;
        this.focusActionCol = 0;
        this.callbacks.onOpenOptions();
        break;
      case 'load-pack':
        this.focusRow = 3;
        this.focusActionCol = 1;
        this.callbacks.onLoadCustomPack();
        break;
      case 'toggle-pack':
        this.focusRow = 3;
        this.focusActionCol = 2;
        this.toggleArtPack(this.lastState);
        break;
      default:
        break;
    }
  }

  private invalidateAndRender(): void {
    this.lastRenderSig = '';
    if (this.lastState) {
      this.update(this.lastState);
    }
  }

  private computeSignature(state: TitleScreenRenderState): string {
    const slotSig = state.saveRoot.slots
      .map(
        (s) =>
          `${s.empty}:${s.difficulty}:${s.player.level}:${s.player.hpMaxQuarters}:${s.world.currentScene}:${Math.floor(s.gameStats.playtimeSeconds)}`,
      )
      .join('|');
    const achCount = ACHIEVEMENT_IDS.filter((id) => state.saveRoot.achievements[id]).length;
    return `${slotSig}#${achCount}#${this.focusRow}:${this.focusActionCol}:${this.selectedDifficulties.join(',')}:${this.pendingDeleteSlot}#${state.activeDevice}#${state.customPack.mode}:${state.customPack.available}:${state.customPack.loading ?? false}:${state.customPack.label ?? ''}:${state.customPack.error ?? ''}`;
  }

  private render(state: TitleScreenRenderState): void {
    if (!this.rootEl) return;
    const { saveRoot, options, activeDevice, customPack } = state;

    const slotsHtml = saveRoot.slots
      .map((slot, i) => this.renderSlotCard(slot, i, activeDevice, options.keybinds))
      .join('');

    const isCustom = customPack.mode === 'custom';
    const packToggleLabel = isCustom ? 'USE CUSTOM PACK' : 'USE BUILT-IN ART';
    const packStatusText = customPack.loading
      ? 'Loading Custom Pack...'
      : customPack.error
        ? `Pack Error: ${customPack.error}`
        : isCustom && customPack.available
          ? `Active: ${customPack.label ?? 'Custom Art Pack'}${customPack.textureCount ? ` (${customPack.textureCount} textures)` : ''}`
          : customPack.available
            ? `Active: Built-In Gouache Art · Custom Pack Ready`
            : `Active: Built-In Gouache Art`;

    this.rootEl.innerHTML = `
      <div class="km-modal-panel km-title-panel">
        <div class="km-title-header">
          <div class="km-title-crest">${renderHeroShipCrestSvg(74)}</div>
          <div class="km-title-brand">
            <span class="km-title-kicker">TWIN-STICK DIORAMA ADVENTURE</span>
            <h1 class="km-title-heading">Krunked Minishoot Adventures</h1>
          </div>
        </div>

        <div class="km-slots-list" role="list" aria-label="Save Slots">
          ${slotsHtml}
        </div>

        <div class="km-title-actions">
          <button type="button" class="km-btn km-btn-secondary ${this.focusRow === 3 && this.focusActionCol === 0 ? 'km-focused' : ''}"
            data-title-action="options" data-ui-interactive="true">
            Options
          </button>

          <button type="button" class="km-btn km-btn-teal ${this.focusRow === 3 && this.focusActionCol === 1 ? 'km-focused' : ''}"
            data-title-action="load-pack" data-ui-interactive="true">
            LOAD CUSTOM PACK
          </button>

          <button type="button" class="km-btn km-art-toggle-pill ${this.focusRow === 3 && this.focusActionCol === 2 ? 'km-focused' : ''}"
            data-title-action="toggle-pack" data-art-mode="${customPack.mode}" data-pack-available="${customPack.available}" data-ui-interactive="true">
            <span class="km-art-toggle-dot"></span>
            <span>${packToggleLabel}</span>
          </button>
        </div>

        <div class="km-pack-status-line" data-mode="${customPack.mode}">
          ${this.escapeHtml(packStatusText)}
        </div>

        <div class="km-modal-footer-hints">
          <span class="km-hint-item">${renderControlGlyphSvg('move', activeDevice, options.keybinds, 20)} Navigate</span>
          <span class="km-hint-item">${renderControlGlyphSvg('confirm', activeDevice, options.keybinds, 20)} Select</span>
          <span class="km-hint-item">${renderControlGlyphSvg('cancel', activeDevice, options.keybinds, 20)} Delete Slot</span>
        </div>
      </div>
    `;
  }

  private renderSlotCard(
    slot: SaveSlotData,
    index: number,
    activeDevice: InputDeviceKind,
    keybinds: Record<string, string>,
  ): string {
    const focused = this.focusRow === index;
    const isDeleting = this.pendingDeleteSlot === index;

    if (isDeleting) {
      return `
        <div class="km-slot-card km-slot-deleting ${focused ? 'km-focused' : ''}" role="listitem">
          <div class="km-slot-delete-prompt">
            <strong>Erase Save Slot ${index + 1}?</strong>
            <span>All progress in this slot will be permanently cleared.</span>
          </div>
          <div class="km-slot-buttons">
            <button type="button" class="km-btn km-btn-danger km-focused" data-title-action="confirm-delete" data-slot="${index}" data-ui-interactive="true">
              ${renderControlGlyphSvg('confirm', activeDevice, keybinds, 18)} Confirm Delete
            </button>
            <button type="button" class="km-btn km-btn-secondary" data-title-action="cancel-delete" data-slot="${index}" data-ui-interactive="true">
              ${renderControlGlyphSvg('cancel', activeDevice, keybinds, 18)} Keep Save
            </button>
          </div>
        </div>
      `;
    }

    if (slot.empty) {
      const chosenDiff = this.selectedDifficulties[index];
      const mod = DIFFICULTY_MODIFIERS[chosenDiff];
      const diffPills = DIFFICULTY_IDS.map((diff) => {
        const active = diff === chosenDiff;
        return `<button type="button" class="km-diff-chip ${active ? 'km-chip-active' : ''}"
          data-title-action="diff" data-slot="${index}" data-diff="${diff}" data-ui-interactive="true">${diff}</button>`;
      }).join('');

      return `
        <div class="km-slot-card km-slot-empty ${focused ? 'km-focused' : ''}" role="listitem">
          <div class="km-slot-info">
            <div class="km-slot-title-row">
              <span class="km-slot-badge">SLOT ${index + 1}</span>
              <span class="km-slot-empty-label">New Adventure</span>
            </div>
            <div class="km-diff-row">
              <span class="km-diff-caption">Difficulty:</span>
              <div class="km-diff-chips">${diffPills}</div>
            </div>
            <div class="km-slot-submeta">
              Enemy HP ${Math.round(mod.enemyHpMultiplier * 100)}% · Bullet Speed ${Math.round(mod.enemyBulletSpeedMultiplier * 100)}% · Damage Taken ${Math.round(mod.playerDamageMultiplier * 100)}%
            </div>
          </div>
          <div class="km-slot-buttons">
            <button type="button" class="km-btn km-btn-primary" data-title-action="new" data-slot="${index}" data-ui-interactive="true">
              Start New
            </button>
          </div>
        </div>
      `;
    }

    const hearts = Math.floor(slot.player.hpMaxQuarters / 4);
    const bossesCleared = Object.values(slot.world.defeatedBosses).filter(Boolean).length;
    const npcsFreed = Object.values(slot.world.freedNpcs).filter(Boolean).length;
    const sceneLabel = SCENE_NAMES[slot.world.currentScene] ?? slot.world.currentScene;

    return `
      <div class="km-slot-card ${focused ? 'km-focused' : ''}" role="listitem">
        <div class="km-slot-info">
          <div class="km-slot-title-row">
            <span class="km-slot-badge">SLOT ${index + 1}</span>
            <strong class="km-slot-scene">${this.escapeHtml(sceneLabel)}</strong>
            <span class="km-slot-diff-tag">${slot.difficulty}</span>
          </div>
          <div class="km-slot-stats-row">
            <span>LV ${slot.player.level}</span>
            <span class="km-inline-stat">${renderQuarterHeartSvg(4, 16)} ${hearts}</span>
            <span class="km-inline-stat">${renderCurrencyIconSvg('supercrystal', 15)} ${slot.player.superCrystals}</span>
            <span class="km-inline-stat">${renderCurrencyIconSvg('scarab', 15)} ${slot.player.scarabs}</span>
            <span>Bosses ${bossesCleared}</span>
            <span>NPCs ${npcsFreed}</span>
            <span>${formatPlaytime(slot.gameStats.playtimeSeconds)}</span>
          </div>
        </div>
        <div class="km-slot-buttons">
          <button type="button" class="km-btn km-btn-primary" data-title-action="continue" data-slot="${index}" data-ui-interactive="true">
            Continue
          </button>
          <button type="button" class="km-btn km-btn-danger-ghost" data-title-action="ask-delete" data-slot="${index}" data-ui-interactive="true" title="Delete Slot">
            Delete
          </button>
        </div>
      </div>
    `;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
}
