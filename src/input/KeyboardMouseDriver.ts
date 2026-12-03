import {
  DEFAULT_KEYBINDS,
  MOVEMENT_CONSTANTS,
  type MenuNavAction,
  type Vec2,
} from '../contracts';

export type ClientToWorldFn = (clientX: number, clientY: number) => Vec2;

export interface KeyboardMousePollResult {
  readonly moveX: number;
  readonly moveY: number;
  readonly aimX: number;
  readonly aimY: number;
  readonly aimUsingPointer: boolean;
  readonly pointerWorldX: number;
  readonly pointerWorldY: number;
  readonly fireHeld: boolean;
  readonly supershotHeld: boolean;
  readonly dashPressed: boolean;
  readonly boostHeld: boolean;
  readonly slowMoveHeld: boolean;
  readonly powerBombPressed: boolean;
  readonly powerSlowPressed: boolean;
  readonly powerAllyPressed: boolean;
  readonly teleportHold: boolean;
  readonly interactPressed: boolean;
  readonly pausePressed: boolean;
  readonly mapPressed: boolean;
  readonly upgradesPressed: boolean;
  readonly menuNav: MenuNavAction | null;
  readonly hadActivity: boolean;
  readonly lastActivityMs: number;
}

export interface KeyboardMouseDriverOptions {
  /** Called immediately when real keyboard or mouse input occurs */
  onRealInput?: () => void;
  /** Optional custom screen-to-world coordinate projection callback */
  clientToWorld?: ClientToWorldFn;
  /** Initial repeat delay for held menu navigation keys (default 320ms) */
  menuRepeatDelayMs?: number;
  /** Steady repeat interval for held menu navigation keys (default 110ms) */
  menuRepeatIntervalMs?: number;
}

const MENU_REPEAT_DELAY_MS = 320;
const MENU_REPEAT_INTERVAL_MS = 110;

/**
 * Default ergonomic PC keyboard + mouse bindings combining contract `DEFAULT_KEYBINDS`
 * with intuitive WASD+Arrows, Shift Boost, Space Dash, Q/1 Bomb, E/2 Slow, R/3 Ally,
 * F Interact, T Teleport, M Map, Tab/I Inventory, Esc Pause.
 */
export const KEYBOARD_ACTION_DEFAULTS: Record<string, string> = {
  ...DEFAULT_KEYBINDS,
  boost: 'ShiftLeft',
  slowMove: 'ControlLeft',
  interact: 'KeyF',
};

const GAME_PREVENT_DEFAULT_CODES = new Set<string>([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Tab',
]);

/**
 * Keyboard & Mouse input driver with full runtime rebind support (`options.keybinds`),
 * injected renderer `clientToWorld` projection, key-repeat menu navigation, and
 * clean SSR/Node headless safety.
 */
export class KeyboardMouseDriver {
  private readonly heldCodes = new Set<string>();
  private readonly pressedEdges = new Set<string>();
  private readonly heldMouseButtons = new Set<number>();
  private readonly pressedMouseButtons = new Set<number>();

  private pointerClientX = 0;
  private pointerClientY = 0;
  private hasPointerPosition = false;
  private pointerMovedSincePoll = false;
  private lastActivityMs = 0;
  private hadActivitySincePoll = false;

  private dashBoostHoldStartMs: number | null = null;
  private clientToWorld: ClientToWorldFn;
  private readonly onRealInput?: () => void;

  // Menu navigation repeat state
  private heldMenuDir: 'up' | 'down' | 'left' | 'right' | null = null;
  private menuRepeatNextMs = 0;
  private readonly menuRepeatDelayMs: number;
  private readonly menuRepeatIntervalMs: number;
  private queuedMenuAction: MenuNavAction | null = null;

  // Key capture suppression (e.g. when OptionsScreen is rebinding a key)
  private suspendedForRebind = false;

  // Attached DOM target & bound handlers
  private targetWindow: Window | null = null;
  private targetCanvas: HTMLElement | null = null;
  private readonly handleKeyDownBound: (e: KeyboardEvent) => void;
  private readonly handleKeyUpBound: (e: KeyboardEvent) => void;
  private readonly handlePointerMoveBound: (e: PointerEvent) => void;
  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handlePointerUpBound: (e: PointerEvent) => void;
  private readonly handleMouseMoveBound: (e: MouseEvent) => void;
  private readonly handleMouseDownBound: (e: MouseEvent) => void;
  private readonly handleMouseUpBound: (e: MouseEvent) => void;
  private readonly handleContextMenuBound: (e: MouseEvent) => void;
  private readonly handleBlurBound: () => void;

  // Guard against browser compatibility mouse events fired right after touch
  private ignoreLegacyMouseUntilMs = 0;
  private lastTouchClientX = Number.NaN;
  private lastTouchClientY = Number.NaN;

  constructor(options: KeyboardMouseDriverOptions = {}) {
    this.onRealInput = options.onRealInput;
    this.clientToWorld =
      options.clientToWorld ??
      ((clientX, clientY) => ({ x: clientX, y: -clientY }));
    this.menuRepeatDelayMs = options.menuRepeatDelayMs ?? MENU_REPEAT_DELAY_MS;
    this.menuRepeatIntervalMs =
      options.menuRepeatIntervalMs ?? MENU_REPEAT_INTERVAL_MS;

    this.handleKeyDownBound = this.onKeyDown.bind(this);
    this.handleKeyUpBound = this.onKeyUp.bind(this);
    this.handlePointerMoveBound = this.onPointerMove.bind(this);
    this.handlePointerDownBound = this.onPointerDown.bind(this);
    this.handlePointerUpBound = this.onPointerUp.bind(this);
    this.handleMouseMoveBound = this.onMouseMove.bind(this);
    this.handleMouseDownBound = this.onMouseDown.bind(this);
    this.handleMouseUpBound = this.onMouseUp.bind(this);
    this.handleContextMenuBound = this.onContextMenu.bind(this);
    this.handleBlurBound = this.clearHeldState.bind(this);
  }

  /** Inject the renderer's exact `screenToWorld(clientX, clientY)` projection. */
  setClientToWorld(fn: ClientToWorldFn): void {
    this.clientToWorld = fn;
  }

  /** Temporarily pause gameplay input collection while OptionsScreen captures a new bind. */
  setSuspendedForRebind(suspended: boolean): void {
    this.suspendedForRebind = suspended;
    if (suspended) {
      this.clearHeldState();
    }
  }

  /**
   * Inform driver of a native touch timestamp/position so legacy mobile compatibility
   * `mousemove`/`mousedown` events within 350ms at the same spot don't falsely cancel touch mode.
   */
  noteNativeTouch(nowMs: number, clientX: number, clientY: number): void {
    this.ignoreLegacyMouseUntilMs = nowMs + 350;
    this.lastTouchClientX = clientX;
    this.lastTouchClientY = clientY;
  }

  /** Attach event listeners in browser environments (safe no-op in Node/headless). */
  mount(canvas?: HTMLElement | null): void {
    if (typeof window === 'undefined') return;
    if (this.targetWindow) {
      this.dispose();
    }
    this.targetWindow = window;
    this.targetCanvas = canvas ?? null;

    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
    window.addEventListener('pointermove', this.handlePointerMoveBound, { passive: true });
    window.addEventListener('pointerdown', this.handlePointerDownBound);
    window.addEventListener('pointerup', this.handlePointerUpBound);
    window.addEventListener('mousemove', this.handleMouseMoveBound, { passive: true });
    window.addEventListener('mousedown', this.handleMouseDownBound);
    window.addEventListener('mouseup', this.handleMouseUpBound);
    window.addEventListener('blur', this.handleBlurBound);

    if (this.targetCanvas) {
      this.targetCanvas.addEventListener('contextmenu', this.handleContextMenuBound);
    } else {
      window.addEventListener('contextmenu', this.handleContextMenuBound);
    }
  }

  dispose(): void {
    if (this.targetWindow) {
      this.targetWindow.removeEventListener('keydown', this.handleKeyDownBound);
      this.targetWindow.removeEventListener('keyup', this.handleKeyUpBound);
      this.targetWindow.removeEventListener('pointermove', this.handlePointerMoveBound);
      this.targetWindow.removeEventListener('pointerdown', this.handlePointerDownBound);
      this.targetWindow.removeEventListener('pointerup', this.handlePointerUpBound);
      this.targetWindow.removeEventListener('mousemove', this.handleMouseMoveBound);
      this.targetWindow.removeEventListener('mousedown', this.handleMouseDownBound);
      this.targetWindow.removeEventListener('mouseup', this.handleMouseUpBound);
      this.targetWindow.removeEventListener('blur', this.handleBlurBound);
      this.targetWindow.removeEventListener('contextmenu', this.handleContextMenuBound);
    }
    if (this.targetCanvas) {
      this.targetCanvas.removeEventListener('contextmenu', this.handleContextMenuBound);
    }
    this.targetWindow = null;
    this.targetCanvas = null;
    this.clearHeldState();
  }

  clearHeldState(): void {
    this.heldCodes.clear();
    this.pressedEdges.clear();
    this.heldMouseButtons.clear();
    this.pressedMouseButtons.clear();
    this.dashBoostHoldStartMs = null;
    this.heldMenuDir = null;
    this.queuedMenuAction = null;
  }

  /** Programmatic injection for automated tests. */
  injectKeyDown(code: string, nowMs = this.now()): void {
    this.registerActivity(nowMs);
    if (!this.heldCodes.has(code)) {
      this.heldCodes.add(code);
      this.pressedEdges.add(code);
      this.handleMenuKeyEdge(code, nowMs);
    }
  }

  injectKeyUp(code: string): void {
    this.heldCodes.delete(code);
    this.updateHeldMenuDirOnRelease(code);
  }

  injectPointer(clientX: number, clientY: number, nowMs = this.now()): void {
    this.pointerClientX = clientX;
    this.pointerClientY = clientY;
    this.hasPointerPosition = true;
    this.pointerMovedSincePoll = true;
    this.registerActivity(nowMs);
  }

  injectMouseButton(button: number, down: boolean, nowMs = this.now()): void {
    this.registerActivity(nowMs);
    if (down) {
      if (!this.heldMouseButtons.has(button)) {
        this.heldMouseButtons.add(button);
        this.pressedMouseButtons.add(button);
      }
    } else {
      this.heldMouseButtons.delete(button);
    }
  }

  /**
   * Poll current keyboard & mouse state into normalized frame fields and consume edge presses.
   */
  poll(
    nowMs: number,
    keybinds?: Record<string, string>,
    playerWorldPos?: Vec2,
  ): KeyboardMousePollResult {
    const binds = this.resolveKeybinds(keybinds);
    const boundCodes = new Set(Object.values(binds));

    const isBoundHeld = (action: string, ...fallbacks: string[]): boolean => {
      const primary = binds[action];
      if (primary && this.isCodeHeld(primary)) return true;
      for (const fb of fallbacks) {
        if (!boundCodes.has(fb) && this.isCodeHeld(fb)) return true;
      }
      return false;
    };

    const isBoundEdge = (action: string, ...fallbacks: string[]): boolean => {
      const primary = binds[action];
      if (primary && this.isCodeEdge(primary)) return true;
      for (const fb of fallbacks) {
        if (!boundCodes.has(fb) && this.isCodeEdge(fb)) return true;
      }
      return false;
    };

    // Movement: WASD + Arrows, Y-up world space (+Y = Up, -Y = Down)
    let rawMoveX = 0;
    let rawMoveY = 0;
    if (isBoundHeld('moveRight', 'ArrowRight')) rawMoveX += 1;
    if (isBoundHeld('moveLeft', 'ArrowLeft')) rawMoveX -= 1;
    if (isBoundHeld('moveUp', 'ArrowUp')) rawMoveY += 1;
    if (isBoundHeld('moveDown', 'ArrowDown')) rawMoveY -= 1;

    const moveMag = Math.hypot(rawMoveX, rawMoveY);
    const moveX = moveMag > 1e-4 ? rawMoveX / moveMag : 0;
    const moveY = moveMag > 1e-4 ? rawMoveY / moveMag : 0;

    // Dash & Boost:
    // - Space (`dashBoost` / `dash`) triggers Dash on edge, and engaging hold > boostHoldTime also boosts
    // - Shift (`boost`, ShiftLeft / ShiftRight) engages Boost immediately
    const dashPressed = isBoundEdge('dashBoost', 'Space');
    const dashHeld = isBoundHeld('dashBoost', 'Space');
    if (dashHeld) {
      if (this.dashBoostHoldStartMs === null) {
        this.dashBoostHoldStartMs = nowMs;
      }
    } else {
      this.dashBoostHoldStartMs = null;
    }

    const dashLongHeld =
      this.dashBoostHoldStartMs !== null &&
      nowMs - this.dashBoostHoldStartMs >= MOVEMENT_CONSTANTS.boostHoldTime * 1000;

    const boostHeld =
      isBoundHeld('boost', 'ShiftLeft', 'ShiftRight') || dashLongHeld;

    const slowMoveHeld = isBoundHeld('slowMove', 'ControlLeft', 'ControlRight');

    // Weapons & Powers
    const fireHeld = isBoundHeld('fire', 'Mouse0');
    const supershotHeld = isBoundHeld('supershot', 'Mouse2');
    const powerBombPressed = isBoundEdge('powerBomb', 'KeyQ', 'Digit1');
    const powerSlowPressed = isBoundEdge('powerSlow', 'KeyE', 'Digit2');
    const powerAllyPressed = isBoundEdge('powerAlly', 'KeyR', 'Digit3');
    const teleportHold = isBoundHeld('teleport', 'KeyT');
    const interactPressed = isBoundEdge('interact', 'KeyF');
    const mapPressed = isBoundEdge('map', 'KeyM');
    const upgradesPressed = isBoundEdge('upgrades', 'Tab', 'KeyI');
    const pausePressed = isBoundEdge('pause', 'Escape');

    // World-space pointer projection
    let pointerWorldX = 0;
    let pointerWorldY = 0;
    let aimX = 1;
    let aimY = 0;
    const aimUsingPointer = this.hasPointerPosition;

    if (this.hasPointerPosition) {
      const world = this.clientToWorld(this.pointerClientX, this.pointerClientY);
      pointerWorldX = Number.isFinite(world.x) ? world.x : 0;
      pointerWorldY = Number.isFinite(world.y) ? world.y : 0;
      if (playerWorldPos) {
        const dx = pointerWorldX - playerWorldPos.x;
        const dy = pointerWorldY - playerWorldPos.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1e-4) {
          aimX = dx / dist;
          aimY = dy / dist;
        }
      }
    }

    // Menu navigation with repeat cadence
    let menuNav: MenuNavAction | null = this.queuedMenuAction;
    this.queuedMenuAction = null;

    if (!menuNav && this.heldMenuDir && nowMs >= this.menuRepeatNextMs) {
      menuNav = this.heldMenuDir;
      this.menuRepeatNextMs = nowMs + this.menuRepeatIntervalMs;
    }

    const hadActivity =
      this.hadActivitySincePoll ||
      this.pointerMovedSincePoll ||
      moveMag > 0 ||
      fireHeld ||
      supershotHeld ||
      boostHeld ||
      dashPressed ||
      powerBombPressed ||
      powerSlowPressed ||
      powerAllyPressed ||
      interactPressed ||
      pausePressed ||
      mapPressed ||
      upgradesPressed ||
      menuNav !== null;

    // Clear per-frame edges
    this.pressedEdges.clear();
    this.pressedMouseButtons.clear();
    this.pointerMovedSincePoll = false;
    this.hadActivitySincePoll = false;

    return {
      moveX,
      moveY,
      aimX,
      aimY,
      aimUsingPointer,
      pointerWorldX,
      pointerWorldY,
      fireHeld,
      supershotHeld,
      dashPressed,
      boostHeld,
      slowMoveHeld,
      powerBombPressed,
      powerSlowPressed,
      powerAllyPressed,
      teleportHold,
      interactPressed,
      pausePressed,
      mapPressed,
      upgradesPressed,
      menuNav,
      hadActivity,
      lastActivityMs: this.lastActivityMs,
    };
  }

  /**
   * Merge `options.keybinds` with our ergonomic PC defaults.
   * Remaps untouched contract default overlaps (`KeyE` interact / `ShiftLeft` slowMove)
   * unless the user explicitly customized them, so Q/1 Bomb, E/2 Slow, R/3 Ally,
   * F Interact, Shift Boost, Space Dash all work conflict-free out of the box!
   */
  private resolveKeybinds(custom?: Record<string, string>): Record<string, string> {
    if (!custom) {
      return KEYBOARD_ACTION_DEFAULTS;
    }
    const merged: Record<string, string> = {
      ...KEYBOARD_ACTION_DEFAULTS,
      ...custom,
    };

    // Detect untouched contract defaults that conflict with ergonomic Shift-Boost / E-Slow / F-Interact
    const hasExplicitBoost = typeof custom.boost === 'string' && custom.boost.length > 0;
    if (!hasExplicitBoost && custom.slowMove === DEFAULT_KEYBINDS.slowMove) {
      merged.boost = 'ShiftLeft';
      merged.slowMove = 'ControlLeft';
    }

    if (
      custom.interact === DEFAULT_KEYBINDS.interact &&
      custom.powerSlow === DEFAULT_KEYBINDS.powerSlow
    ) {
      // Default untouched profile: F = Interact, E/2 = Slow
      merged.interact = 'KeyF';
    }

    return merged;
  }

  private isCodeHeld(code: string): boolean {
    if (code.startsWith('Mouse')) {
      const btn = Number(code.slice(5));
      return Number.isFinite(btn) && this.heldMouseButtons.has(btn);
    }
    return this.heldCodes.has(code);
  }

  private isCodeEdge(code: string): boolean {
    if (code.startsWith('Mouse')) {
      const btn = Number(code.slice(5));
      return Number.isFinite(btn) && this.pressedMouseButtons.has(btn);
    }
    return this.pressedEdges.has(code);
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.suspendedForRebind) return;
    if (this.isTextInputElement(e.target)) return;

    const code = e.code;
    if (GAME_PREVENT_DEFAULT_CODES.has(code)) {
      e.preventDefault();
    }

    const nowMs = this.now();
    this.registerActivity(nowMs);

    if (!this.heldCodes.has(code)) {
      this.heldCodes.add(code);
      this.pressedEdges.add(code);
      this.handleMenuKeyEdge(code, nowMs);
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    const code = e.code;
    this.heldCodes.delete(code);
    this.updateHeldMenuDirOnRelease(code);
  }

  private handleMenuKeyEdge(code: string, nowMs: number): void {
    const dir = this.codeToMenuDir(code);
    if (dir) {
      this.queuedMenuAction = dir;
      this.heldMenuDir = dir;
      this.menuRepeatNextMs = nowMs + this.menuRepeatDelayMs;
      return;
    }
    if (code === 'Enter' || code === 'Space' || code === 'NumpadEnter') {
      this.queuedMenuAction = 'confirm';
    } else if (code === 'Escape' || code === 'Backspace') {
      this.queuedMenuAction = 'cancel';
    } else if (code === 'KeyQ' || code === 'BracketLeft' || code === 'PageUp') {
      this.queuedMenuAction = 'tabLeft';
    } else if (code === 'KeyE' || code === 'BracketRight' || code === 'PageDown') {
      this.queuedMenuAction = 'tabRight';
    }
  }

  private updateHeldMenuDirOnRelease(code: string): void {
    const releasedDir = this.codeToMenuDir(code);
    if (!releasedDir || releasedDir !== this.heldMenuDir) return;

    // Fall back to any other still-held navigation direction
    const priority: Array<'up' | 'down' | 'left' | 'right'> = [
      'up',
      'down',
      'left',
      'right',
    ];
    this.heldMenuDir = null;
    for (const dir of priority) {
      if (this.isMenuDirHeld(dir)) {
        this.heldMenuDir = dir;
        break;
      }
    }
  }

  private codeToMenuDir(code: string): 'up' | 'down' | 'left' | 'right' | null {
    if (code === 'ArrowUp' || code === 'KeyW') return 'up';
    if (code === 'ArrowDown' || code === 'KeyS') return 'down';
    if (code === 'ArrowLeft' || code === 'KeyA') return 'left';
    if (code === 'ArrowRight' || code === 'KeyD') return 'right';
    return null;
  }

  private isMenuDirHeld(dir: 'up' | 'down' | 'left' | 'right'): boolean {
    switch (dir) {
      case 'up':
        return this.heldCodes.has('ArrowUp') || this.heldCodes.has('KeyW');
      case 'down':
        return this.heldCodes.has('ArrowDown') || this.heldCodes.has('KeyS');
      case 'left':
        return this.heldCodes.has('ArrowLeft') || this.heldCodes.has('KeyA');
      case 'right':
        return this.heldCodes.has('ArrowRight') || this.heldCodes.has('KeyD');
    }
  }

  private onPointerMove(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    this.handleRealMousePosition(e.clientX, e.clientY);
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    if (this.suspendedForRebind) return;
    this.handleRealMousePosition(e.clientX, e.clientY);
    if (this.isInteractiveUiTarget(e.target)) {
      this.registerActivity(this.now());
      return;
    }
    this.registerActivity(this.now());
    if (!this.heldMouseButtons.has(e.button)) {
      this.heldMouseButtons.add(e.button);
      this.pressedMouseButtons.add(e.button);
    }
  }

  private onPointerUp(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    this.heldMouseButtons.delete(e.button);
  }

  private onMouseMove(e: MouseEvent): void {
    if (this.isLikelySyntheticTouchMouse(e)) return;
    this.handleRealMousePosition(e.clientX, e.clientY);
  }

  private onMouseDown(e: MouseEvent): void {
    if (this.suspendedForRebind) return;
    if (this.isLikelySyntheticTouchMouse(e)) return;
    this.handleRealMousePosition(e.clientX, e.clientY);
    if (this.isInteractiveUiTarget(e.target)) {
      this.registerActivity(this.now());
      return;
    }
    this.registerActivity(this.now());
    if (!this.heldMouseButtons.has(e.button)) {
      this.heldMouseButtons.add(e.button);
      this.pressedMouseButtons.add(e.button);
    }
  }

  private onMouseUp(e: MouseEvent): void {
    this.heldMouseButtons.delete(e.button);
  }

  private onContextMenu(e: MouseEvent): void {
    if (!this.isInteractiveUiTarget(e.target)) {
      e.preventDefault();
    }
  }

  private handleRealMousePosition(clientX: number, clientY: number): void {
    const moved =
      !this.hasPointerPosition ||
      Math.hypot(clientX - this.pointerClientX, clientY - this.pointerClientY) >= 1.5;
    this.pointerClientX = clientX;
    this.pointerClientY = clientY;
    this.hasPointerPosition = true;
    if (moved) {
      this.pointerMovedSincePoll = true;
      this.registerActivity(this.now());
    }
  }

  private isLikelySyntheticTouchMouse(e: MouseEvent): boolean {
    const caps = (e as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } })
      .sourceCapabilities;
    if (caps?.firesTouchEvents) return true;

    const nowMs = this.now();
    if (nowMs <= this.ignoreLegacyMouseUntilMs) {
      if (
        Number.isFinite(this.lastTouchClientX) &&
        Math.hypot(e.clientX - this.lastTouchClientX, e.clientY - this.lastTouchClientY) < 24
      ) {
        return true;
      }
    }
    return false;
  }

  private isInteractiveUiTarget(target: EventTarget | null): boolean {
    if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
      return false;
    }
    return Boolean(
      target.closest(
        'button, input, select, textarea, a, [data-ui-interactive="true"], .km-modal-panel, .km-touch-overlay',
      ),
    );
  }

  private isTextInputElement(target: EventTarget | null): boolean {
    if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
      return false;
    }
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  private registerActivity(nowMs: number): void {
    this.lastActivityMs = nowMs;
    this.hadActivitySincePoll = true;
    this.onRealInput?.();
  }

  private now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }
}
