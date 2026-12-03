import {
  ARENA_BOSS_STAGE_INDEXES,
  ARENA_STAGE_COUNT,
  MAP_REGION_IDS,
  type GameMode,
  type GameOptions,
  type InputDeviceKind,
  type MenuNavAction,
  type SimState,
} from '../contracts';
import {
  renderControlGlyphSvg,
  renderCurrencyIconSvg,
  renderHeroShipCrestSvg,
} from './Glyphs';

export interface PauseOverlayCallbacks {
  onResume(): void;
  onOpenInventory(): void;
  onOpenMap(): void;
  onOpenOptions(): void;
  onSaveGame(): void;
  onReturnToTitle(): void;
  onRespawn(): void;
  onContinueAfterVictory(): void;
  onOpenCredits(): void;
  onTeleportToCheckpoint?(checkpointId: string): void;
  onStartArenaStage?(stageIndex: number): void;
}

export interface PauseOverlayRenderState {
  readonly state: SimState;
  readonly options: GameOptions;
  readonly activeDevice: InputDeviceKind;
}

interface OverlayButtonSpec {
  readonly id: string;
  readonly label: string;
  readonly style: 'primary' | 'secondary' | 'teal' | 'danger';
  readonly run: () => void;
}

const REGION_DISPLAY_NAMES: Record<string, string> = {
  Green: 'Green Meadows & Town',
  Beach: 'Sunlit Coast',
  Abyss: 'Abyssal Rift',
  Forest: 'Whispering Woods',
  Desert: 'Amber Dunes',
  Swamp: 'Verdant Mire',
  SunkenCity: 'Sunken Citadel',
  Junkyard: 'Scrapyard Wastes',
};

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0
    ? `${h}h ${String(m).padStart(2, '0')}m`
    : `${m}m ${String(r).padStart(2, '0')}s`;
}

/**
 * Unified Storybook Modal Overlay for Pause, Victory, Game Over, Credits, World Map,
 * and CaveArena Stage Selection. Zero mouse required — 100% D-Pad / Stick / Keyboard / Touch!
 */
export class PauseOverlay {
  private rootEl: HTMLDivElement | null = null;
  private callbacks: PauseOverlayCallbacks;
  private focusedIndex = 0;
  private lastMode: GameMode | null = null;
  private lastSig = '';
  private lastState: PauseOverlayRenderState | null = null;

  constructor(callbacks: PauseOverlayCallbacks) {
    this.callbacks = callbacks;
  }

  mount(parent: HTMLElement): void {
    if (typeof document === 'undefined') return;
    this.dispose();
    const root = document.createElement('div');
    root.className = 'km-screen-backdrop km-pause-screen';
    root.style.display = 'none';
    root.addEventListener('click', (e) => this.handleClick(e));
    parent.appendChild(root);
    this.rootEl = root;
  }

  setVisible(visible: boolean): void {
    if (!this.rootEl) return;
    this.rootEl.style.display = visible ? 'flex' : 'none';
  }

  update(rs: PauseOverlayRenderState): void {
    this.lastState = rs;
    if (!this.rootEl) return;

    if (rs.state.mode !== this.lastMode) {
      this.lastMode = rs.state.mode;
      this.focusedIndex = 0;
      this.lastSig = '';
    }

    const sig = this.computeSignature(rs);
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    this.render(rs);
  }

  handleMenuNav(action: MenuNavAction): void {
    const rs = this.lastState;
    if (!rs) return;
    const mode = rs.state.mode;

    if (mode === 'Map') {
      const checkpoints = Object.keys(rs.state.discoveredCheckpoints).filter(
        (k) => rs.state.discoveredCheckpoints[k],
      );
      const count = checkpoints.length + 1; // + Close button
      if (action === 'cancel') {
        this.callbacks.onResume();
        return;
      }
      if (action === 'up' || action === 'left') {
        this.focusedIndex = (this.focusedIndex - 1 + count) % count;
        this.invalidateAndRender();
      } else if (action === 'down' || action === 'right') {
        this.focusedIndex = (this.focusedIndex + 1) % count;
        this.invalidateAndRender();
      } else if (action === 'confirm') {
        if (
          this.focusedIndex < checkpoints.length &&
          rs.state.player.modulesOwned.Teleport
        ) {
          this.callbacks.onTeleportToCheckpoint?.(checkpoints[this.focusedIndex]);
        } else {
          this.callbacks.onResume();
        }
      }
      return;
    }

    if (mode === 'ArenaSelect') {
      const count = ARENA_STAGE_COUNT + 1; // 10 stages + Close
      if (action === 'cancel') {
        this.callbacks.onResume();
        return;
      }
      if (action === 'left') {
        this.focusedIndex = (this.focusedIndex - 1 + count) % count;
        this.invalidateAndRender();
      } else if (action === 'right') {
        this.focusedIndex = (this.focusedIndex + 1) % count;
        this.invalidateAndRender();
      } else if (action === 'up') {
        this.focusedIndex = (this.focusedIndex - 2 + count) % count;
        this.invalidateAndRender();
      } else if (action === 'down') {
        this.focusedIndex = (this.focusedIndex + 2) % count;
        this.invalidateAndRender();
      } else if (action === 'confirm') {
        if (this.focusedIndex < ARENA_STAGE_COUNT) {
          this.callbacks.onStartArenaStage?.(this.focusedIndex);
        } else {
          this.callbacks.onResume();
        }
      }
      return;
    }

    const buttons = this.getButtonsForMode(mode);
    if (buttons.length === 0) return;

    if (action === 'cancel') {
      if (mode === 'Paused') {
        this.callbacks.onResume();
      } else if (mode === 'Credits') {
        this.callbacks.onReturnToTitle();
      }
      return;
    }

    if (action === 'up' || action === 'left') {
      this.focusedIndex = (this.focusedIndex - 1 + buttons.length) % buttons.length;
      this.invalidateAndRender();
    } else if (action === 'down' || action === 'right') {
      this.focusedIndex = (this.focusedIndex + 1) % buttons.length;
      this.invalidateAndRender();
    } else if (action === 'confirm') {
      buttons[this.focusedIndex]?.run();
    }
  }

  dispose(): void {
    if (this.rootEl && this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.rootEl = null;
    this.lastSig = '';
  }

  private getButtonsForMode(mode: GameMode): OverlayButtonSpec[] {
    if (mode === 'Paused') {
      return [
        { id: 'resume', label: 'Resume Adventure', style: 'primary', run: () => this.callbacks.onResume() },
        { id: 'inventory', label: 'Upgrades & Modules', style: 'teal', run: () => this.callbacks.onOpenInventory() },
        { id: 'map', label: 'World Map', style: 'secondary', run: () => this.callbacks.onOpenMap() },
        { id: 'options', label: 'Options', style: 'secondary', run: () => this.callbacks.onOpenOptions() },
        { id: 'save', label: 'Save Progress', style: 'secondary', run: () => this.callbacks.onSaveGame() },
        { id: 'title', label: 'Return to Title', style: 'danger', run: () => this.callbacks.onReturnToTitle() },
      ];
    }
    if (mode === 'Victory') {
      return [
        { id: 'continue-world', label: 'Continue Exploring', style: 'primary', run: () => this.callbacks.onContinueAfterVictory() },
        { id: 'credits', label: 'View Credits', style: 'teal', run: () => this.callbacks.onOpenCredits() },
        { id: 'title', label: 'Return to Title', style: 'secondary', run: () => this.callbacks.onReturnToTitle() },
      ];
    }
    if (mode === 'GameOver') {
      return [
        { id: 'respawn', label: 'Respawn at Checkpoint', style: 'primary', run: () => this.callbacks.onRespawn() },
        { id: 'title', label: 'Return to Title', style: 'secondary', run: () => this.callbacks.onReturnToTitle() },
      ];
    }
    if (mode === 'Credits') {
      return [
        { id: 'title', label: 'Return to Title', style: 'primary', run: () => this.callbacks.onReturnToTitle() },
      ];
    }
    return [];
  }

  private handleClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target || !this.lastState) return;

    const btn = target.closest('[data-pause-btn]') as HTMLElement | null;
    if (btn) {
      const id = btn.getAttribute('data-pause-btn');
      const buttons = this.getButtonsForMode(this.lastState.state.mode);
      const idx = buttons.findIndex((b) => b.id === id);
      if (idx >= 0) {
        this.focusedIndex = idx;
        buttons[idx].run();
      }
      return;
    }

    const cpBtn = target.closest('[data-teleport-cp]') as HTMLElement | null;
    if (cpBtn) {
      const cpId = cpBtn.getAttribute('data-teleport-cp');
      if (cpId) this.callbacks.onTeleportToCheckpoint?.(cpId);
      return;
    }

    const arenaBtn = target.closest('[data-arena-stage]') as HTMLElement | null;
    if (arenaBtn) {
      const stage = Number(arenaBtn.getAttribute('data-arena-stage'));
      if (Number.isFinite(stage)) this.callbacks.onStartArenaStage?.(stage);
      return;
    }

    const closeBtn = target.closest('[data-overlay-close]') as HTMLElement | null;
    if (closeBtn) {
      this.callbacks.onResume();
    }
  }

  private invalidateAndRender(): void {
    this.lastSig = '';
    if (this.lastState) {
      this.update(this.lastState);
    }
  }

  private computeSignature(rs: PauseOverlayRenderState): string {
    const s = rs.state;
    const regionsSig = MAP_REGION_IDS.map((r) => s.unlockedRegions[r]).join(',');
    const cpSig = Object.keys(s.discoveredCheckpoints).join(',');
    const arenaSig = `${s.arena.stageCleared.join('')}:${s.arena.stageHitless.join('')}`;
    return `${s.mode}:${this.focusedIndex}:${s.sceneId}:${s.activeCheckpointId}:${s.difficulty}:${s.player.level}:${Math.floor(s.gameStats.playtimeSeconds)}:${s.gameStats.playerDeaths}:${rs.activeDevice}:${regionsSig}:${cpSig}:${arenaSig}`;
  }

  private render(rs: PauseOverlayRenderState): void {
    if (!this.rootEl) return;
    const { state, options, activeDevice } = rs;

    if (state.mode === 'Map') {
      this.renderMapOverlay(rs);
      return;
    }
    if (state.mode === 'ArenaSelect') {
      this.renderArenaOverlay(rs);
      return;
    }

    const buttons = this.getButtonsForMode(state.mode);
    const buttonsHtml = buttons
      .map((b, idx) => {
        const cls =
          b.style === 'primary'
            ? 'km-btn-primary'
            : b.style === 'teal'
              ? 'km-btn-teal'
              : b.style === 'danger'
                ? 'km-btn-danger-ghost'
                : 'km-btn-secondary';
        return `
          <button type="button" class="km-btn km-btn-block ${cls} ${this.focusedIndex === idx ? 'km-focused' : ''}"
            data-pause-btn="${b.id}" data-ui-interactive="true">
            ${b.label}
          </button>
        `;
      })
      .join('');

    let headerHtml = '';
    let bodyHtml = '';

    if (state.mode === 'Paused') {
      headerHtml = `
        <h2 class="km-modal-title">Paused</h2>
        <p class="km-modal-subtitle">${state.sceneId} · ${state.difficulty} · LV ${state.player.level}</p>
      `;
    } else if (state.mode === 'Victory') {
      const trueEnd = Boolean(state.defeatedBosses.Snow_BossTrueLast);
      const freed = Object.values(state.freedNpcs).filter(Boolean).length;
      const bosses = Object.values(state.defeatedBosses).filter(Boolean).length;
      headerHtml = `
        <div class="km-center-crest">${renderHeroShipCrestSvg(66)}</div>
        <h2 class="km-modal-title">${trueEnd ? 'True Ending — Dawn Restored!' : 'Victory!'}</h2>
        <p class="km-modal-subtitle">You triumphed across the diorama frontier on ${state.difficulty} difficulty.</p>
      `;
      bodyHtml = `
        <div class="km-victory-stats">
          <div class="km-summary-tile"><span>Playtime</span><strong>${formatTime(state.gameStats.playtimeSeconds)}</strong></div>
          <div class="km-summary-tile"><span>Ship Level</span><strong>LV ${state.player.level}</strong></div>
          <div class="km-summary-tile"><span>Bosses Defeated</span><strong>${bosses}</strong></div>
          <div class="km-summary-tile"><span>NPCs Rescued</span><strong>${freed}</strong></div>
          <div class="km-summary-tile"><span>Scarabs Found</span><strong>${state.gameStats.scarabsCaught}</strong></div>
          <div class="km-summary-tile"><span>Ship Losses</span><strong>${state.gameStats.playerDeaths}</strong></div>
        </div>
      `;
    } else if (state.mode === 'GameOver') {
      headerHtml = `
        <h2 class="km-modal-title km-title-crimson">Ship Destroyed</h2>
        <p class="km-modal-subtitle">Your starship hull broke apart in ${state.sceneId}. Ready to launch again from your last beacon?</p>
      `;
    } else if (state.mode === 'Credits') {
      headerHtml = `
        <div class="km-center-crest">${renderHeroShipCrestSvg(62)}</div>
        <h2 class="km-modal-title">Krunked Minishoot Adventures</h2>
        <p class="km-modal-subtitle">Built with TypeScript, WebGL2 Gouache Shaders, and Web Audio Synthesis</p>
      `;
      bodyHtml = `
        <div class="km-credits-box">
          <p><strong>Simulation &amp; Physics:</strong> Deterministic 50 Hz Fixed-Step Core</p>
          <p><strong>Rendering:</strong> Multi-Pass Storybook Toy-Diorama WebGL2 Engine</p>
          <p><strong>Controls &amp; Accessibility:</strong> Calibrated Twin-Stick Gamepad, Keyboard/Mouse &amp; Touch Overlay</p>
          <p><strong>Audio:</strong> Real-Time Procedural Web Audio Synth &amp; Soundtrack</p>
          <p>Thank you for flying across the miniature cosmos!</p>
        </div>
      `;
    }

    this.rootEl.innerHTML = `
      <div class="km-modal-panel km-pause-panel">
        <div class="km-pause-header">
          ${headerHtml}
        </div>
        ${bodyHtml}
        <div class="km-pause-buttons">
          ${buttonsHtml}
        </div>
        <div class="km-modal-footer-hints">
          <span class="km-hint-item">${renderControlGlyphSvg('move', activeDevice, options.keybinds, 18)} Navigate</span>
          <span class="km-hint-item">${renderControlGlyphSvg('confirm', activeDevice, options.keybinds, 18)} Confirm</span>
          ${state.mode === 'Paused' ? `<span class="km-hint-item">${renderControlGlyphSvg('cancel', activeDevice, options.keybinds, 18)} Resume</span>` : ''}
        </div>
      </div>
    `;
  }

  private renderMapOverlay(rs: PauseOverlayRenderState): void {
    if (!this.rootEl) return;
    const { state, options, activeDevice } = rs;
    const canTeleport = Boolean(state.player.modulesOwned.Teleport);
    const checkpoints = Object.keys(state.discoveredCheckpoints).filter(
      (k) => state.discoveredCheckpoints[k],
    );

    const regionsHtml = MAP_REGION_IDS.map((region) => {
      const status = state.unlockedRegions[region] ?? 'Locked';
      const isCurrent = state.regionId === region;
      return `
        <div class="km-map-region-card" data-status="${status}" data-current="${isCurrent}">
          <strong>${REGION_DISPLAY_NAMES[region] ?? region}</strong>
          <span class="km-region-status">${isCurrent ? 'HERE · ' : ''}${status}</span>
        </div>
      `;
    }).join('');

    const beaconsHtml = checkpoints
      .map((cp, idx) => {
        const focused = this.focusedIndex === idx;
        const active = cp === state.activeCheckpointId;
        return `
          <button type="button" class="km-btn ${active ? 'km-btn-teal' : 'km-btn-secondary'} ${focused ? 'km-focused' : ''}"
            data-teleport-cp="${cp}" data-ui-interactive="true" ${canTeleport ? '' : 'disabled'}>
            ${cp}${active ? ' (Current)' : ''}
          </button>
        `;
      })
      .join('');

    this.rootEl.innerHTML = `
      <div class="km-modal-panel km-map-panel">
        <div class="km-modal-header">
          <div>
            <h2 class="km-modal-title">World Map &amp; Waypoints</h2>
            <span class="km-modal-subtitle">Current Scene: ${state.sceneId} (${state.regionId})</span>
          </div>
          <button type="button" class="km-btn km-btn-secondary ${this.focusedIndex === checkpoints.length ? 'km-focused' : ''}"
            data-overlay-close="true" data-ui-interactive="true">
            ${renderControlGlyphSvg('cancel', activeDevice, options.keybinds, 18)} Close
          </button>
        </div>

        <div class="km-modal-scroll-body">
          <div class="km-map-regions-grid">${regionsHtml}</div>
          <div class="km-map-beacons">
            <h3>Discovered Beacons ${canTeleport ? '(Select to Fast-Travel)' : '(Unlock Beacon Warp module to Fast-Travel)'}</h3>
            <div class="km-beacon-list">${beaconsHtml || '<span class="km-muted">No beacons discovered yet.</span>'}</div>
          </div>
        </div>
      </div>
    `;
  }

  private renderArenaOverlay(rs: PauseOverlayRenderState): void {
    if (!this.rootEl) return;
    const { state, options, activeDevice } = rs;
    const bossSet = new Set<number>(ARENA_BOSS_STAGE_INDEXES);

    let totalMedals = 0;
    const stagesHtml = Array.from({ length: ARENA_STAGE_COUNT }, (_, idx) => {
      const cleared = Boolean(state.arena.stageCleared[idx]);
      const hitless = Boolean(state.arena.stageHitless[idx]);
      if (cleared) totalMedals += 1;
      if (hitless) totalMedals += 1;
      const isBoss = bossSet.has(idx);
      const focused = this.focusedIndex === idx;

      return `
        <button type="button" class="km-arena-stage-card ${focused ? 'km-focused' : ''}"
          data-arena-stage="${idx}" data-boss="${isBoss}" data-ui-interactive="true">
          <div class="km-arena-stage-head">
            <strong>Stage ${idx + 1}</strong>
            ${isBoss ? '<span class="km-boss-tag">BOSS</span>' : ''}
          </div>
          <div class="km-arena-medals">
            <span class="km-medal-slot" data-earned="${cleared}" title="Clear Medal">${renderCurrencyIconSvg('medal', 18)}</span>
            <span class="km-medal-slot" data-earned="${hitless}" title="Hitless Perfect Medal">${renderCurrencyIconSvg('medal_perfect', 18)}</span>
          </div>
        </button>
      `;
    }).join('');

    this.rootEl.innerHTML = `
      <div class="km-modal-panel km-arena-panel">
        <div class="km-modal-header">
          <div>
            <h2 class="km-modal-title">Cave Arena Trials</h2>
            <span class="km-modal-subtitle">Medals Earned: ${totalMedals} / ${ARENA_STAGE_COUNT * 2}</span>
          </div>
          <button type="button" class="km-btn km-btn-secondary ${this.focusedIndex === ARENA_STAGE_COUNT ? 'km-focused' : ''}"
            data-overlay-close="true" data-ui-interactive="true">
            ${renderControlGlyphSvg('cancel', activeDevice, options.keybinds, 18)} Close
          </button>
        </div>
        <div class="km-modal-scroll-body">
          <div class="km-arena-grid">${stagesHtml}</div>
        </div>
      </div>
    `;
  }
}
