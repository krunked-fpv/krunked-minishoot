import {
  ARENA_STAGE_COUNT,
  ENERGY_CONSTANTS,
  POWER_IDS,
  XP_CONSTANTS,
  isLowHpForRage,
  type ControlGlyphId,
  type GameOptions,
  type InputDeviceKind,
  type PowerId,
  type SimEvent,
  type SimState,
  type WorldSceneDef,
} from '../contracts';
import {
  getAchievementDef,
  getBossDef,
  NPC_NAMES,
} from '../data';
import {
  renderControlGlyphSvg,
  renderCurrencyIconSvg,
  renderPowerIconSvg,
  renderQuarterHeartSvg,
} from './Glyphs';

export interface HudRenderMetrics {
  readonly fps: number;
  readonly backend?: 'webgl2' | 'canvas2d' | 'headless';
  readonly drawCalls?: number;
}

export interface HudUpdateContext {
  readonly state: SimState;
  readonly options: GameOptions;
  readonly activeDevice: InputDeviceKind;
  readonly scene?: WorldSceneDef | null;
  readonly metrics?: HudRenderMetrics | null;
  readonly interactPrompt?: string | null;
}

interface ToastEntry {
  readonly id: number;
  readonly text: string;
  readonly tone: 'info' | 'reward' | 'warning' | 'boss';
  readonly expiresAtMs: number;
}

const POWER_GLYPH_MAP: Record<PowerId, ControlGlyphId> = {
  Bomb: 'power_bomb',
  Slow: 'power_slow',
  Ally: 'power_ally',
};

const POWER_IDOL_MAP: Record<PowerId, 'IdolBomb' | 'IdolSlow' | 'IdolAlly'> = {
  Bomb: 'IdolBomb',
  Slow: 'IdolSlow',
  Ally: 'IdolAlly',
};

const RING_RADIUS = 23;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Storybook-inked Gameplay HUD Overlay:
 * - Quarter-filled hearts (3..10) with low-HP Rage aura
 * - Glowing cyan Energy bar with segment dividers & recovery threshold tick
 * - XP bar + Level + glowing unspent SP badge
 * - 3 Power medallions (Bomb/Slow/Ally) with radial charge rings & dynamic device glyphs
 * - SuperCrystals & Scarabs counters (+ dungeon/boss keys)
 * - Boss HP bar with phase notch ticks & name
 * - Race countdown timer & Arena stage/hitless shield indicator
 * - Crisp SVG corner Minimap with Compass/CollectableScan pins
 * - Context Interact prompt with dynamic glyph, floating Toast banner, optional FPS/Hz pill
 */
export class HudOverlay {
  private rootEl: HTMLDivElement | null = null;
  private heartsEl: HTMLDivElement | null = null;
  private energyFillEl: HTMLDivElement | null = null;
  private energyTicksEl: HTMLDivElement | null = null;
  private energyThresholdEl: HTMLDivElement | null = null;
  private energyBarWrapEl: HTMLDivElement | null = null;
  private xpFillEl: HTMLDivElement | null = null;
  private levelTextEl: HTMLSpanElement | null = null;
  private spBadgeEl: HTMLDivElement | null = null;
  private teleportWrapEl: HTMLDivElement | null = null;
  private teleportFillEl: HTMLDivElement | null = null;

  private bossWrapEl: HTMLDivElement | null = null;
  private bossNameEl: HTMLDivElement | null = null;
  private bossFillEl: HTMLDivElement | null = null;
  private bossNotchesEl: HTMLDivElement | null = null;

  private raceWrapEl: HTMLDivElement | null = null;
  private raceTimerEl: HTMLSpanElement | null = null;
  private raceCpEl: HTMLSpanElement | null = null;

  private arenaWrapEl: HTMLDivElement | null = null;
  private arenaStageEl: HTMLSpanElement | null = null;
  private arenaHitlessEl: HTMLSpanElement | null = null;

  private superCrystalValEl: HTMLSpanElement | null = null;
  private scarabValEl: HTMLSpanElement | null = null;
  private keysWrapEl: HTMLDivElement | null = null;
  private minimapTitleEl: HTMLDivElement | null = null;
  private minimapCanvasEl: HTMLCanvasElement | null = null;
  private fpsPillEl: HTMLDivElement | null = null;

  private powersWrapEl: HTMLDivElement | null = null;
  private interactWrapEl: HTMLDivElement | null = null;
  private toastWrapEl: HTMLDivElement | null = null;

  // Incremental diff caches so 60-120fps HUD updates cause near-zero DOM churn
  private lastHeartsSig = '';
  private lastEnergyMax = -1;
  private lastSpSig = '';
  private lastPowersSig = '';
  private lastInteractSig = '';
  private lastBossNotchCount = -1;
  private lastKeysSig = '';
  private lastMinimapFrame = 0;

  private toasts: ToastEntry[] = [];
  private nextToastId = 1;

  mount(parent: HTMLElement): void {
    if (typeof document === 'undefined') return;
    this.dispose();

    const root = document.createElement('div');
    root.className = 'km-hud-root';
    root.style.display = 'none';

    // Top-Left: Vitals cluster (Hearts, Energy, XP, Level, SP)
    const topLeft = document.createElement('div');
    topLeft.className = 'km-hud-top-left';

    const hearts = document.createElement('div');
    hearts.className = 'km-hud-hearts';
    topLeft.appendChild(hearts);

    const energyWrap = document.createElement('div');
    energyWrap.className = 'km-hud-energy-wrap';
    energyWrap.innerHTML = `
      <div class="km-hud-energy-fill"></div>
      <div class="km-hud-energy-ticks"></div>
      <div class="km-hud-energy-threshold" title="Recovery Threshold"></div>
    `;
    topLeft.appendChild(energyWrap);

    const xpRow = document.createElement('div');
    xpRow.className = 'km-hud-xp-row';
    xpRow.innerHTML = `
      <span class="km-hud-level-pill">LV 1</span>
      <div class="km-hud-xp-track"><div class="km-hud-xp-fill"></div></div>
      <div class="km-hud-sp-badge" style="display:none;"></div>
    `;
    topLeft.appendChild(xpRow);

    const teleportWrap = document.createElement('div');
    teleportWrap.className = 'km-hud-teleport-wrap';
    teleportWrap.style.display = 'none';
    teleportWrap.innerHTML = `
      <span class="km-hud-teleport-label">TELEPORTING...</span>
      <div class="km-hud-teleport-track"><div class="km-hud-teleport-fill"></div></div>
    `;
    topLeft.appendChild(teleportWrap);

    // Top-Center: Boss HP Bar, Race Timer, Arena Indicator
    const topCenter = document.createElement('div');
    topCenter.className = 'km-hud-top-center';

    const bossWrap = document.createElement('div');
    bossWrap.className = 'km-hud-boss-bar';
    bossWrap.style.display = 'none';
    bossWrap.innerHTML = `
      <div class="km-hud-boss-name"></div>
      <div class="km-hud-boss-track">
        <div class="km-hud-boss-fill"></div>
        <div class="km-hud-boss-notches"></div>
      </div>
    `;
    topCenter.appendChild(bossWrap);

    const raceWrap = document.createElement('div');
    raceWrap.className = 'km-hud-race-pill';
    raceWrap.style.display = 'none';
    raceWrap.innerHTML = `
      <span class="km-hud-race-time">00.00s</span>
      <span class="km-hud-race-cp">0 / 0</span>
    `;
    topCenter.appendChild(raceWrap);

    const arenaWrap = document.createElement('div');
    arenaWrap.className = 'km-hud-arena-pill';
    arenaWrap.style.display = 'none';
    arenaWrap.innerHTML = `
      <span class="km-hud-arena-stage">STAGE 1 / 10</span>
      <span class="km-hud-arena-hitless"></span>
    `;
    topCenter.appendChild(arenaWrap);

    // Top-Right: Currencies, Minimap, FPS Pill
    const topRight = document.createElement('div');
    topRight.className = 'km-hud-top-right';

    const currencies = document.createElement('div');
    currencies.className = 'km-hud-currencies';
    currencies.innerHTML = `
      <div class="km-hud-currency-pill">
        ${renderCurrencyIconSvg('supercrystal', 18)}
        <span class="km-hud-sc-val">0</span>
      </div>
      <div class="km-hud-currency-pill">
        ${renderCurrencyIconSvg('scarab', 18)}
        <span class="km-hud-scarab-val">0</span>
      </div>
      <div class="km-hud-keys-wrap"></div>
    `;
    topRight.appendChild(currencies);

    const minimapBox = document.createElement('div');
    minimapBox.className = 'km-hud-minimap';
    const minimapTitle = document.createElement('div');
    minimapTitle.className = 'km-hud-minimap-title';
    const minimapCanvas = document.createElement('canvas');
    minimapCanvas.className = 'km-hud-minimap-canvas';
    minimapCanvas.width = 196;
    minimapCanvas.height = 108;
    minimapBox.appendChild(minimapTitle);
    minimapBox.appendChild(minimapCanvas);
    topRight.appendChild(minimapBox);

    const fpsPill = document.createElement('div');
    fpsPill.className = 'km-hud-fps-pill';
    fpsPill.style.display = 'none';
    topRight.appendChild(fpsPill);

    // Bottom-Left: 3 Power Medallions
    const powersWrap = document.createElement('div');
    powersWrap.className = 'km-hud-powers';

    // Bottom-Center: Context Interact Prompt & Toast Stack
    const bottomCenter = document.createElement('div');
    bottomCenter.className = 'km-hud-bottom-center';

    const interactWrap = document.createElement('div');
    interactWrap.className = 'km-hud-interact-prompt';
    interactWrap.style.display = 'none';

    const toastWrap = document.createElement('div');
    toastWrap.className = 'km-hud-toasts';

    bottomCenter.appendChild(toastWrap);
    bottomCenter.appendChild(interactWrap);

    root.appendChild(topLeft);
    root.appendChild(topCenter);
    root.appendChild(topRight);
    root.appendChild(powersWrap);
    root.appendChild(bottomCenter);

    parent.appendChild(root);

    this.rootEl = root;
    this.heartsEl = hearts;
    this.energyBarWrapEl = energyWrap;
    this.energyFillEl = energyWrap.querySelector('.km-hud-energy-fill');
    this.energyTicksEl = energyWrap.querySelector('.km-hud-energy-ticks');
    this.energyThresholdEl = energyWrap.querySelector('.km-hud-energy-threshold');
    this.xpFillEl = xpRow.querySelector('.km-hud-xp-fill');
    this.levelTextEl = xpRow.querySelector('.km-hud-level-pill');
    this.spBadgeEl = xpRow.querySelector('.km-hud-sp-badge');
    this.teleportWrapEl = teleportWrap;
    this.teleportFillEl = teleportWrap.querySelector('.km-hud-teleport-fill');

    this.bossWrapEl = bossWrap;
    this.bossNameEl = bossWrap.querySelector('.km-hud-boss-name');
    this.bossFillEl = bossWrap.querySelector('.km-hud-boss-fill');
    this.bossNotchesEl = bossWrap.querySelector('.km-hud-boss-notches');

    this.raceWrapEl = raceWrap;
    this.raceTimerEl = raceWrap.querySelector('.km-hud-race-time');
    this.raceCpEl = raceWrap.querySelector('.km-hud-race-cp');

    this.arenaWrapEl = arenaWrap;
    this.arenaStageEl = arenaWrap.querySelector('.km-hud-arena-stage');
    this.arenaHitlessEl = arenaWrap.querySelector('.km-hud-arena-hitless');

    this.superCrystalValEl = currencies.querySelector('.km-hud-sc-val');
    this.scarabValEl = currencies.querySelector('.km-hud-scarab-val');
    this.keysWrapEl = currencies.querySelector('.km-hud-keys-wrap');
    this.minimapTitleEl = minimapTitle;
    this.minimapCanvasEl = minimapCanvas;
    this.fpsPillEl = fpsPill;

    this.powersWrapEl = powersWrap;
    this.interactWrapEl = interactWrap;
    this.toastWrapEl = toastWrap;
  }

  setVisible(visible: boolean): void {
    if (!this.rootEl) return;
    this.rootEl.style.display = visible ? 'block' : 'none';
  }

  /** Queue user-facing toast notifications derived from `SimEvent[]`. */
  pushSimEvents(events: readonly SimEvent[], nowMs = this.now()): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'toast':
          this.addToast(ev.text, ev.tone ?? 'info', nowMs);
          break;
        case 'level_up':
          this.addToast(
            `Level ${ev.newLevel}! +1 Skill Point (${ev.statsPoints} SP available)`,
            'reward',
            nowMs,
          );
          break;
        case 'npc_freed': {
          const npcName = NPC_NAMES[ev.npcId] ?? ev.npcId;
          this.addToast(`Rescued ${npcName}!`, 'reward', nowMs);
          break;
        }
        case 'achievement_unlocked': {
          const achTitle = getAchievementDef(ev.achievementId)?.title ?? ev.achievementId;
          this.addToast(`Achievement Unlocked: ${achTitle}`, 'reward', nowMs);
          break;
        }
        case 'boss_started':
          this.addToast(`${ev.displayName} approaches!`, 'boss', nowMs);
          break;
        case 'boss_defeated':
          this.addToast(`Boss Defeated!`, 'reward', nowMs);
          break;
        case 'race_finished':
          this.addToast(
            ev.won
              ? `Race Cleared! (${ev.timeRemaining.toFixed(2)}s left)`
              : `Race Time Expired — Try Again!`,
            ev.won ? 'reward' : 'warning',
            nowMs,
          );
          break;
        case 'arena_stage_cleared':
          this.addToast(
            ev.hitless
              ? `Arena Stage ${ev.stageIndex + 1} Cleared — HITLESS MEDAL!`
              : `Arena Stage ${ev.stageIndex + 1} Cleared!`,
            'reward',
            nowMs,
          );
          break;
        default:
          break;
      }
    }
  }

  addToast(
    text: string,
    tone: 'info' | 'reward' | 'warning' | 'boss' = 'info',
    nowMs = this.now(),
  ): void {
    this.toasts.push({
      id: this.nextToastId++,
      text,
      tone,
      expiresAtMs: nowMs + 3400,
    });
    if (this.toasts.length > 4) {
      this.toasts = this.toasts.slice(-4);
    }
    this.renderToasts(nowMs);
  }

  update(ctx: HudUpdateContext): void {
    if (!this.rootEl) return;
    const { state, options, activeDevice, scene, metrics } = ctx;
    const player = state.player;
    const nowMs = this.now();

    // 1. Quarter-filled Hearts (3..10)
    const lowHp = isLowHpForRage(player.hpQuarters, player.hpMaxQuarters);
    const rageActive = lowHp && Boolean(player.modulesEquipped.Rage);
    const heartsSig = `${player.hpQuarters}/${player.hpMaxQuarters}/${rageActive ? 1 : 0}`;
    if (heartsSig !== this.lastHeartsSig && this.heartsEl) {
      this.lastHeartsSig = heartsSig;
      const heartCount = Math.max(1, Math.ceil(player.hpMaxQuarters / 4));
      let html = '';
      for (let i = 0; i < heartCount; i++) {
        const quartersInHeart = Math.max(0, Math.min(4, player.hpQuarters - i * 4));
        html += renderQuarterHeartSvg(quartersInHeart, 24);
      }
      this.heartsEl.innerHTML = html;
      this.heartsEl.setAttribute('data-rage', rageActive ? 'true' : 'false');
    }

    // 2. Energy Bar with Segment Ticks & Recovery Threshold Tick
    const eMax = Math.max(ENERGY_CONSTANTS.minPool, player.energyMax);
    const eRatio = Math.max(0, Math.min(1, player.energy / eMax));
    if (this.energyFillEl) {
      this.energyFillEl.style.width = `${(eRatio * 100).toFixed(2)}%`;
    }
    if (this.energyBarWrapEl) {
      this.energyBarWrapEl.setAttribute(
        'data-lockout',
        player.ranOutSupershoting ? 'true' : 'false',
      );
      this.energyBarWrapEl.setAttribute(
        'data-infinite',
        options.infiniteEnergy ? 'true' : 'false',
      );
    }
    if (eMax !== this.lastEnergyMax && this.energyTicksEl && this.energyThresholdEl) {
      this.lastEnergyMax = eMax;
      const segments = Math.max(2, Math.round(eMax));
      let ticksHtml = '';
      for (let i = 1; i < segments; i++) {
        const pct = (i / segments) * 100;
        ticksHtml += `<span class="km-hud-energy-tick" style="left:${pct.toFixed(2)}%"></span>`;
      }
      this.energyTicksEl.innerHTML = ticksHtml;
      const threshPct = Math.min(100, (ENERGY_CONSTANTS.buffer / eMax) * 100);
      this.energyThresholdEl.style.left = `${threshPct.toFixed(2)}%`;
    }

    // 3. XP Bar, Level, and Unspent SP Badge
    const xpPerLevel = player.modulesEquipped.XpGain
      ? XP_CONSTANTS.xpGainModulePerLevel
      : XP_CONSTANTS.basePerLevel;
    const xpMod = ((player.xpTotal % xpPerLevel) + xpPerLevel) % xpPerLevel;
    if (this.xpFillEl) {
      this.xpFillEl.style.width = `${((xpMod / xpPerLevel) * 100).toFixed(1)}%`;
    }
    if (this.levelTextEl) {
      this.levelTextEl.textContent = `LV ${player.level}`;
    }
    const spSig = `${player.statsPoints}:${activeDevice}:${options.keybinds.upgrades ?? ''}`;
    if (spSig !== this.lastSpSig && this.spBadgeEl) {
      this.lastSpSig = spSig;
      if (player.statsPoints > 0) {
        this.spBadgeEl.style.display = 'inline-flex';
        this.spBadgeEl.innerHTML = `${renderCurrencyIconSvg('sp', 15)}<span>+${player.statsPoints} SP</span>${renderControlGlyphSvg('upgrades', activeDevice, options.keybinds, 18)}`;
      } else {
        this.spBadgeEl.style.display = 'none';
      }
    }

    // 4. Teleport Hold Bar
    if (this.teleportWrapEl && this.teleportFillEl) {
      if (player.teleportHoldTimer > 0.05) {
        this.teleportWrapEl.style.display = 'flex';
        const pct = Math.min(100, (player.teleportHoldTimer / 3.0) * 100);
        this.teleportFillEl.style.width = `${pct.toFixed(1)}%`;
      } else {
        this.teleportWrapEl.style.display = 'none';
      }
    }

    // 5. Power Medallions (Bomb, Slow, Ally)
    this.updatePowers(state, activeDevice, options.keybinds);

    // 6. Currencies & Keys
    if (this.superCrystalValEl) {
      this.superCrystalValEl.textContent = String(player.superCrystals);
    }
    if (this.scarabValEl) {
      this.scarabValEl.textContent = String(player.scarabs);
    }
    const dKeys = Object.values(player.dungeonKeys).reduce((a, b) => a + b, 0);
    const bKeys =
      Object.values(player.bossKeys).filter(Boolean).length + player.crystalBossKeys;
    const keysSig = `${dKeys}:${bKeys}`;
    if (keysSig !== this.lastKeysSig && this.keysWrapEl) {
      this.lastKeysSig = keysSig;
      let kHtml = '';
      if (dKeys > 0) {
        kHtml += `<div class="km-hud-currency-pill">${renderCurrencyIconSvg('key', 17)}<span>${dKeys}</span></div>`;
      }
      if (bKeys > 0) {
        kHtml += `<div class="km-hud-currency-pill">${renderCurrencyIconSvg('bosskey', 17)}<span>${bKeys}</span></div>`;
      }
      this.keysWrapEl.innerHTML = kHtml;
    }

    // 7. Boss HP Bar
    this.updateBossBar(state);

    // 8. Race Timer & Arena Indicator
    this.updateRaceAndArena(state);

    // 9. Context Interact Prompt
    const prompt = ctx.interactPrompt ?? this.detectNearbyInteractPrompt(state);
    const interactSig = `${prompt ?? ''}:${activeDevice}:${options.keybinds.interact ?? ''}`;
    if (interactSig !== this.lastInteractSig && this.interactWrapEl) {
      this.lastInteractSig = interactSig;
      if (prompt) {
        this.interactWrapEl.style.display = 'inline-flex';
        this.interactWrapEl.innerHTML = `${renderControlGlyphSvg('interact', activeDevice, options.keybinds, 22)}<span>${this.escapeHtml(prompt)}</span>`;
      } else {
        this.interactWrapEl.style.display = 'none';
      }
    }

    // 10. Corner Minimap (throttled lightly to ~20 Hz for silky zero-overhead performance)
    if (nowMs - this.lastMinimapFrame >= 50) {
      this.lastMinimapFrame = nowMs;
      this.drawMinimap(state, scene ?? null);
    }

    // 11. Optional FPS / Hz Overlay Pill
    if (this.fpsPillEl) {
      if (options.render.showFpsOverlay) {
        this.fpsPillEl.style.display = 'inline-flex';
        const fps = metrics ? Math.round(metrics.fps) : 60;
        const pace =
          options.render.interpolationMode === 'classic_50hz_snap'
            ? '50Hz Snap'
            : `Cap ${options.render.fpsCap}`;
        const backend = metrics?.backend ? ` · ${metrics.backend.toUpperCase()}` : '';
        this.fpsPillEl.textContent = `${fps} FPS · 50Hz Sim · ${pace}${backend}`;
      } else {
        this.fpsPillEl.style.display = 'none';
      }
    }

    // 12. Prune expired toasts
    if (this.toasts.length > 0 && this.toasts.some((t) => nowMs >= t.expiresAtMs)) {
      this.toasts = this.toasts.filter((t) => nowMs < t.expiresAtMs);
      this.renderToasts(nowMs);
    }
  }

  dispose(): void {
    if (this.rootEl && this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.rootEl = null;
    this.toasts = [];
  }

  private updatePowers(
    state: SimState,
    activeDevice: InputDeviceKind,
    keybinds: Record<string, string>,
  ): void {
    if (!this.powersWrapEl) return;
    const player = state.player;
    const parts: string[] = [];
    for (const id of POWER_IDS) {
      const unlocked = player.powersUnlocked[id];
      const chargePct = Math.round(Math.max(0, Math.min(1, player.powerCharge[id])) * 100);
      const idol = player.modulesEquipped[POWER_IDOL_MAP[id]] ? 1 : 0;
      const level =
        id === 'Bomb'
          ? player.statsLevels.PowerBombLevel
          : id === 'Slow'
            ? player.statsLevels.PowerSlowLevel
            : player.statsLevels.PowerAllyLevel;
      parts.push(`${unlocked ? 1 : 0}:${chargePct}:${idol}:${level}`);
    }
    const sig = `${parts.join('|')}|${activeDevice}|${keybinds.powerBomb ?? ''}:${keybinds.powerSlow ?? ''}:${keybinds.powerAlly ?? ''}`;
    if (sig === this.lastPowersSig) return;
    this.lastPowersSig = sig;

    let html = '';
    for (const id of POWER_IDS) {
      const unlocked = player.powersUnlocked[id];
      const charge = Math.max(0, Math.min(1, player.powerCharge[id]));
      const ready = unlocked && charge >= 0.999;
      const idol = Boolean(player.modulesEquipped[POWER_IDOL_MAP[id]]);
      const offset = (RING_CIRCUMFERENCE * (1 - charge)).toFixed(2);
      const level =
        id === 'Bomb'
          ? player.statsLevels.PowerBombLevel
          : id === 'Slow'
            ? player.statsLevels.PowerSlowLevel
            : player.statsLevels.PowerAllyLevel;
      const ringColor =
        id === 'Bomb' ? '#ef6854' : id === 'Slow' ? '#5cd8f1' : '#f5c65c';

      html += `
        <div class="km-power-medallion" data-unlocked="${unlocked}" data-ready="${ready}" data-idol="${idol}">
          <svg class="km-power-ring-svg" width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
            <circle cx="28" cy="28" r="${RING_RADIUS}" fill="rgba(26,12,9,0.82)" stroke="#270804" stroke-width="4.5"/>
            <circle cx="28" cy="28" r="${RING_RADIUS}" fill="none" stroke="rgba(245,235,214,0.16)" stroke-width="3.6"/>
            <circle cx="28" cy="28" r="${RING_RADIUS}" fill="none" stroke="${ringColor}" stroke-width="3.8"
              stroke-linecap="round"
              stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}"
              stroke-dashoffset="${unlocked ? offset : RING_CIRCUMFERENCE.toFixed(2)}"
              transform="rotate(-90 28 28)"/>
          </svg>
          <div class="km-power-icon">${renderPowerIconSvg(id, 22)}</div>
          ${idol ? '<span class="km-power-idol-pip" title="Idol Empowered">★</span>' : ''}
          ${unlocked ? `<span class="km-power-lv">L${Math.max(1, level)}</span>` : ''}
          <div class="km-power-glyph">${renderControlGlyphSvg(POWER_GLYPH_MAP[id], activeDevice, keybinds, 18)}</div>
        </div>
      `;
    }
    this.powersWrapEl.innerHTML = html;
  }

  private updateBossBar(state: SimState): void {
    if (!this.bossWrapEl || !this.bossNameEl || !this.bossFillEl || !this.bossNotchesEl) {
      return;
    }
    const boss = state.activeBoss;
    if (!boss || boss.defeated) {
      this.bossWrapEl.style.display = 'none';
      return;
    }

    this.bossWrapEl.style.display = 'flex';
    const formSuffix = boss.form === 2 ? ' — PHASE II' : '';
    this.bossNameEl.textContent = `${boss.displayName}${formSuffix}`;
    const ratio = boss.maxHp > 0 ? Math.max(0, Math.min(1, boss.hp / boss.maxHp)) : 0;
    this.bossFillEl.style.width = `${(ratio * 100).toFixed(2)}%`;
    this.bossWrapEl.setAttribute(
      'data-invuln',
      boss.invincibleBetweenPhases || boss.phaseRecoveryTimer > 0 ? 'true' : 'false',
    );

    // Exact Boss phase notches derived from BossRuntimeState.totalPhases or BossDef.phases.length
    const totalPhases = Math.max(
      1,
      boss.totalPhases ?? getBossDef(boss.bossId)?.phases.length ?? boss.phaseIndex + 1,
    );
    if (totalPhases !== this.lastBossNotchCount) {
      this.lastBossNotchCount = totalPhases;
      let nHtml = '';
      for (let i = 1; i < totalPhases; i++) {
        const pct = (i / totalPhases) * 100;
        nHtml += `<span class="km-hud-boss-notch" style="left:${pct.toFixed(1)}%"></span>`;
      }
      this.bossNotchesEl.innerHTML = nHtml;
    }
  }

  private updateRaceAndArena(state: SimState): void {
    if (this.raceWrapEl && this.raceTimerEl && this.raceCpEl) {
      if (state.race.active) {
        this.raceWrapEl.style.display = 'inline-flex';
        const rem = Math.max(0, state.race.timeRemaining);
        this.raceTimerEl.textContent = `${rem.toFixed(2)}s`;
        this.raceCpEl.textContent = `CP ${state.race.nextCheckpointIndex} / ${state.race.totalCheckpoints}`;
        this.raceWrapEl.setAttribute('data-urgent', rem <= 5.0 ? 'true' : 'false');
      } else {
        this.raceWrapEl.style.display = 'none';
      }
    }

    if (this.arenaWrapEl && this.arenaStageEl && this.arenaHitlessEl) {
      if (state.arena.active) {
        this.arenaWrapEl.style.display = 'inline-flex';
        this.arenaStageEl.textContent = `ARENA ${state.arena.stageIndex + 1}/${ARENA_STAGE_COUNT} · W${state.arena.waveIndex + 1}`;
        const hitless = !state.arena.tookDamageThisStage;
        this.arenaHitlessEl.innerHTML = `${renderCurrencyIconSvg(hitless ? 'shield' : 'shield_broken', 18)}<span>${hitless ? 'HITLESS' : 'HIT'}</span>`;
        this.arenaWrapEl.setAttribute('data-hitless', hitless ? 'true' : 'false');
      } else {
        this.arenaWrapEl.style.display = 'none';
      }
    }
  }

  private detectNearbyInteractPrompt(state: SimState): string | null {
    const px = state.player.pos.x;
    const py = state.player.pos.y;
    let nearestDist = 3.4;
    let prompt: string | null = null;

    for (const npc of state.npcs) {
      const dist = Math.hypot(npc.pos.x - px, npc.pos.y - py);
      if (dist < nearestDist) {
        nearestDist = dist;
        if (npc.crystalized) {
          prompt = `Break Crystal — ${npc.displayName}`;
        } else if (npc.role === 'merchant' || npc.role === 'blacksmith') {
          prompt = `Shop — ${npc.displayName}`;
        } else {
          prompt = `Talk — ${npc.displayName}`;
        }
      }
    }
    return prompt;
  }

  private drawMinimap(state: SimState, scene: WorldSceneDef | null): void {
    if (this.minimapTitleEl) {
      const rawName = (scene?.displayName ?? state.sceneId).replace(/\s*\([^)]*\)\s*/g, '').trim();
      const regionLabel =
        state.regionId !== 'None' && !rawName.toLowerCase().includes(state.regionId.toLowerCase())
          ? ` · ${state.regionId}`
          : '';
      this.minimapTitleEl.textContent = `${rawName}${regionLabel}`;
    }

    const canvas = this.minimapCanvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    // Warm storybook parchment-espresso backdrop
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#21110d';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(245, 235, 214, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = 24; gx < w; gx += 24) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 24; gy < h; gy += 24) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // World bounds mapping (fallback to local 60x44 window around player)
    const bounds = scene?.bounds ?? {
      x: state.player.pos.x - 32,
      y: state.player.pos.y - 22,
      w: 64,
      h: 44,
    };
    const pad = 8;
    const bw = Math.max(1, bounds.w);
    const bh = Math.max(1, bounds.h);
    const toMapX = (wx: number): number =>
      pad + ((wx - bounds.x) / bw) * (w - pad * 2);
    // Y-up world -> Y-down canvas
    const toMapY = (wy: number): number =>
      h - pad - ((wy - bounds.y) / bh) * (h - pad * 2);

    // Draw terrain obstacles if scene is supplied
    if (scene) {
      for (const obs of scene.obstacles) {
        const rx = toMapX(obs.bounds.x);
        const ry = toMapY(obs.bounds.y + obs.bounds.h);
        const rw = Math.max(1.5, (obs.bounds.w / bw) * (w - pad * 2));
        const rh = Math.max(1.5, (obs.bounds.h / bh) * (h - pad * 2));
        if (obs.tileKind === 'Water' || obs.tileKind === 'WaterDeep') {
          ctx.fillStyle = 'rgba(48, 178, 162, 0.36)';
        } else if (obs.tileKind === 'Bridge') {
          ctx.fillStyle = 'rgba(218, 176, 114, 0.55)';
        } else {
          ctx.fillStyle = 'rgba(245, 235, 214, 0.16)';
        }
        ctx.fillRect(rx, ry, rw, rh);
      }

      // Portals
      ctx.fillStyle = '#5cd8f1';
      for (const portal of scene.portals) {
        ctx.beginPath();
        ctx.arc(toMapX(portal.pos.x), toMapY(portal.pos.y), 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Checkpoints
      for (const cp of scene.checkpoints) {
        const active = cp.id === state.activeCheckpointId;
        ctx.fillStyle = active ? '#ffbe55' : '#30c7a3';
        ctx.fillRect(toMapX(cp.pos.x) - 2, toMapY(cp.pos.y) - 2, 4, 4);
      }
    }

    // CollectableScan reveals nearby pickups on minimap
    if (state.player.modulesEquipped.CollectableScan) {
      ctx.fillStyle = '#ffdf7d';
      for (const drop of state.pickups) {
        ctx.fillRect(toMapX(drop.pos.x) - 1.5, toMapY(drop.pos.y) - 1.5, 3, 3);
      }
    }

    // NPCs
    ctx.fillStyle = '#6fe8a6';
    for (const npc of state.npcs) {
      ctx.beginPath();
      ctx.arc(toMapX(npc.pos.x), toMapY(npc.pos.y), 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemies
    ctx.fillStyle = '#ef5858';
    for (const enemy of state.enemies) {
      if (enemy.hidden) continue;
      ctx.fillRect(toMapX(enemy.pos.x) - 1.5, toMapY(enemy.pos.y) - 1.5, 3, 3);
    }

    // Active Boss marker
    if (state.activeBoss && !state.activeBoss.defeated) {
      const bx = toMapX(state.activeBoss.pos.x);
      const by = toMapY(state.activeBoss.pos.y);
      ctx.fillStyle = '#ff4b72';
      ctx.beginPath();
      ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff5d8';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Player marker & aim cone
    const px = Math.max(4, Math.min(w - 4, toMapX(state.player.pos.x)));
    const py = Math.max(4, Math.min(h - 4, toMapY(state.player.pos.y)));
    const aimX = Math.cos(state.player.aimAngle);
    const aimY = -Math.sin(state.player.aimAngle);

    ctx.strokeStyle = 'rgba(255, 232, 165, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + aimX * 9, py + aimY * 9);
    ctx.stroke();

    ctx.fillStyle = '#fff8e8';
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#270804';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  private renderToasts(_nowMs: number): void {
    if (!this.toastWrapEl) return;
    let html = '';
    for (const toast of this.toasts) {
      html += `<div class="km-hud-toast" data-tone="${toast.tone}">${this.escapeHtml(toast.text)}</div>`;
    }
    this.toastWrapEl.innerHTML = html;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }
}
