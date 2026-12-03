import {
  MODULE_IDS,
  POWER_IDS,
  SKILL_IDS,
  SPENDABLE_STAT_IDS,
  SPENDABLE_STAT_SPECS,
  TOTAL_SPENDABLE_SP,
  XP_CONSTANTS,
  getStatUpgradeCost,
  getStatValueAtLevel,
  type GameOptions,
  type InputDeviceKind,
  type MenuNavAction,
  type ModuleId,
  type PowerId,
  type SimState,
  type SkillId,
  type SpendableStatId,
} from '../contracts';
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
}

type InventoryTab = 'stats' | 'modules' | 'gear';
const TABS: readonly InventoryTab[] = ['stats', 'modules', 'gear'];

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
    desc: 'Reveals nearby collectibles & hidden pickups on your corner minimap.',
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
    desc: 'Highlights shrines, checkpoints, and regional landmarks.',
  },
  Teleport: {
    name: 'Beacon Warp',
    desc: 'Hold Teleport to fast-travel to discovered Town & Shrine beacons.',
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

/**
 * Interactive 136-SP Stat Grid, 17-Module Loadout & Skills/Keys Summary Screen.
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

  private computeSignature(rs: InventoryRenderState): string {
    const p = rs.state.player;
    const statsSig = SPENDABLE_STAT_IDS.map((id) => p.statsLevels[id]).join(',');
    const modSig = MODULE_IDS.map(
      (id) => `${p.modulesOwned[id] ? 1 : 0}${p.modulesEquipped[id] ? 1 : 0}`,
    ).join('');
    const skillSig = SKILL_IDS.map((id) => (p.skills[id] ? 1 : 0)).join('');
    return `${this.activeTab}:${this.focusedIndex}|${p.level}:${p.xpTotal}:${p.statsPoints}:${p.bulletNumberLevel}:${p.hpQuarters}/${p.hpMaxQuarters}:${p.energyMax}:${p.superCrystals}:${p.scarabs}|${statsSig}|${modSig}|${skillSig}|${rs.activeDevice}`;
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

    const bodyHtml =
      this.activeTab === 'stats'
        ? this.renderStatsTab(state)
        : this.activeTab === 'modules'
          ? this.renderModulesTab(state)
          : this.renderGearTab(state);

    this.rootEl.innerHTML = `
      <div class="km-modal-panel km-inventory-panel">
        <div class="km-modal-header">
          <div>
            <h2 class="km-modal-title">Starship Upgrades &amp; Inventory</h2>
            <div class="km-inv-summary-strip">
              <span class="km-pill-tag">LV ${p.level} (${xpMod}/${xpPerLevel} XP)</span>
              <span class="km-pill-tag km-pill-gold">${renderCurrencyIconSvg('sp', 15)} ${p.statsPoints} Unspent SP</span>
              <span class="km-pill-tag">Spent ${spentSp} / ${TOTAL_SPENDABLE_SP} SP</span>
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
          <button type="button" class="km-tab-btn ${this.activeTab === 'gear' ? 'km-tab-active' : ''}" data-inv-action="tab" data-tab="gear" data-ui-interactive="true">
            Skills &amp; Keys
          </button>
        </div>

        <div class="km-modal-scroll-body">
          ${bodyHtml}
        </div>

        <div class="km-modal-footer-hints">
          <span class="km-hint-item">${renderControlGlyphSvg('dash', activeDevice, options.keybinds, 18)}/${renderControlGlyphSvg('supershot', activeDevice, options.keybinds, 18)} Switch Tab</span>
          ${
            this.activeTab === 'stats'
              ? `<span class="km-hint-item">${renderControlGlyphSvg('confirm', activeDevice, options.keybinds, 18)} Upgrade (+) · Left: 100% Refund (-)</span>`
              : `<span class="km-hint-item">${renderControlGlyphSvg('confirm', activeDevice, options.keybinds, 18)} Toggle Equip</span>`
          }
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
            <span class="km-pill-tag">Lore Tablets: ${p.loreTablets}</span>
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
}
