import type {
  GameOptions,
  InputDeviceKind,
  MenuNavAction,
  ShopItemDef,
  SimState,
} from '../contracts';
import { renderControlGlyphSvg, renderCurrencyIconSvg } from './Glyphs';

export interface ShopOverlayCallbacks {
  onBuyShopItem(itemId: string): void;
  onClose(): void;
}

export interface ShopRenderState {
  readonly state: SimState;
  readonly options: GameOptions;
  readonly activeDevice: InputDeviceKind;
  readonly items: readonly ShopItemDef[];
  readonly merchantTitle?: string;
}

/**
 * Merchant Shop Overlay displaying SuperCrystal & Scarab inventories with
 * affordability checks, sold-out tags, and full Gamepad/Keyboard/Mouse/Touch support.
 */
export class ShopOverlay {
  private rootEl: HTMLDivElement | null = null;
  private callbacks: ShopOverlayCallbacks;
  private focusedIndex = 0;
  private lastSig = '';
  private lastState: ShopRenderState | null = null;

  constructor(callbacks: ShopOverlayCallbacks) {
    this.callbacks = callbacks;
  }

  mount(parent: HTMLElement): void {
    if (typeof document === 'undefined') return;
    this.dispose();
    const root = document.createElement('div');
    root.className = 'km-screen-backdrop km-shop-screen';
    root.style.display = 'none';
    root.addEventListener('click', (e) => this.handleClick(e));
    parent.appendChild(root);
    this.rootEl = root;
  }

  setVisible(visible: boolean): void {
    if (!this.rootEl) return;
    this.rootEl.style.display = visible ? 'flex' : 'none';
    if (visible) {
      this.focusedIndex = 0;
      this.lastSig = '';
    }
  }

  update(rs: ShopRenderState): void {
    this.lastState = rs;
    if (!this.rootEl) return;
    if (rs.items.length > 0 && this.focusedIndex >= rs.items.length) {
      this.focusedIndex = rs.items.length - 1;
    }
    const sig = this.computeSignature(rs);
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    this.render(rs);
  }

  handleMenuNav(action: MenuNavAction): void {
    const rs = this.lastState;
    if (!rs) return;

    if (action === 'cancel') {
      this.callbacks.onClose();
      return;
    }

    const count = rs.items.length;
    if (count === 0) return;

    if (action === 'up' || action === 'left') {
      this.focusedIndex = (this.focusedIndex - 1 + count) % count;
      this.lastSig = '';
      this.render(rs);
    } else if (action === 'down' || action === 'right') {
      this.focusedIndex = (this.focusedIndex + 1) % count;
      this.lastSig = '';
      this.render(rs);
    } else if (action === 'confirm') {
      const item = rs.items[this.focusedIndex];
      if (item && this.canPurchase(rs.state, item)) {
        this.callbacks.onBuyShopItem(item.id);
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
    if (!target || !this.lastState) return;

    const btn = target.closest('[data-shop-action]') as HTMLElement | null;
    if (!btn) return;
    const action = btn.getAttribute('data-shop-action');

    if (action === 'close') {
      this.callbacks.onClose();
      return;
    }
    if (action === 'buy') {
      const itemId = btn.getAttribute('data-item-id');
      if (!itemId) return;
      const idx = this.lastState.items.findIndex((i) => i.id === itemId);
      if (idx >= 0) this.focusedIndex = idx;
      const item = this.lastState.items[idx];
      if (item && this.canPurchase(this.lastState.state, item)) {
        this.callbacks.onBuyShopItem(item.id);
      }
    }
  }

  private canPurchase(state: SimState, item: ShopItemDef): boolean {
    if (state.purchasedShopItems[item.id]) return false;
    const balance =
      item.currency === 'Scarab'
        ? state.player.scarabs
        : state.player.superCrystals;
    return balance >= item.price;
  }

  private computeSignature(rs: ShopRenderState): string {
    const p = rs.state.player;
    const itemSig = rs.items
      .map((i) => `${i.id}:${rs.state.purchasedShopItems[i.id] ? 1 : 0}`)
      .join(',');
    return `${this.focusedIndex}|${p.superCrystals}:${p.scarabs}|${rs.merchantTitle ?? ''}|${rs.state.activeMerchantNpc ?? ''}|${rs.activeDevice}|${itemSig}`;
  }

  private render(rs: ShopRenderState): void {
    if (!this.rootEl) return;
    const { state, options, activeDevice, items } = rs;
    const title = rs.merchantTitle ?? state.activeMerchantNpc ?? 'Merchant';

    const itemsHtml =
      items.length === 0
        ? `<div class="km-empty-notice">No wares currently on display from this merchant.</div>`
        : items
            .map((item, idx) => {
              const owned = Boolean(state.purchasedShopItems[item.id]);
              const affordable = this.canPurchase(state, item);
              const focused = idx === this.focusedIndex;
              const iconKind =
                item.currency === 'Scarab' ? 'scarab' : 'supercrystal';

              return `
                <div class="km-shop-item ${focused ? 'km-focused' : ''}" data-owned="${owned}" data-affordable="${affordable}">
                  <div class="km-shop-item-info">
                    <strong>${this.escapeHtml(item.displayName)}</strong>
                    <p>${this.escapeHtml(item.description)}</p>
                  </div>
                  <div class="km-shop-item-price">
                    <span class="km-price-pill">
                      ${renderCurrencyIconSvg(iconKind, 16)} ${item.price}
                    </span>
                    <button type="button"
                      class="km-btn ${owned ? 'km-btn-secondary' : affordable ? 'km-btn-primary' : 'km-btn-secondary'}"
                      data-shop-action="buy"
                      data-item-id="${this.escapeHtml(item.id)}"
                      data-ui-interactive="true"
                      ${owned || !affordable ? 'disabled' : ''}>
                      ${owned ? 'SOLD OUT' : affordable ? 'Purchase' : 'Need More'}
                    </button>
                  </div>
                </div>
              `;
            })
            .join('');

    this.rootEl.innerHTML = `
      <div class="km-modal-panel km-shop-panel">
        <div class="km-modal-header">
          <div>
            <h2 class="km-modal-title">${this.escapeHtml(title)}</h2>
            <div class="km-inv-summary-strip">
              <span class="km-pill-tag">${renderCurrencyIconSvg('supercrystal', 16)} ${state.player.superCrystals} SuperCrystals</span>
              <span class="km-pill-tag">${renderCurrencyIconSvg('scarab', 16)} ${state.player.scarabs} Scarabs</span>
            </div>
          </div>
          <button type="button" class="km-btn km-btn-secondary" data-shop-action="close" data-ui-interactive="true">
            ${renderControlGlyphSvg('cancel', activeDevice, options.keybinds, 18)} Leave Shop
          </button>
        </div>

        <div class="km-modal-scroll-body">
          <div class="km-shop-list">${itemsHtml}</div>
        </div>

        <div class="km-modal-footer-hints">
          <span class="km-hint-item">${renderControlGlyphSvg('move', activeDevice, options.keybinds, 18)} Browse</span>
          <span class="km-hint-item">${renderControlGlyphSvg('confirm', activeDevice, options.keybinds, 18)} Buy Item</span>
          <span class="km-hint-item">${renderControlGlyphSvg('cancel', activeDevice, options.keybinds, 18)} Close</span>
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
