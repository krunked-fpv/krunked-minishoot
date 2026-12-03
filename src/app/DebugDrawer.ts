/**
 * Krunked Minishoot Adventures — Dev-Only F9 Playtest Drawer
 *
 * Hidden by default; toggled cleanly via the F9 key so normal play stays
 * 100% uncluttered. Surfaces live telemetry (FPS, targetFps, simHz=50,
 * entity counts, hashSimState()), scene/boss warps, progression grants,
 * deterministic stepping, synthetic touch toggle, and art-pack hot-swap.
 */

import {
  SIM_HZ,
  type ArtPackMode,
  type GameOptions,
  type InputDeviceKind,
  type SceneId,
  type SimState,
  type Vec2,
} from '../contracts';

export interface DebugDrawerMetrics {
  readonly fps: number;
  readonly backend: 'webgl2' | 'canvas2d' | 'headless';
  readonly drawCalls: number;
  readonly localPackLoaded: boolean;
  readonly stateHash: string;
  readonly activeDevice: InputDeviceKind;
  readonly touchActive: boolean;
  readonly artPackMode: ArtPackMode;
  readonly customPackAvailable: boolean;
}

export interface DebugDrawerCallbacks {
  onWarp(sceneId: SceneId, pos?: Vec2, bossId?: string): void;
  onGrantGun(level: number): void;
  onGrantAllSkills(): void;
  onGrantAllPowers(): void;
  onGrantAllModules(): void;
  onGrantSp(amount: number): void;
  onGrantCurrencies(sc: number, scarabs: number): void;
  onFullHeal(): void;
  onToggleInvincibility(): void;
  onToggleInfiniteEnergy(): void;
  onStepFixed(ticks: number): void;
  onToggleSyntheticTouch(): void;
  onToggleArtPackMode(): void;
  onStartArenaStage(stageIndex: number): void;
  onStartRace(raceId: string): void;
  onResetSave(): void;
}

const STYLE_ID = 'km-debug-drawer-styles';

const DRAWER_CSS = `
#km-debug-drawer {
  position: fixed;
  top: 12px;
  right: 12px;
  width: 318px;
  max-height: calc(100vh - 24px);
  overflow-y: auto;
  z-index: 60;
  background: rgba(20, 8, 6, 0.94);
  color: #f8ecd9;
  border: 2px solid #e0b04a;
  border-radius: 12px;
  padding: 12px;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.4;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65);
  display: none;
  pointer-events: auto;
  user-select: text;
}
#km-debug-drawer[data-open="true"] {
  display: block;
}
#km-debug-drawer h3 {
  margin: 0 0 8px;
  font-size: 13px;
  color: #ffd97d;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid rgba(224, 176, 74, 0.3);
  padding-bottom: 5px;
}
#km-debug-drawer .km-dbg-sec {
  margin-top: 9px;
  padding-top: 7px;
  border-top: 1px solid rgba(248, 236, 217, 0.14);
}
#km-debug-drawer .km-dbg-label {
  color: #f4b96b;
  font-weight: 700;
  font-size: 10.5px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin-bottom: 5px;
}
#km-debug-drawer .km-dbg-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}
#km-debug-drawer .km-dbg-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
}
#km-debug-drawer button {
  appearance: none;
  background: rgba(54, 24, 18, 0.95);
  color: #f8ecd9;
  border: 1.5px solid rgba(224, 176, 74, 0.45);
  border-radius: 6px;
  padding: 5px 6px;
  font: inherit;
  font-size: 10.5px;
  cursor: pointer;
  text-align: center;
  transition: background 120ms ease, border-color 120ms ease;
}
#km-debug-drawer button:hover {
  background: rgba(94, 42, 28, 0.98);
  border-color: #ffd97d;
}
#km-debug-drawer button[data-active="true"] {
  background: #10a090;
  color: #140806;
  border-color: #86f6ff;
  font-weight: 700;
}
#km-debug-drawer button.km-dbg-danger {
  border-color: rgba(235, 88, 72, 0.7);
  color: #ffb4a8;
}
#km-debug-drawer .km-dbg-kv {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 8px;
}
#km-debug-drawer .km-dbg-val {
  color: #86f6ff;
  font-weight: 600;
}
`;

export class DebugDrawer {
  private readonly callbacks: DebugDrawerCallbacks;
  private rootEl: HTMLElement | null = null;
  private telemetryEl: HTMLDivElement | null = null;
  private btnInvinc: HTMLButtonElement | null = null;
  private btnInfEnergy: HTMLButtonElement | null = null;
  private btnTouch: HTMLButtonElement | null = null;
  private btnArtPack: HTMLButtonElement | null = null;
  private open = false;
  private lastRefreshMs = 0;

  private readonly onKeyDownBound = (ev: KeyboardEvent): void => {
    if (ev.code === 'F9') {
      ev.preventDefault();
      this.toggle();
    }
  };

  constructor(callbacks: DebugDrawerCallbacks) {
    this.callbacks = callbacks;
  }

  public isOpen(): boolean {
    return this.open;
  }

  public setOpen(open: boolean): void {
    this.open = open;
    if (this.rootEl) {
      this.rootEl.setAttribute('data-open', open ? 'true' : 'false');
    }
  }

  public toggle(): void {
    this.setOpen(!this.open);
  }

  public mount(container: HTMLElement): void {
    if (typeof document === 'undefined') return;
    this.dispose();
    this.injectStylesOnce();

    const root = document.createElement('aside');
    root.id = 'km-debug-drawer';
    root.setAttribute('data-open', 'false');
    root.setAttribute('aria-label', 'Krunked Playtest Drawer (F9)');

    const header = document.createElement('h3');
    header.innerHTML = '<span>PLAYTEST DRAWER (F9)</span>';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Close';
    closeBtn.style.padding = '2px 7px';
    closeBtn.addEventListener('click', () => this.setOpen(false));
    header.appendChild(closeBtn);
    root.appendChild(header);

    const telemetry = document.createElement('div');
    telemetry.className = 'km-dbg-kv';
    root.appendChild(telemetry);
    this.telemetryEl = telemetry;

    // Overworld Biomes (Wave 2 full 8-region showcase)
    const biomeSec = this.makeSection('Overworld Biomes');
    const biomeGrid = document.createElement('div');
    biomeGrid.className = 'km-dbg-grid-3';
    const biomeWarps: Array<{ label: string; pos: Vec2 }> = [
      { label: 'Town', pos: { x: 0, y: -10 } },
      { label: 'Forest', pos: { x: -158, y: 22 } },
      { label: 'Desert', pos: { x: 158, y: 20 } },
      { label: 'Beach', pos: { x: 122, y: -124 } },
      { label: 'Swamp', pos: { x: -172, y: -138 } },
      { label: 'SunkenCity', pos: { x: -164, y: 152 } },
      { label: 'Junkyard', pos: { x: -26, y: -124 } },
      { label: 'Abyss', pos: { x: 0, y: 174 } },
      { label: 'Cave', pos: { x: 0, y: -4 } },
    ];
    for (const bw of biomeWarps) {
      biomeGrid.appendChild(
        this.makeBtn(bw.label, () => {
          this.callbacks.onWarp(bw.label === 'Cave' ? 'Cave' : 'Overworld', bw.pos);
        }),
      );
    }
    biomeSec.appendChild(biomeGrid);
    root.appendChild(biomeSec);

    // Dungeons, Climax Bosses, Arena & Races
    const warpSec = this.makeSection('Dungeons, Bosses, Arena & Races');
    const warpGrid = document.createElement('div');
    warpGrid.className = 'km-dbg-grid-3';
    const warps: Array<{
      label: string;
      scene: SceneId;
      pos?: Vec2;
      bossId?: string;
      arenaStage?: number;
      raceId?: string;
    }> = [
      { label: 'Dungeon1', scene: 'Dungeon1', pos: { x: 0, y: 2 } },
      { label: 'Boss1', scene: 'Dungeon1', pos: { x: 0, y: 58 }, bossId: 'Dungeon1_Boss1' },
      { label: 'Temple1', scene: 'Temple1', pos: { x: 0, y: 2 } },
      { label: 'ScarabA', scene: 'Temple1', pos: { x: 0, y: 32 }, bossId: 'Temple1_Miniboss_ScarabA' },
      { label: 'Dungeon4', scene: 'Dungeon4', pos: { x: 0, y: 26 } },
      { label: 'Boss4', scene: 'Dungeon5', pos: { x: 0, y: 72 }, bossId: 'Dungeon5_Boss4' },
      { label: 'BossTrueLast', scene: 'Snow', pos: { x: 0, y: 60 }, bossId: 'Snow_BossTrueLast' },
      { label: 'Snaker', scene: 'Overworld', pos: { x: 46, y: 18 }, bossId: 'Overworld_Miniboss_Snaker' },
      { label: 'Busher', scene: 'Overworld', pos: { x: -46, y: 16 }, bossId: 'Overworld_Miniboss_Busher' },
      { label: 'Arena S1', scene: 'CaveArena', pos: { x: 0, y: -8 }, arenaStage: 0 },
      { label: 'Arena S10', scene: 'CaveArena', pos: { x: 0, y: -8 }, arenaStage: 9 },
      { label: 'Race0', scene: 'CaveArena', pos: { x: 15, y: 0 }, raceId: 'CaveArenaRace0' },
    ];
    for (const w of warps) {
      warpGrid.appendChild(
        this.makeBtn(w.label, () => {
          if (w.arenaStage !== undefined) {
            this.callbacks.onStartArenaStage(w.arenaStage);
          } else if (w.raceId) {
            this.callbacks.onStartRace(w.raceId);
          } else {
            this.callbacks.onWarp(w.scene, w.pos, w.bossId);
          }
        }),
      );
    }
    warpSec.appendChild(warpGrid);
    root.appendChild(warpSec);

    // Grants
    const grantSec = this.makeSection('Progression Grants');
    const grantGrid = document.createElement('div');
    grantGrid.className = 'km-dbg-grid';
    grantGrid.appendChild(this.makeBtn('Gun Lv1', () => this.callbacks.onGrantGun(1)));
    grantGrid.appendChild(this.makeBtn('Gun Lv5', () => this.callbacks.onGrantGun(5)));
    grantGrid.appendChild(this.makeBtn('All 4 Skills', () => this.callbacks.onGrantAllSkills()));
    grantGrid.appendChild(this.makeBtn('All 3 Powers', () => this.callbacks.onGrantAllPowers()));
    grantGrid.appendChild(this.makeBtn('All 17 Modules', () => this.callbacks.onGrantAllModules()));
    grantGrid.appendChild(this.makeBtn('+136 SP', () => this.callbacks.onGrantSp(136)));
    grantGrid.appendChild(
      this.makeBtn('+500 SC / +18 Sc', () => this.callbacks.onGrantCurrencies(500, 18)),
    );
    grantGrid.appendChild(this.makeBtn('Full Heal', () => this.callbacks.onFullHeal()));
    grantSec.appendChild(grantGrid);
    root.appendChild(grantSec);

    // Toggles & Step
    const ctrlSec = this.makeSection('Sim, Input & Art Controls');
    const ctrlGrid = document.createElement('div');
    ctrlGrid.className = 'km-dbg-grid';
    this.btnInvinc = this.makeBtn('Invincibility', () => this.callbacks.onToggleInvincibility());
    this.btnInfEnergy = this.makeBtn('Inf Energy', () => this.callbacks.onToggleInfiniteEnergy());
    this.btnTouch = this.makeBtn('Synthetic Touch', () => this.callbacks.onToggleSyntheticTouch());
    this.btnArtPack = this.makeBtn('Art: Built-In', () => this.callbacks.onToggleArtPackMode());
    ctrlGrid.appendChild(this.btnInvinc);
    ctrlGrid.appendChild(this.btnInfEnergy);
    ctrlGrid.appendChild(this.makeBtn('stepFixed(1)', () => this.callbacks.onStepFixed(1)));
    ctrlGrid.appendChild(this.makeBtn('stepFixed(50)', () => this.callbacks.onStepFixed(50)));
    ctrlGrid.appendChild(this.btnTouch);
    ctrlGrid.appendChild(this.btnArtPack);
    const resetBtn = this.makeBtn('Reset Save', () => this.callbacks.onResetSave());
    resetBtn.className = 'km-dbg-danger';
    resetBtn.style.gridColumn = 'span 2';
    ctrlGrid.appendChild(resetBtn);
    ctrlSec.appendChild(ctrlGrid);
    root.appendChild(ctrlSec);

    container.appendChild(root);
    this.rootEl = root;
    window.addEventListener('keydown', this.onKeyDownBound);
  }

  public update(
    state: Readonly<SimState>,
    options: Readonly<GameOptions>,
    metrics: DebugDrawerMetrics,
    nowMs: number,
  ): void {
    if (!this.open || !this.telemetryEl) return;
    if (nowMs - this.lastRefreshMs < 120) return;
    this.lastRefreshMs = nowMs;

    const rows: Array<[string, string]> = [
      ['FPS / Cap', `${metrics.fps} / ${String(options.render.fpsCap)}`],
      ['Sim Hz / Tick', `${SIM_HZ} Hz (#${state.tick})`],
      ['Backend / Calls', `${metrics.backend} (${metrics.drawCalls})`],
      ['Scene / Biome', `${state.sceneId} / ${state.biome}`],
      ['Pos', `${state.player.pos.x.toFixed(1)}, ${state.player.pos.y.toFixed(1)}`],
      [
        'HP / Energy / SP',
        `${state.player.hpQuarters}/${state.player.hpMaxQuarters} | ${state.player.energy.toFixed(1)} | ${state.player.statsPoints}`,
      ],
      [
        'Entities',
        `B:${state.bullets.length} E:${state.enemies.length} P:${state.pickups.length} Boss:${state.activeBoss ? state.activeBoss.hp : '-'}`,
      ],
      ['Input / Touch', `${metrics.activeDevice} / ${metrics.touchActive ? 'ON' : 'OFF'}`],
      ['State Hash', metrics.stateHash],
    ];

    this.telemetryEl.innerHTML = rows
      .map(([k, v]) => `<span>${k}</span><span class="km-dbg-val">${v}</span>`)
      .join('');

    this.btnInvinc?.setAttribute('data-active', options.invincibility ? 'true' : 'false');
    this.btnInfEnergy?.setAttribute('data-active', options.infiniteEnergy ? 'true' : 'false');
    this.btnTouch?.setAttribute('data-active', metrics.touchActive ? 'true' : 'false');
    if (this.btnArtPack) {
      this.btnArtPack.textContent =
        metrics.artPackMode === 'custom'
          ? 'Art: Custom Pack'
          : metrics.customPackAvailable
            ? 'Art: Built-In (Pack Ready)'
            : 'Art: Built-In';
      this.btnArtPack.setAttribute(
        'data-active',
        metrics.artPackMode === 'custom' ? 'true' : 'false',
      );
    }
  }

  public dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDownBound);
    }
    if (this.rootEl && this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.rootEl = null;
    this.telemetryEl = null;
    this.btnInvinc = null;
    this.btnInfEnergy = null;
    this.btnTouch = null;
    this.btnArtPack = null;
  }

  private makeSection(title: string): HTMLDivElement {
    const sec = document.createElement('div');
    sec.className = 'km-dbg-sec';
    const lbl = document.createElement('div');
    lbl.className = 'km-dbg-label';
    lbl.textContent = title;
    sec.appendChild(lbl);
    return sec;
  }

  private makeBtn(label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private injectStylesOnce(): void {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = DRAWER_CSS;
    document.head.appendChild(style);
  }
}
