import type {
  GameOptions,
  InputDeviceKind,
  MenuNavAction,
  SimState,
} from '../contracts';
import { renderControlGlyphSvg } from './Glyphs';

export interface DialogOverlayCallbacks {
  onAdvanceDialog(): void;
  onCloseDialog(): void;
}

export interface DialogRenderState {
  readonly state: SimState;
  readonly options: GameOptions;
  readonly activeDevice: InputDeviceKind;
}

const CHARS_PER_SECOND = 65;

/**
 * Storybook bottom-parchment NPC Dialogue Box with gentle typewriter reveal,
 * instant-finish on first confirm, advance/close on second confirm, and dynamic device glyphs.
 */
export class DialogOverlay {
  private rootEl: HTMLDivElement | null = null;
  private speakerEl: HTMLDivElement | null = null;
  private bodyEl: HTMLParagraphElement | null = null;
  private dotsEl: HTMLDivElement | null = null;
  private promptEl: HTMLDivElement | null = null;

  private callbacks: DialogOverlayCallbacks;
  private lastLineKey = '';
  private lineStartMs = 0;
  private fullLineText = '';
  private revealedAll = false;
  private lastDeviceSig = '';

  constructor(callbacks: DialogOverlayCallbacks) {
    this.callbacks = callbacks;
  }

  mount(parent: HTMLElement): void {
    if (typeof document === 'undefined') return;
    this.dispose();

    const root = document.createElement('div');
    root.className = 'km-dialog-backdrop';
    root.style.display = 'none';

    const box = document.createElement('div');
    box.className = 'km-modal-panel km-dialog-box';
    box.setAttribute('data-ui-interactive', 'true');
    box.innerHTML = `
      <div class="km-dialog-header">
        <div class="km-dialog-speaker"></div>
        <div class="km-dialog-dots"></div>
      </div>
      <p class="km-dialog-text"></p>
      <div class="km-dialog-footer">
        <div class="km-dialog-prompt"></div>
      </div>
    `;

    box.addEventListener('click', () => this.triggerAdvance());
    root.appendChild(box);
    parent.appendChild(root);

    this.rootEl = root;
    this.speakerEl = box.querySelector('.km-dialog-speaker');
    this.bodyEl = box.querySelector('.km-dialog-text');
    this.dotsEl = box.querySelector('.km-dialog-dots');
    this.promptEl = box.querySelector('.km-dialog-prompt');
  }

  setVisible(visible: boolean): void {
    if (!this.rootEl) return;
    this.rootEl.style.display = visible ? 'flex' : 'none';
    if (!visible) {
      this.lastLineKey = '';
      this.revealedAll = false;
    }
  }

  update(rs: DialogRenderState): void {
    if (!this.rootEl) return;
    const dialog = rs.state.dialog;
    if (!dialog) {
      this.setVisible(false);
      return;
    }

    const nowMs = this.now();
    const safeIdx = Math.max(0, Math.min(dialog.lines.length - 1, dialog.lineIndex));
    const lineText = dialog.lines[safeIdx] ?? '';
    const lineKey = `${dialog.npcId}:${safeIdx}:${lineText}`;

    if (lineKey !== this.lastLineKey) {
      this.lastLineKey = lineKey;
      this.fullLineText = lineText;
      this.lineStartMs = nowMs;
      this.revealedAll = lineText.length === 0;

      if (this.speakerEl) {
        this.speakerEl.textContent = dialog.speakerName;
      }
      if (this.dotsEl) {
        let dots = '';
        for (let i = 0; i < dialog.lines.length; i++) {
          dots += `<span class="km-dialog-dot ${i === safeIdx ? 'km-dot-active' : ''}"></span>`;
        }
        this.dotsEl.innerHTML = dots;
      }
    }

    // Typewriter update
    if (!this.revealedAll) {
      const elapsedSec = Math.max(0, (nowMs - this.lineStartMs) / 1000);
      const visibleCount = Math.floor(elapsedSec * CHARS_PER_SECOND);
      if (visibleCount >= this.fullLineText.length) {
        this.revealedAll = true;
        if (this.bodyEl) this.bodyEl.textContent = this.fullLineText;
      } else if (this.bodyEl) {
        this.bodyEl.textContent = this.fullLineText.slice(0, visibleCount);
      }
    } else if (this.bodyEl && this.bodyEl.textContent !== this.fullLineText) {
      this.bodyEl.textContent = this.fullLineText;
    }

    const isLastLine = safeIdx >= dialog.lines.length - 1;
    const promptSig = `${rs.activeDevice}:${isLastLine}:${this.revealedAll}:${rs.options.keybinds.interact ?? ''}`;
    if (promptSig !== this.lastDeviceSig && this.promptEl) {
      this.lastDeviceSig = promptSig;
      const actionLabel = !this.revealedAll
        ? 'Reveal'
        : isLastLine
          ? 'Finish'
          : 'Continue';
      this.promptEl.innerHTML = `${renderControlGlyphSvg('confirm', rs.activeDevice, rs.options.keybinds, 20)} <span>${actionLabel}</span>`;
    }
  }

  handleMenuNav(action: MenuNavAction): void {
    if (action === 'confirm' || action === 'right') {
      this.triggerAdvance();
    } else if (action === 'cancel') {
      this.callbacks.onCloseDialog();
    }
  }

  dispose(): void {
    if (this.rootEl && this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.rootEl = null;
  }

  private triggerAdvance(): void {
    if (!this.revealedAll) {
      this.revealedAll = true;
      if (this.bodyEl) {
        this.bodyEl.textContent = this.fullLineText;
      }
      this.lastDeviceSig = '';
      return;
    }
    this.callbacks.onAdvanceDialog();
  }

  private now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }
}
