import {
  ARENA_BOSS_STAGE_INDEXES,
  ARENA_STAGE_COUNT,
  MODULE_IDS,
  POWER_IDS,
  SKILL_IDS,
  SPENDABLE_STAT_IDS,
  SPENDABLE_STAT_SPECS,
  TOTAL_SPENDABLE_SP,
  XP_CONSTANTS,
  getStatUpgradeCost,
  getStatValueAtLevel,
  type AchievementDef,
  type AchievementId,
  type GameOptions,
  type InputDeviceKind,
  type MenuNavAction,
  type ModuleId,
  type PowerId,
  type SaveRootData,
  type SimState,
  type SkillId,
  type SpendableStatId,
} from '../contracts';
import {
  ALL_ACHIEVEMENT_LIST,
  ALL_WORLD_SCENES,
  ARENA_STAGES,
  LORE_TABLET_ENTRIES,
  RACE_COURSES,
  REGION_NAMES,
  SHOP_ITEMS,
} from '../data';
import {
  renderControlGlyphSvg,
  renderCurrencyIconSvg,
  renderPowerIconSvg,
  renderQuarterHeartSvg,
  renderSkillIconSvg,
} from './Glyphs';

export interface InventoryScreenCallbacks {
  onUpgradeStat(stat: SpendableStatId): void;
  onDowngradeStat(stat: SpendableStatId): void;
  onToggleModule(moduleId: ModuleId): void;
  onClose(): void;
}

export interface InventoryRenderState {
  readonly state: SimState;
  readonly options: GameOptions;
  readonly activeDevice: InputDeviceKind;
  readonly saveRoot?: SaveRootData;
}

type InventoryTab = 'stats' | 'modules' | 'trophies' | 'gear';
const TABS: readonly InventoryTab[] = ['stats', 'modules', 'trophies', 'gear'];

const FALLBACK_LORE_TABLET_5 = {
  id: 'LorePickup5',
  title: 'Tablet V — The Primordial Dawn',
  body: 'Beyond the snow-crowned peak sleeps the oldest starlight; reunite the valley’s song to awaken the dawn.',
} as const;

const MODULE_META: Record<ModuleId, { name: string; desc: string }> = {
  IdolBomb: {
    name: 'Idol of Protection',
    desc: 'Empowers Bomb blasts with a 3.0s radial enemy stun.',
  },
  IdolSlow: {
    name: 'Idol of Time',
    desc: 'Deepens Slow power time dilation from 0.5x down to 0.25x.',
  },
  IdolAlly: {
    name: 'Idol of Companions',
    desc: 'Summons a second orbital Ally drone 0.4s after the first.',
  },
  BoostCost: {
    name: 'Turbo Condenser',
    desc: 'Cuts Boost energy consumption by 30% (0.8 -> 0.56 / sec).',
  },
  XpGain: {
    name: 'Scholar Prism',
    desc: 'Reduces XP needed per level from 100 down to 90.',
  },
  HpDrop: {
    name: 'Vitality Charm',
    desc: 'Increases the chance for defeated enemies to drop Heart Crystals.',
  },
  PrimordialCrystal: {
    name: 'Primordial Crystal',
    desc: 'At full HP, fires a colossal 19x single-barrel blast (no homing).',
  },
  HearthCrystal: {
    name: 'Hearth Crystal',
    desc: '15% chance to negate incoming damage completely (suppresses Retaliation).',
  },
  SpiritDash: {
    name: 'Spirit Dash',
    desc: 'Grants full projectile immunity while barrel-rolling through bullets.',
  },
  BlueBullet: {
    name: 'Frost Bolts',
    desc: 'Main & Supershot hits gain a chance to stun enemies for 1.2s.',
  },
  Overcharge: {
    name: 'Overcharge Core',
    desc: 'Accelerates all Power recharge rates from 0.023 to 0.030.',
  },
  CollectableScan: {
    name: 'Relic Scanner',
    desc: 'Reveals per-region completion % and hidden pickup pins on your map & minimap.',
  },
  Rage: {
    name: 'Fury Resonator',
    desc: 'At low HP, boosts shot damage by 1.4x and critical chance by 2.5x.',
  },
  Retaliation: {
    name: 'Retaliation Burst',
    desc: 'Taking non-lethal damage erupts a 14-way radial blast wave.',
  },
  FreePower: {
    name: 'Harmonic Conduit',
    desc: '15% chance for Power activations to refund their full charge immediately.',
  },
  Compass: {
    name: 'Wayfinder Compass',
    desc: 'Marks cleared bosses, dungeons, temples & races and highlights undefeated guardians.',
  },
  Teleport: {
    name: 'Beacon Warp',
    desc: 'Hold Teleport (3.0s) or click discovered Map beacons to fast-travel.',
  },
};

const SKILL_DESC: Record<SkillId, string> = {
  Boost: 'High-speed energy-powered jet propulsion (18..22 u/s).',
  Dash: 'Free directional barrel-roll dodge (0.35s duration, 0.45s cooldown).',
  Supershot: 'Amplified multi-barrel salvo (up to 11 streams at max rank).',
  Hover: 'Glide smoothly across shallow and deep water at 14 u/s.',
};

const POWER_DESC: Record<PowerId, string> = {
  Bomb: 'Expanding shockwave clearing standard enemy bullets (not Death Orbs).',
  Slow: 'Slows hostile projectiles and enemy patterns while keeping ship agile.',
  Ally: 'Deploys an autonomous wingman drone firing homing bolts.',
};

function formatStatValue(stat: SpendableStatId, level: number): string {
  const val = getStatValueAtLevel(stat, level);
  switch (stat) {
    case 'BulletDamage':
      return val.toFixed(1);
    case 'FireRate':
      return `${val.toFixed(1)}/s`;
    case 'FireRange':
      return `${val} u`;
    case 'Supershot':
      return `+${val * 2} streams`;
    case 'MoveSpeed':
    case 'BoostSpeed':
    case 'BulletSpeed':
      return `${val.toFixed(1)} u/s`;
    case 'CriticChance':
      return `${val.toFixed(0)}%`;
    case 'PowerBombLevel':
    case 'PowerSlowLevel':
    case 'PowerAllyLevel':
      return level <= 0 ? 'Locked' : `Lv ${val}`;
  }
}

function computeTotalSpentSp(statsLevels: Record<SpendableStatId, number>): number {
  let spent = 0;
  for (const id of SPENDABLE_STAT_IDS) {
    const spec = SPENDABLE_STAT_SPECS[id];
    const lvl = statsLevels[id] ?? 0;
    for (let i = spec.floorLevel; i < lvl; i++) {
      spent += spec.costs[i] ?? 0;
    }
  }
  return spent;
}

function getAllFiveLoreTablets(): readonly {
  readonly id: string;
  readonly title: string;
  readonly body: string;
}[] {
  if (LORE_TABLET_ENTRIES.length >= 5) {
    return LORE_TABLET_ENTRIES;
  }
  const hasFifth = LORE_TABLET_ENTRIES.some((t) => t.id === FALLBACK_LORE_TABLET_5.id);
  return hasFifth
    ? LORE_TABLET_ENTRIES
    : [...LORE_TABLET_ENTRIES, FALLBACK_LORE_TABLET_5];
}

function renderTrophyIconSvg(id: AchievementId, unlocked: boolean, size = 24): string {
  const stroke = '#270804';
  const gold = unlocked ? '#ffd25a' : '#b7a48a';
  const accent = unlocked ? '#30c7a3' : '#96826b';
  const crimson = unlocked ? '#ef4b5b' : '#9e8974';

  if (id.startsWith('BeatBoss')) {
    // Boss crown emblem
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 18 L5 8 L9.5 12 L12 5 L14.5 12 L19 8 L21 18 Z" fill="${crimson}" stroke="${stroke}" stroke-width="1.9" stroke-linejoin="round"/>
      <circle cx="12" cy="14.5" r="2" fill="${gold}" stroke="${stroke}" stroke-width="1.2"/>
    </svg>`;
  }
  if (id.includes('Race')) {
    // Speed wing / flag emblem
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 18 L9 6 L20 9 L14 13 L18 18 Z" fill="${accent}" stroke="${stroke}" stroke-width="1.9" stroke-linejoin="round"/>
      <circle cx="10.5" cy="10" r="1.8" fill="${gold}"/>
    </svg>`;
  }
  if (id.includes('Arena')) {
    return renderCurrencyIconSvg(unlocked ? 'medal_perfect' : 'medal', size);
  }
  if (id.includes('Scarab')) {
    return renderCurrencyIconSvg('scarab', size);
  }
  if (id === 'ReadAllLore') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="3" width="14" height="18" rx="2.5" fill="${gold}" stroke="${stroke}" stroke-width="1.9"/>
      <path d="M8.5 8 H15.5 M8.5 12 H15.5 M8.5 16 H13" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round"/>
    </svg>`;
  }
  // Classic storybook chalice / star trophy
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 4 H17 V10 C17 13.5 14.8 15.8 12 16.2 C9.2 15.8 7 13.5 7 10 Z" fill="${gold}" stroke="${stroke}" stroke-width="1.9" stroke-linejoin="round"/>
    <path d="M7 6 H4 C4 9.5 5.3 11 7 11.2 M17 6 H20 C20 9.5 18.7 11 17 11.2" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M12 16.2 V19.5 M8.5 20 H15.5" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}

function renderLoreTabletIconSvg(discovered: boolean, size = 24): string {
  const fill = discovered ? '#f6d887' : '#cbb99d';
  const rune = discovered ? '#108476' : '#7b634e';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 3.5 C6 2.7 6.8 2 12 2 C17.2 2 18 2.7 18 3.5 L19 20.5 C19 21.3 18.3 22 17.5 22 H6.5 C5.7 22 5 21.3 5 20.5 Z" fill="${fill}" stroke="#270804" stroke-width="1.9" stroke-linejoin="round"/>
    <path d="M9 7.5 H15 M8.5 11.5 H15.5 M9.5 15.5 H14.5" stroke="${rune}" stroke-width="1.9" stroke-linecap="round"/>
    <circle cx="12" cy="18.6" r="1.2" fill="${rune}"/>
  </svg>`;
}

/**
 * Interactive 136-SP Stat Grid, 17-Module Loadout, Trophies & Lore Gallery
 * (34 Achievements, 5 Lore Tablets, 5 Races, 10 Arena Stages / 20 Medals),
 * and Skills/Keys Summary Screen.
 * Supports Upgrade (+) and 100% SP refund Downgrade (-) respecting floor 0 / floor 1.
 * Fully navigable via Gamepad D-Pad/Left-Stick/Bumpers, Keyboard, Mouse, and Touch.
 */
export class InventoryScreen {
  private rootEl: HTMLDivElement | null = null;
  private callbacks: InventoryScreenCallbacks;
  private activeTab: InventoryTab = 'stats';
  private focusedIndex = 0;
  private lastSig = '';
  private lastState: InventoryRenderState | null = null;

  constructor(callbacks: InventoryScreenCallbacks) {
    this.callbacks = callbacks;
  }

  mount(parent: HTMLElement): void {
    if (typeof document === 'undefined') return;
    this.dispose();
    const root = document.createElement('div');
    root.className = 'km-screen-backdrop km-inventory-screen';
    root.style.display = 'none';
    root.addEventListener('click', (e) => this.handleClick(e));
    parent.appendChild(root);
    this.rootEl = root;
  }

  setVisible(visible: boolean): void {
    if (!this.rootEl) return;
    this.rootEl.style.display = visible ? 'flex' : 'none';
  }

  update(renderState: InventoryRenderState): void {
    this.lastState = renderState;
    if (!this.rootEl) return;
    const sig = this.computeSignature(renderState);
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    this.render(renderState);
  }

  handleMenuNav(action: MenuNavAction): void {
    const rs = this.lastState;
    if (!rs) return;

    if (action === 'cancel') {
      this.callbacks.onClose();
      return;
    }

    if (action === 'tabLeft' || action === 'tabRight') {
      const idx = TABS.indexOf(this.activeTab);
      const delta = action === 'tabRight' ? 1 : -1;
      this.activeTab = TABS[(idx + delta + TABS.length) % TABS.length];
      this.focusedIndex = 0;
      this.invalidateAndRender();
      return;
    }

    if (this.activeTab === 'stats') {
      const count = SPENDABLE_STAT_IDS.length;
      if (action === 'up') {
        this.focusedIndex = (this.focusedIndex - 1 + count) % count;
        this.invalidateAndRender();
      } else if (action === 'down') {
        this.focusedIndex = (this.focusedIndex + 1) % count;
        this.invalidateAndRender();
      } else if (action === 'right' || action === 'confirm') {
        const stat = SPENDABLE_STAT_IDS[this.focusedIndex];
        if (stat) this.callbacks.onUpgradeStat(stat);
      } else if (action === 'left') {
        const stat = SPENDABLE_STAT_IDS[this.focusedIndex];
        if (stat) this.callbacks.onDowngradeStat(stat);
      }
      return;
    }

    if (this.activeTab === 'modules') {
      const count = MODULE_IDS.length;
      const cols = 3;
      if (action === 'left') {
        this.focusedIndex = (this.focusedIndex - 1 + count) % count;
        this.invalidateAndRender();
      } else if (action === 'right') {
        this.focusedIndex = (this.focusedIndex + 1) % count;
        this.invalidateAndRender();
      } else if (action === 'up') {
        this.focusedIndex = (this.focusedIndex - cols + count) % count;
        this.invalidateAndRender();
      } else if (action === 'down') {
        this.focusedIndex = (this.focusedIndex + cols) % count;
        this.invalidateAndRender();
      } else if (action === 'confirm') {
        const mod = MODULE_IDS[this.focusedIndex];
        if (mod && rs.state.player.modulesOwned[mod]) {
          this.callbacks.onToggleModule(mod);
        }
      }
      return;
    }

    // Smooth keyboard / gamepad scrolling in Trophies & Lore and Skills & Keys tabs
    if (this.activeTab === 'trophies' || this.activeTab === 'gear') {
      const scroller = this.rootEl?.querySelector('.km-modal-scroll-body');
      if (scroller) {
        if (action === 'down') scroller.scrollTop += 110;
        else if (action === 'up') scroller.scrollTop = Math.max(0, scroller.scrollTop - 110);
      }
    }
  }

  dispose(): void {
    if (this.rootEl && this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.rootEl = null;
    this.lastSig = '';
  }

  private handleClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const btn = target.closest('[data-inv-action]') as HTMLElement | null;
    if (!btn) return;
    const action = btn.getAttribute('data-inv-action');

    switch (action) {
      case 'close':
        this.callbacks.onClose();
        break;
      case 'tab': {
        const tab = btn.getAttribute('data-tab') as InventoryTab | null;
        if (tab && TABS.includes(tab)) {
          this.activeTab = tab;
          this.focusedIndex = 0;
          this.invalidateAndRender();
        }
        break;
      }
      case 'upgrade': {
        const stat = btn.getAttribute('data-stat') as SpendableStatId | null;
        if (stat) {
          this.focusedIndex = SPENDABLE_STAT_IDS.indexOf(stat);
          this.callbacks.onUpgradeStat(stat);
        }
        break;
      }
      case 'downgrade': {
        const stat = btn.getAttribute('data-stat') as SpendableStatId | null;
        if (stat) {
          this.focusedIndex = SPENDABLE_STAT_IDS.indexOf(stat);
          this.callbacks.onDowngradeStat(stat);
        }
        break;
      }
      case 'toggle-module': {
        const mod = btn.getAttribute('data-module') as ModuleId | null;
        if (mod) {
          this.focusedIndex = MODULE_IDS.indexOf(mod);
          this.callbacks.onToggleModule(mod);
        }
        break;
      }
      default:
        break;
    }
  }

  private invalidateAndRender(): void {
    this.lastSig = '';
    if (this.lastState) {
      this.update(this.lastState);
    }
  }

  private isAchievementUnlocked(rs: InventoryRenderState, id: AchievementId): boolean {
    return Boolean(rs.state.achievements[id] || rs.saveRoot?.achievements[id]);
  }

  private isLoreTabletDiscovered(state: SimState, tabletId: string, index: number): boolean {
    if (state.collectedWorldPickups[tabletId] || state.purchasedShopItems[tabletId]) {
      return true;
    }
    // Check world pickups whose itemId matches tabletId
    for (const sc of ALL_WORLD_SCENES) {
      for (const pk of sc.pickups) {
        if (pk.kind === 'LoreTablet' && pk.itemId === tabletId && state.collectedWorldPickups[pk.id]) {
          return true;
        }
      }
    }
    // Check shop items whose rewardId matches tabletId
    for (const item of SHOP_ITEMS) {
      if (item.rewardKind === 'LoreTablet' && item.rewardId === tabletId && state.purchasedShopItems[item.id]) {
        return true;
      }
    }
    // Fallback to cumulative tablet count so direct counter grants still reveal tablets sequentially
    return index < state.player.loreTablets;
  }

  private computeSignature(rs: InventoryRenderState): string {
    const p = rs.state.player;
    const statsSig = SPENDABLE_STAT_IDS.map((id) => p.statsLevels[id]).join(',');
    const modSig = MODULE_IDS.map(
      (id) => `${p.modulesOwned[id] ? 1 : 0}${p.modulesEquipped[id] ? 1 : 0}`,
    ).join('');
    const skillSig = SKILL_IDS.map((id) => (p.skills[id] ? 1 : 0)).join('');
    const achSig = ALL_ACHIEVEMENT_LIST.map((a) =>
      this.isAchievementUnlocked(rs, a.id) ? 1 : 0,
    ).join('');
    const raceSig = RACE_COURSES.map((r) => (rs.state.race.completedRaces[r.id] ? 1 : 0)).join('');
    const arenaSig = `${rs.state.arena.stageCleared.map((v) => (v ? 1 : 0)).join('')}:${rs.state.arena.stageHitless.map((v) => (v ? 1 : 0)).join('')}`;
    return `${this.activeTab}:${this.focusedIndex}|${p.level}:${p.xpTotal}:${p.statsPoints}:${p.bulletNumberLevel}:${p.hpQuarters}/${p.hpMaxQuarters}:${p.energyMax}:${p.superCrystals}:${p.scarabs}:${p.loreTablets}|${statsSig}|${modSig}|${skillSig}|${achSig}|${raceSig}|${arenaSig}|${rs.activeDevice}`;
  }

  private render(rs: InventoryRenderState): void {
    if (!this.rootEl) return;
    const { state, options, activeDevice } = rs;
    const p = state.player;
    const spentSp = computeTotalSpentSp(p.statsLevels);
    const xpPerLevel = p.modulesEquipped.XpGain
      ? XP_CONSTANTS.xpGainModulePerLevel
      : XP_CONSTANTS.basePerLevel;
    const xpMod = ((p.xpTotal % xpPerLevel) + xpPerLevel) % xpPerLevel;
    const unlockedAchCount = ALL_ACHIEVEMENT_LIST.filter((a) =>
      this.isAchievementUnlocked(rs, a.id),
    ).length;

    const bodyHtml =
      this.activeTab === 'stats'
        ? this.renderStatsTab(state)
        : this.activeTab === 'modules'
          ? this.renderModulesTab(state)
          : this.activeTab === 'trophies'
            ? this.renderTrophiesAndLoreTab(rs)
            : this.renderGearTab(state);

    const footerActionHint =
      this.activeTab === 'stats'
        ? `<span class="km-hint-item">${renderControlGlyphSvg('confirm', activeDevice, options.keybinds, 18)} Upgrade (+) · Left: 100% Refund (−)</span>`
        : this.activeTab === 'modules'
          ? `<span class="km-hint-item">${renderControlGlyphSvg('confirm', activeDevice, options.keybinds, 18)} Toggle Equip</span>`
          : `<span class="km-hint-item">${renderControlGlyphSvg('move', activeDevice, options.keybinds, 18)} Scroll Codex</span>`;

    this.rootEl.innerHTML = `
      <div class="km-modal-panel km-inventory-panel">
        <div class="km-modal-header">
          <div>
            <h2 class="km-modal-title">Starship Upgrades &amp; Inventory</h2>
            <div class="km-inv-summary-strip">
              <span class="km-pill-tag">LV ${p.level} (${xpMod}/${xpPerLevel} XP)</span>
              <span class="km-pill-tag km-pill-gold">${renderCurrencyIconSvg('sp', 15)} ${p.statsPoints} Unspent SP</span>
              <span class="km-pill-tag">Spent ${spentSp} / ${TOTAL_SPENDABLE_SP} SP</span>
              <span class="km-pill-tag">Trophies ${unlockedAchCount}/${ALL_ACHIEVEMENT_LIST.length}</span>
            </div>
          </div>
          <button type="button" class="km-btn km-btn-secondary" data-inv-action="close" data-ui-interactive="true">
            ${renderControlGlyphSvg('cancel', activeDevice, options.keybinds, 18)} Close
          </button>
        </div>

        <div class="km-tab-bar" role="tablist">
          <button type="button" class="km-tab-btn ${this.activeTab === 'stats' ? 'km-tab-active' : ''}" data-inv-action="tab" data-tab="stats" data-ui-interactive="true">
            Stats (136 SP)
          </button>
          <button type="button" class="km-tab-btn ${this.activeTab === 'modules' ? 'km-tab-active' : ''}" data-inv-action="tab" data-tab="modules" data-ui-interactive="true">
            Modules (${MODULE_IDS.filter((m) => p.modulesOwned[m]).length}/${MODULE_IDS.length})
          </button>
          <button type="button" class="km-tab-btn ${this.activeTab === 'trophies' ? 'km-tab-active' : ''}" data-inv-action="tab" data-tab="trophies" data-ui-interactive="true">
            Trophies &amp; Lore (${unlockedAchCount}/${ALL_ACHIEVEMENT_LIST.length})
          </button>
          <button type="button" class="km-tab-btn ${this.activeTab === 'gear' ? 'km-tab-active' : ''}" data-inv-action="tab" data-tab="gear" data-ui-interactive="true">
            Skills &amp; Keys
          </button>
        </div>

        <div class="km-modal-scroll-body">
          ${bodyHtml}
        </div>

        <div class="km-modal-footer-hints">
          <span class="km-hint-item">${renderControlGlyphSvg('dash', activeDevice, options.keybinds, 18)}/${renderControlGlyphSvg('supershot', activeDevice, options.keybinds, 18)} Switch Tab</span>
          ${footerActionHint}
          <span class="km-hint-item">${renderControlGlyphSvg('cancel', activeDevice, options.keybinds, 18)} Close</span>
        </div>
      </div>
    `;
  }

  private renderStatsTab(state: SimState): string {
    const p = state.player;
    const rows = SPENDABLE_STAT_IDS.map((statId, idx) => {
      const spec = SPENDABLE_STAT_SPECS[statId];
      const currentLevel = p.statsLevels[statId] ?? 0;
      const isPowerLocked = spec.floorLevel === 1 && currentLevel < 1;
      const nextCost = getStatUpgradeCost(statId, currentLevel);
      const canUpgrade = nextCost !== null && p.statsPoints >= nextCost;
      const canDowngrade = currentLevel > spec.floorLevel;
      const refundAmount = canDowngrade
        ? (spec.costs[currentLevel - 1] ?? 0)
        : 0;
      const focused = this.focusedIndex === idx;

      let pipsHtml = '';
      for (let step = 1; step <= spec.maxLevel; step++) {
        const filled = currentLevel >= step;
        const isBaseFloor = spec.floorLevel === 1 && step === 1;
        pipsHtml += `<span class="km-stat-pip ${filled ? 'km-pip-filled' : ''} ${isBaseFloor ? 'km-pip-floor' : ''}"></span>`;
      }

      const costLabel = isPowerLocked
        ? 'TEMPLE LOCKED'
        : nextCost === null
          ? 'MAXED'
          : `${nextCost} SP`;

      return `
        <div class="km-stat-row ${focused ? 'km-focused' : ''}" data-locked="${isPowerLocked}">
          <div class="km-stat-name-col">
            <strong>${spec.label}</strong>
            <span class="km-stat-value">${formatStatValue(statId, currentLevel)}</span>
          </div>
          <div class="km-stat-pips" aria-label="Level ${currentLevel} of ${spec.maxLevel}">
            ${pipsHtml}
            <span class="km-stat-lv-text">${currentLevel}/${spec.maxLevel}</span>
          </div>
          <div class="km-stat-cost-col">
            <span class="km-cost-pill ${nextCost === null ? 'km-cost-max' : ''}">${costLabel}</span>
          </div>
          <div class="km-stat-controls">
            <button type="button" class="km-btn km-btn-step" data-inv-action="downgrade" data-stat="${statId}"
              data-ui-interactive="true" ${canDowngrade ? '' : 'disabled'}
              title="${canDowngrade ? `Downgrade & Refund +${refundAmount} SP` : `At Floor Lv ${spec.floorLevel}`}">
              −
            </button>
            <button type="button" class="km-btn km-btn-step km-btn-step-up" data-inv-action="upgrade" data-stat="${statId}"
              data-ui-interactive="true" ${canUpgrade ? '' : 'disabled'}
              title="${nextCost !== null ? `Upgrade (${nextCost} SP)` : 'Maxed'}">
              +
            </button>
          </div>
        </div>
      `;
    }).join('');

    return `<div class="km-stats-grid">${rows}</div>`;
  }

  private renderModulesTab(state: SimState): string {
    const p = state.player;
    const cards = MODULE_IDS.map((modId, idx) => {
      const owned = Boolean(p.modulesOwned[modId]);
      const equipped = Boolean(p.modulesEquipped[modId]);
      const meta = MODULE_META[modId];
      const focused = this.focusedIndex === idx;

      return `
        <button type="button"
          class="km-module-card ${focused ? 'km-focused' : ''}"
          data-inv-action="toggle-module"
          data-module="${modId}"
          data-owned="${owned}"
          data-equipped="${equipped}"
          data-ui-interactive="true"
          ${owned ? '' : 'disabled'}>
          <div class="km-module-head">
            <strong>${meta.name}</strong>
            <span class="km-module-badge">
              ${!owned ? 'LOCKED' : equipped ? 'EQUIPPED' : 'OWNED'}
            </span>
          </div>
          <p class="km-module-desc">${owned ? meta.desc : 'Discover this module in the world or merchant shops.'}</p>
        </button>
      `;
    }).join('');

    return `<div class="km-modules-grid">${cards}</div>`;
  }

  private renderTrophiesAndLoreTab(rs: InventoryRenderState): string {
    const { state } = rs;

    // 1. 5 Race Courses completion badges
    const racesWon = RACE_COURSES.filter((r) => Boolean(state.race.completedRaces[r.id])).length;
    const racesHtml = RACE_COURSES.map((course) => {
      const won = Boolean(state.race.completedRaces[course.id]);
      const regionName = REGION_NAMES[course.regionId] ?? course.regionId;
      return `
        <div class="km-race-badge-card" data-completed="${won}">
          <div class="km-race-badge-top">
            <strong>${this.escapeHtml(course.displayName)}</strong>
            <span class="km-race-time-pill">${course.durationSeconds.toFixed(2)}s</span>
          </div>
          <div class="km-race-badge-meta">
            <span>${this.escapeHtml(regionName)} · ${course.checkpointCount} CP</span>
            <span class="km-race-status">${won ? '✓ CLEARED' : 'OPEN'}</span>
          </div>
        </div>
      `;
    }).join('');

    // 2. CaveArena 10 stages + 20 Hitless Medals summary
    const bossStages = new Set<number>(ARENA_BOSS_STAGE_INDEXES);
    const stagesCleared = state.arena.stageCleared.filter(Boolean).length;
    const stagesHitless = state.arena.stageHitless.filter(Boolean).length;
    const totalMedals = stagesCleared + stagesHitless;

    const arenaRibbonHtml = Array.from({ length: ARENA_STAGE_COUNT }, (_, idx) => {
      const cleared = Boolean(state.arena.stageCleared[idx]);
      const hitless = Boolean(state.arena.stageHitless[idx]);
      const isBoss = bossStages.has(idx);
      const stageDef = ARENA_STAGES[idx];
      return `
        <div class="km-arena-mini-cell" data-cleared="${cleared}" data-hitless="${hitless}" data-boss="${isBoss}" title="${this.escapeHtml(stageDef?.displayName ?? `Stage ${idx + 1}`)}">
          <span class="km-arena-mini-num">${idx + 1}${isBoss ? '★' : ''}</span>
          <div class="km-arena-mini-medals">
            <span class="km-medal-slot" data-earned="${cleared}">${renderCurrencyIconSvg('medal', 15)}</span>
            <span class="km-medal-slot" data-earned="${hitless}">${renderCurrencyIconSvg('medal_perfect', 15)}</span>
          </div>
        </div>
      `;
    }).join('');

    // 3. All 5 Lore Tablets reader cards
    const loreEntries = getAllFiveLoreTablets();
    let discoveredLoreCount = 0;
    const loreCardsHtml = loreEntries
      .map((entry, idx) => {
        const discovered = this.isLoreTabletDiscovered(state, entry.id, idx);
        if (discovered) discoveredLoreCount += 1;
        return `
          <article class="km-lore-card" data-discovered="${discovered}">
            <div class="km-lore-icon">${renderLoreTabletIconSvg(discovered, 26)}</div>
            <div class="km-lore-body">
              <div class="km-lore-head">
                <strong>${this.escapeHtml(entry.title)}</strong>
                <span class="km-lore-state">${discovered ? 'DECIPHERED' : 'SEALED'}</span>
              </div>
              <p>${discovered ? this.escapeHtml(entry.body) : 'Undiscovered inscription — seek ancient tablets across the realm and sage merchants.'}</p>
            </div>
          </article>
        `;
      })
      .join('');

    // 4. All 34 Achievements grid
    let unlockedAchCount = 0;
    const achievementCardsHtml = ALL_ACHIEVEMENT_LIST.map((ach: AchievementDef) => {
      const unlocked = this.isAchievementUnlocked(rs, ach.id);
      if (unlocked) unlockedAchCount += 1;
      return `
        <div class="km-trophy-card" data-unlocked="${unlocked}" data-hidden="${Boolean(ach.hidden)}">
          <div class="km-trophy-icon">${renderTrophyIconSvg(ach.id, unlocked, 24)}</div>
          <div class="km-trophy-copy">
            <div class="km-trophy-head">
              <strong>${this.escapeHtml(ach.title)}</strong>
              <span class="km-trophy-badge">${unlocked ? 'UNLOCKED' : ach.hidden ? 'SECRET' : 'LOCKED'}</span>
            </div>
            <p>${this.escapeHtml(ach.description)}</p>
          </div>
        </div>
      `;
    }).join('');

    const achPct = Math.round((unlockedAchCount / Math.max(1, ALL_ACHIEVEMENT_LIST.length)) * 100);

    return `
      <div class="km-codex-sections">
        <section class="km-codex-section">
          <div class="km-codex-section-head">
            <h3>Race Courses (${racesWon} / ${RACE_COURSES.length})</h3>
            <span class="km-pill-tag">Quantized 2.7247s Music Loops</span>
          </div>
          <div class="km-races-grid">${racesHtml}</div>
        </section>

        <section class="km-codex-section">
          <div class="km-codex-section-head">
            <h3>Cave Arena Mastery</h3>
            <div class="km-codex-pills">
              <span class="km-pill-tag">Stages Cleared: ${stagesCleared} / ${ARENA_STAGE_COUNT}</span>
              <span class="km-pill-tag km-pill-gold">${renderCurrencyIconSvg('medal_perfect', 14)} Medals: ${totalMedals} / ${ARENA_STAGE_COUNT * 2} (${stagesHitless} Hitless)</span>
            </div>
          </div>
          <div class="km-arena-mini-ribbon">${arenaRibbonHtml}</div>
        </section>

        <section class="km-codex-section">
          <div class="km-codex-section-head">
            <h3>Ancient Lore Tablets (${discoveredLoreCount} / ${loreEntries.length})</h3>
            <span class="km-pill-tag">Frontier Chronicles</span>
          </div>
          <div class="km-lore-list">${loreCardsHtml}</div>
        </section>

        <section class="km-codex-section">
          <div class="km-codex-section-head">
            <h3>Achievements (${unlockedAchCount} / ${ALL_ACHIEVEMENT_LIST.length})</h3>
            <div class="km-codex-progress-wrap">
              <div class="km-codex-progress-track">
                <div class="km-codex-progress-fill" style="width:${achPct}%"></div>
              </div>
              <span class="km-codex-progress-pct">${achPct}%</span>
            </div>
          </div>
          <div class="km-trophies-grid">${achievementCardsHtml}</div>
        </section>
      </div>
    `;
  }

  private renderGearTab(state: SimState): string {
    const p = state.player;

    const skillsHtml = SKILL_IDS.map((skill) => {
      const unlocked = Boolean(p.skills[skill]);
      return `
        <div class="km-gear-card" data-unlocked="${unlocked}">
          <div class="km-gear-icon">${renderSkillIconSvg(skill, 26)}</div>
          <div>
            <strong>${skill}</strong> <span class="km-gear-state">${unlocked ? 'Unlocked' : 'Locked'}</span>
            <p>${SKILL_DESC[skill]}</p>
          </div>
        </div>
      `;
    }).join('');

    const powersHtml = POWER_IDS.map((power) => {
      const unlocked = Boolean(p.powersUnlocked[power]);
      const lv =
        power === 'Bomb'
          ? p.statsLevels.PowerBombLevel
          : power === 'Slow'
            ? p.statsLevels.PowerSlowLevel
            : p.statsLevels.PowerAllyLevel;
      return `
        <div class="km-gear-card" data-unlocked="${unlocked}">
          <div class="km-gear-icon">${renderPowerIconSvg(power, 26)}</div>
          <div>
            <strong>${power} Power</strong> <span class="km-gear-state">${unlocked ? `Lv ${Math.max(1, lv)}` : 'Locked'}</span>
            <p>${POWER_DESC[power]}</p>
          </div>
        </div>
      `;
    }).join('');

    const dKeys = Object.values(p.dungeonKeys).reduce((a, b) => a + b, 0);
    const bKeys = Object.values(p.bossKeys).filter(Boolean).length;
    const freedNpcs = Object.values(state.freedNpcs).filter(Boolean).length;
    const defeatedBosses = Object.values(state.defeatedBosses).filter(Boolean).length;

    return `
      <div class="km-gear-sections">
        <div class="km-gear-section">
          <h3>Core Vitals &amp; Keys</h3>
          <div class="km-vitals-chips">
            <span class="km-pill-tag">${renderQuarterHeartSvg(4, 16)} Max Hearts: ${(p.hpMaxQuarters / 4).toFixed(2).replace(/\.00$/, '')} / 10</span>
            <span class="km-pill-tag">Energy Pool: ${p.energyMax.toFixed(0)} / 10</span>
            <span class="km-pill-tag">Main Gun Barrels: Lv ${p.bulletNumberLevel} / 5</span>
            <span class="km-pill-tag">${renderCurrencyIconSvg('supercrystal', 16)} SuperCrystals: ${p.superCrystals}</span>
            <span class="km-pill-tag">${renderCurrencyIconSvg('scarab', 16)} Scarabs: ${p.scarabs}</span>
            <span class="km-pill-tag">${renderCurrencyIconSvg('key', 16)} Dungeon Keys: ${dKeys}</span>
            <span class="km-pill-tag">${renderCurrencyIconSvg('bosskey', 16)} Boss Keys: ${bKeys} · Crystal Keys: ${p.crystalBossKeys}</span>
            <span class="km-pill-tag">Lore Tablets: ${p.loreTablets} / 5</span>
            <span class="km-pill-tag">Rescued NPCs: ${freedNpcs} · Bosses Defeated: ${defeatedBosses}</span>
          </div>
        </div>

        <div class="km-gear-section">
          <h3>Movement &amp; Weapon Skills (4)</h3>
          <div class="km-gear-grid">${skillsHtml}</div>
        </div>

        <div class="km-gear-section">
          <h3>Temple Powers (3)</h3>
          <div class="km-gear-grid">${powersHtml}</div>
        </div>
      </div>
    `;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
