import type { TouchOverlayState, TouchStickVisual } from '../contracts';

export interface TouchPollResult {
  readonly touchActive: boolean;
  readonly moveX: number;
  readonly moveY: number;
  readonly aimX: number;
  readonly aimY: number;
  readonly hasAimInput: boolean;
  readonly fireHeld: boolean;
  readonly supershotHeld: boolean;
  readonly dashPressed: boolean;
  readonly boostHeld: boolean;
  readonly powerBombPressed: boolean;
  readonly powerSlowPressed: boolean;
  readonly powerAllyPressed: boolean;
  readonly interactPressed: boolean;
  readonly mapPressed: boolean;
  readonly upgradesPressed: boolean;
  readonly pausePressed: boolean;
  readonly hadActivity: boolean;
  readonly lastActivityMs: number;
}

export interface TouchOverlayOptions {
  /** Called whenever a genuine touch activates or interacts with touch controls */
  onTouchActivated?: (nowMs: number, clientX: number, clientY: number) => void;
  /** Called whenever touchActive flips true <-> false */
  onTouchStateChange?: (active: boolean) => void;
}

type TouchActionId =
  | 'supershot'
  | 'dash'
  | 'boost'
  | 'bomb'
  | 'slow'
  | 'ally'
  | 'interact'
  | 'map'
  | 'upgrades'
  | 'pause';

interface ActiveStickState {
  pointerId: number | null;
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
  radius: number;
  dx: number;
  dy: number;
  magnitude: number;
}

const STICK_DEADZONE = 0.14;
const AIM_DRAG_FIRE_THRESHOLD = 0.2;
const TOUCH_STYLE_ID = 'km-touch-overlay-styles';

const TOUCH_OVERLAY_CSS = `
.km-touch-overlay {
  position: fixed;
  inset: 0;
  z-index: 35;
  pointer-events: none;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  transition: opacity 140ms ease;
}

.km-touch-overlay[data-touch-active="false"] {
  display: none !important;
  opacity: 0 !important;
  pointer-events: none !important;
  visibility: hidden !important;
}

.km-touch-overlay[data-touch-active="true"] {
  display: block;
  opacity: 1;
  visibility: visible;
}

.km-touch-stick-zone {
  position: absolute;
  top: 72px;
  bottom: 0;
  pointer-events: auto;
  touch-action: none;
}

.km-touch-stick-zone-left {
  left: 0;
  width: 48%;
}

.km-touch-stick-zone-right {
  right: 0;
  width: 52%;
}

.km-touch-stick-ring {
  position: fixed;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(245, 235, 214, 0.24) 0%, rgba(245, 235, 214, 0.34) 70%, rgba(39, 8, 4, 0.16) 100%);
  border: 2.5px solid rgba(39, 8, 4, 0.44);
  box-shadow: inset 0 0 0 2px rgba(245, 235, 214, 0.32), 0 4px 14px rgba(20, 8, 6, 0.22);
  transform: translate(-50%, -50%);
  pointer-events: none;
  transition: opacity 120ms ease;
}

.km-touch-stick-knob {
  position: fixed;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, rgba(255, 248, 232, 0.62) 0%, rgba(245, 235, 214, 0.42) 65%, rgba(210, 185, 148, 0.38) 100%);
  border: 2.5px solid rgba(39, 8, 4, 0.56);
  box-shadow: 0 3px 10px rgba(20, 8, 6, 0.28);
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.km-touch-stick-ring[data-idle="true"] {
  opacity: 0.52;
}

.km-touch-stick-knob[data-idle="true"] {
  opacity: 0.6;
}

.km-touch-stick-knob[data-firing="true"] {
  background: radial-gradient(circle at 35% 30%, rgba(255, 236, 175, 0.72) 0%, rgba(240, 168, 60, 0.48) 70%, rgba(196, 98, 28, 0.42) 100%);
  border-color: rgba(39, 8, 4, 0.72);
}

.km-touch-cluster {
  position: fixed;
  display: flex;
  pointer-events: none;
  touch-action: none;
}

.km-touch-combat-cluster {
  right: max(18px, env(safe-area-inset-right, 18px));
  bottom: max(18px, env(safe-area-inset-bottom, 18px));
  gap: 10px;
  align-items: flex-end;
}

.km-touch-power-cluster {
  left: 50%;
  bottom: max(14px, env(safe-area-inset-bottom, 14px));
  transform: translateX(-50%);
  gap: 8px;
  align-items: center;
}

.km-touch-utility-cluster {
  left: 50%;
  top: max(12px, env(safe-area-inset-top, 12px));
  transform: translateX(-50%);
  gap: 8px;
  align-items: center;
}

.km-touch-pill {
  pointer-events: auto;
  touch-action: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: rgba(245, 235, 214, 0.34);
  border: 2px solid rgba(39, 8, 4, 0.52);
  color: rgba(39, 8, 4, 0.88);
  font-family: 'Trebuchet MS', 'Segoe UI', system-ui, sans-serif;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-shadow: 0 1px 0 rgba(255, 248, 232, 0.55);
  box-shadow: 0 3px 0 rgba(39, 8, 4, 0.34), inset 0 1px 0 rgba(255, 250, 236, 0.45);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  cursor: pointer;
  padding: 0 14px;
  transition: transform 60ms ease, background-color 80ms ease;
}

.km-touch-pill-lg {
  width: clamp(56px, 9.5vw, 72px);
  height: clamp(56px, 9.5vw, 72px);
  padding: 0;
  font-size: clamp(10px, 1.5vw, 12px);
}

.km-touch-pill-md {
  min-width: clamp(46px, 7.5vw, 58px);
  height: clamp(40px, 6.2vw, 48px);
  font-size: clamp(10px, 1.3vw, 11.5px);
}

.km-touch-pill-sm {
  min-width: 44px;
  height: 36px;
  font-size: 11px;
  padding: 0 11px;
}

.km-touch-pill[data-accent="teal"] {
  background: rgba(48, 199, 163, 0.34);
}

.km-touch-pill[data-accent="gold"] {
  background: rgba(240, 176, 72, 0.36);
}

.km-touch-pill[data-accent="crimson"] {
  background: rgba(232, 92, 92, 0.34);
}

.km-touch-pill[data-pressed="true"] {
  transform: scale(0.93) translateY(2px);
  background: rgba(245, 235, 214, 0.58);
  box-shadow: 0 1px 0 rgba(39, 8, 4, 0.45), 0 0 12px rgba(255, 214, 122, 0.45);
}

@media (max-width: 640px) and (orientation: portrait) {
  .km-touch-utility-cluster {
    left: auto;
    right: max(10px, env(safe-area-inset-right, 10px));
    top: max(50px, calc(env(safe-area-inset-top, 10px) + 42px));
    transform: none;
    gap: 6px;
  }
  .km-touch-power-cluster {
    bottom: max(88px, calc(env(safe-area-inset-bottom, 12px) + 76px));
    gap: 6px;
  }
  .km-touch-combat-cluster {
    right: max(10px, env(safe-area-inset-right, 10px));
    bottom: max(12px, env(safe-area-inset-bottom, 12px));
    gap: 7px;
  }
  .km-touch-pill-lg {
    width: 52px;
    height: 52px;
    font-size: 10px;
  }
  .km-touch-pill-md {
    min-width: 44px;
    height: 36px;
    font-size: 10px;
    padding: 0 9px;
  }
  .km-touch-pill-sm {
    min-width: 38px;
    height: 32px;
    font-size: 10px;
    padding: 0 8px;
  }
}

@media (max-height: 500px) {
  .km-touch-utility-cluster {
    top: 6px;
    gap: 6px;
  }
  .km-touch-combat-cluster {
    right: max(12px, env(safe-area-inset-right, 12px));
    bottom: 8px;
    gap: 7px;
  }
  .km-touch-power-cluster {
    bottom: 8px;
    gap: 6px;
  }
  .km-touch-pill-lg {
    width: 50px;
    height: 50px;
    font-size: 10px;
  }
  .km-touch-pill-md {
    min-width: 44px;
    height: 34px;
    font-size: 10px;
    padding: 0 9px;
  }
  .km-touch-pill-sm {
    min-width: 38px;
    height: 30px;
    font-size: 10px;
    padding: 0 8px;
  }
}

@media (min-width: 1100px) and (max-aspect-ratio: 17/10) {
  .km-touch-combat-cluster {
    right: max(26px, env(safe-area-inset-right, 26px));
    bottom: max(24px, env(safe-area-inset-bottom, 24px));
    gap: 12px;
  }
  .km-touch-power-cluster {
    bottom: max(22px, env(safe-area-inset-bottom, 22px));
    gap: 10px;
  }
  .km-touch-utility-cluster {
    top: max(16px, env(safe-area-inset-top, 16px));
    gap: 10px;
  }
}

@media (min-width: 1400px) {
  .km-touch-combat-cluster {
    right: 32px;
    bottom: 28px;
    gap: 14px;
  }
  .km-touch-power-cluster {
    bottom: 24px;
    gap: 12px;
  }
}
`;

function createIdleStick(originX: number, originY: number, radius: number): ActiveStickState {
  return {
    pointerId: null,
    originX,
    originY,
    knobX: originX,
    knobY: originY,
    radius,
    dx: 0,
    dy: 0,
    magnitude: 0,
  };
}

/**
 * Strictly touch-activated translucent twin-stick overlay controller.
 *
 * Non-negotiable invariant (TASTE_NOTES #2):
 * - Initializes with `touchActive === false` and container `display: none; opacity: 0; pointer-events: none`.
 * - Activates ONLY on genuine touch events (`pointerType === 'touch'` / `touchstart`) or explicit `setSyntheticTouch(true)`.
 * - Immediately hides and sets `touchActive = false` when keyboard, mouse, or gamepad input occurs.
 */
export class TouchOverlayController {
  private touchActive = false;
  private gameplayActive = true;
  private lastActivityMs = 0;
  private hadActivitySincePoll = false;

  private readonly moveStick: ActiveStickState = createIdleStick(110, 420, 58);
  private readonly aimStick: ActiveStickState = createIdleStick(720, 420, 58);

  private readonly heldActions = new Set<TouchActionId>();
  private readonly edgeActions = new Set<TouchActionId>();
  private readonly actionPointerIds = new Map<number, TouchActionId>();

  private readonly onTouchActivated?: (nowMs: number, clientX: number, clientY: number) => void;
  private readonly onTouchStateChange?: (active: boolean) => void;

  // DOM elements (null in Node/headless)
  private rootEl: HTMLDivElement | null = null;
  private leftZoneEl: HTMLDivElement | null = null;
  private rightZoneEl: HTMLDivElement | null = null;
  private moveRingEl: HTMLDivElement | null = null;
  private moveKnobEl: HTMLDivElement | null = null;
  private aimRingEl: HTMLDivElement | null = null;
  private aimKnobEl: HTMLDivElement | null = null;
  private readonly buttonEls = new Map<TouchActionId, HTMLButtonElement>();

  private targetWindow: Window | null = null;
  private readonly handleWindowTouchStartBound: (e: TouchEvent) => void;
  private readonly handleWindowPointerDownBound: (e: PointerEvent) => void;
  private readonly handleWindowPointerMoveBound: (e: PointerEvent) => void;
  private readonly handleWindowPointerUpBound: (e: PointerEvent) => void;
  private readonly handleWindowResizeBound: () => void;

  constructor(options: TouchOverlayOptions = {}) {
    this.onTouchActivated = options.onTouchActivated;
    this.onTouchStateChange = options.onTouchStateChange;

    this.handleWindowTouchStartBound = this.onWindowTouchStart.bind(this);
    this.handleWindowPointerDownBound = this.onWindowPointerDown.bind(this);
    this.handleWindowPointerMoveBound = this.onWindowPointerMove.bind(this);
    this.handleWindowPointerUpBound = this.onWindowPointerUp.bind(this);
    this.handleWindowResizeBound = this.repositionIdleSticks.bind(this);
  }

  /** Strictly false at boot until a real touch event or explicit synthetic touch call occurs. */
  isTouchActive(): boolean {
    return this.touchActive;
  }

  /** Hide touch controls cleanly whenever non-gameplay modals (Title, Options, Shop, Inventory, Pause) are open. */
  setGameplayActive(active: boolean): void {
    const next = Boolean(active);
    if (this.gameplayActive === next) return;
    this.gameplayActive = next;
    if (!next) {
      this.resetInputState();
    } else if (this.touchActive) {
      this.repositionIdleSticks();
    }
    this.syncContainerVisibility();
  }

  /** Expose root DOM container for diagnostics & QA assertions. */
  getElement(): HTMLElement | null {
    return this.rootEl;
  }

  /**
   * Explicit Gate C QA hook to toggle touch overlay deterministically.
   * Does NOT synthesize native touch cooldown so subsequent mouse/keyboard events deactivate immediately.
   */
  setSyntheticTouch(active: boolean): void {
    const next = Boolean(active);
    if (this.touchActive === next) {
      this.syncContainerVisibility();
      return;
    }
    this.touchActive = next;
    if (!next) {
      this.resetInputState();
    } else {
      this.repositionIdleSticks();
      this.lastActivityMs = this.now();
      this.hadActivitySincePoll = true;
    }
    this.syncContainerVisibility();
    this.renderStickVisuals();
    this.onTouchStateChange?.(this.touchActive);
  }

  /**
   * Immediately deactivate touch controls when any Keyboard, Mouse, or Gamepad input arrives.
   */
  deactivateFromExternalInput(): void {
    if (!this.touchActive) return;
    this.touchActive = false;
    this.resetInputState();
    this.syncContainerVisibility();
    this.onTouchStateChange?.(false);
  }

  /** Contract-compliant `TouchOverlayState` snapshot for `DebugBridge` & renderers. */
  getState(): TouchOverlayState {
    return {
      touchActive: this.touchActive,
      moveStick: this.toStickVisual(this.moveStick),
      aimStick: this.toStickVisual(this.aimStick),
      supershotPressed: this.heldActions.has('supershot'),
      dashPressed: this.heldActions.has('dash') || this.edgeActions.has('dash'),
      boostHeld: this.heldActions.has('boost'),
    };
  }

  /** Mount DOM container (hidden by default!) and attach touch listeners. */
  mount(parent: HTMLElement): void {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    this.dispose();

    this.injectStylesOnce();
    this.targetWindow = window;

    const root = document.createElement('div');
    root.className = 'km-touch-overlay';
    root.setAttribute('data-touch-active', 'false');
    root.setAttribute('aria-hidden', 'true');
    // Explicit inline styles guarantee ZERO visible elements at boot even before CSS paint
    root.style.display = 'none';
    root.style.opacity = '0';
    root.style.pointerEvents = 'none';
    root.style.visibility = 'hidden';

    // Dual floating touch zones
    const leftZone = document.createElement('div');
    leftZone.className = 'km-touch-stick-zone km-touch-stick-zone-left';
    const rightZone = document.createElement('div');
    rightZone.className = 'km-touch-stick-zone km-touch-stick-zone-right';

    // Floating stick rings & knobs
    const moveRing = document.createElement('div');
    moveRing.className = 'km-touch-stick-ring';
    moveRing.setAttribute('data-stick', 'move');
    const moveKnob = document.createElement('div');
    moveKnob.className = 'km-touch-stick-knob';
    moveKnob.setAttribute('data-stick', 'move');

    const aimRing = document.createElement('div');
    aimRing.className = 'km-touch-stick-ring';
    aimRing.setAttribute('data-stick', 'aim');
    const aimKnob = document.createElement('div');
    aimKnob.className = 'km-touch-stick-knob';
    aimKnob.setAttribute('data-stick', 'aim');

    // Combat pills (right corner)
    const combatCluster = document.createElement('div');
    combatCluster.className = 'km-touch-cluster km-touch-combat-cluster';
    combatCluster.appendChild(this.createPill('boost', 'BOOST', 'lg', 'teal'));
    combatCluster.appendChild(this.createPill('dash', 'DASH', 'lg', 'gold'));
    combatCluster.appendChild(this.createPill('supershot', 'SUPER', 'lg', 'crimson'));

    // Power pills (bottom center)
    const powerCluster = document.createElement('div');
    powerCluster.className = 'km-touch-cluster km-touch-power-cluster';
    powerCluster.appendChild(this.createPill('bomb', 'BOMB', 'md', 'crimson'));
    powerCluster.appendChild(this.createPill('slow', 'SLOW', 'md', 'teal'));
    powerCluster.appendChild(this.createPill('ally', 'ALLY', 'md', 'gold'));
    powerCluster.appendChild(this.createPill('interact', 'USE', 'md'));

    // Utility pills (top right)
    const utilityCluster = document.createElement('div');
    utilityCluster.className = 'km-touch-cluster km-touch-utility-cluster';
    utilityCluster.appendChild(this.createPill('map', 'MAP', 'sm'));
    utilityCluster.appendChild(this.createPill('upgrades', 'INV', 'sm'));
    utilityCluster.appendChild(this.createPill('pause', 'II', 'sm'));

    root.appendChild(leftZone);
    root.appendChild(rightZone);
    root.appendChild(moveRing);
    root.appendChild(moveKnob);
    root.appendChild(aimRing);
    root.appendChild(aimKnob);
    root.appendChild(combatCluster);
    root.appendChild(powerCluster);
    root.appendChild(utilityCluster);

    parent.appendChild(root);

    this.rootEl = root;
    this.leftZoneEl = leftZone;
    this.rightZoneEl = rightZone;
    this.moveRingEl = moveRing;
    this.moveKnobEl = moveKnob;
    this.aimRingEl = aimRing;
    this.aimKnobEl = aimKnob;

    this.repositionIdleSticks();
    this.syncContainerVisibility();
    this.renderStickVisuals();

    // Touch activation listeners
    window.addEventListener('touchstart', this.handleWindowTouchStartBound, {
      passive: true,
      capture: true,
    });
    window.addEventListener('pointerdown', this.handleWindowPointerDownBound, {
      capture: true,
    });
    window.addEventListener('pointermove', this.handleWindowPointerMoveBound, {
      passive: true,
    });
    window.addEventListener('pointerup', this.handleWindowPointerUpBound);
    window.addEventListener('pointercancel', this.handleWindowPointerUpBound);
    window.addEventListener('resize', this.handleWindowResizeBound);
  }

  unmount(): void {
    this.dispose();
  }

  dispose(): void {
    if (this.targetWindow) {
      this.targetWindow.removeEventListener(
        'touchstart',
        this.handleWindowTouchStartBound,
        true,
      );
      this.targetWindow.removeEventListener(
        'pointerdown',
        this.handleWindowPointerDownBound,
        true,
      );
      this.targetWindow.removeEventListener(
        'pointermove',
        this.handleWindowPointerMoveBound,
      );
      this.targetWindow.removeEventListener(
        'pointerup',
        this.handleWindowPointerUpBound,
      );
      this.targetWindow.removeEventListener(
        'pointercancel',
        this.handleWindowPointerUpBound,
      );
      this.targetWindow.removeEventListener(
        'resize',
        this.handleWindowResizeBound,
      );
    }
    this.targetWindow = null;

    if (this.rootEl && this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.rootEl = null;
    this.leftZoneEl = null;
    this.rightZoneEl = null;
    this.moveRingEl = null;
    this.moveKnobEl = null;
    this.aimRingEl = null;
    this.aimKnobEl = null;
    this.buttonEls.clear();
    this.resetInputState();
    this.touchActive = false;
  }

  /** Poll current touch stick vectors and button states, consuming per-frame edge actions. */
  poll(_nowMs: number): TouchPollResult {
    if (!this.touchActive) {
      this.edgeActions.clear();
      this.hadActivitySincePoll = false;
      return {
        touchActive: false,
        moveX: 0,
        moveY: 0,
        aimX: 1,
        aimY: 0,
        hasAimInput: false,
        fireHeld: false,
        supershotHeld: false,
        dashPressed: false,
        boostHeld: false,
        powerBombPressed: false,
        powerSlowPressed: false,
        powerAllyPressed: false,
        interactPressed: false,
        mapPressed: false,
        upgradesPressed: false,
        pausePressed: false,
        hadActivity: false,
        lastActivityMs: this.lastActivityMs,
      };
    }

    // Invert screen Y -> Y-up world space (+Y = Up, -Y = Down), avoiding -0
    const moveX = this.moveStick.dx || 0;
    const moveY = this.moveStick.dy === 0 ? 0 : -this.moveStick.dy;

    const hasAimInput =
      this.aimStick.pointerId !== null && this.aimStick.magnitude > 0.05;
    let aimX = 1;
    let aimY = 0;
    if (hasAimInput) {
      const len = Math.hypot(this.aimStick.dx, -this.aimStick.dy);
      if (len > 1e-4) {
        aimX = (this.aimStick.dx / len) || 0;
        aimY = (-this.aimStick.dy / len) || 0;
      }
    }

    const fireHeld =
      this.aimStick.pointerId !== null &&
      this.aimStick.magnitude >= AIM_DRAG_FIRE_THRESHOLD;

    const supershotHeld = this.heldActions.has('supershot');
    const boostHeld = this.heldActions.has('boost');
    const dashPressed = this.edgeActions.has('dash');
    const powerBombPressed = this.edgeActions.has('bomb');
    const powerSlowPressed = this.edgeActions.has('slow');
    const powerAllyPressed = this.edgeActions.has('ally');
    const interactPressed = this.edgeActions.has('interact');
    const mapPressed = this.edgeActions.has('map');
    const upgradesPressed = this.edgeActions.has('upgrades');
    const pausePressed = this.edgeActions.has('pause');

    const hadActivity =
      this.hadActivitySincePoll ||
      this.moveStick.pointerId !== null ||
      this.aimStick.pointerId !== null ||
      this.heldActions.size > 0 ||
      this.edgeActions.size > 0;

    this.edgeActions.clear();
    this.hadActivitySincePoll = false;

    return {
      touchActive: true,
      moveX,
      moveY,
      aimX,
      aimY,
      hasAimInput,
      fireHeld,
      supershotHeld,
      dashPressed,
      boostHeld,
      powerBombPressed,
      powerSlowPressed,
      powerAllyPressed,
      interactPressed,
      mapPressed,
      upgradesPressed,
      pausePressed,
      hadActivity,
      lastActivityMs: this.lastActivityMs,
    };
  }

  private createPill(
    action: TouchActionId,
    label: string,
    size: 'sm' | 'md' | 'lg',
    accent?: 'teal' | 'gold' | 'crimson',
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `km-touch-pill km-touch-pill-${size}`;
    btn.textContent = label;
    btn.setAttribute('data-touch-action', action);
    btn.setAttribute('data-pressed', 'false');
    if (accent) {
      btn.setAttribute('data-accent', accent);
    }
    this.buttonEls.set(action, btn);
    return btn;
  }

  private onWindowTouchStart(e: TouchEvent): void {
    const touch = e.changedTouches[0];
    const cx = touch ? touch.clientX : 0;
    const cy = touch ? touch.clientY : 0;
    this.activateTouch(cx, cy);
  }

  private onWindowPointerDown(e: PointerEvent): void {
    if (e.pointerType !== 'touch') return;
    this.activateTouch(e.clientX, e.clientY);

    const target = e.target;
    if (typeof HTMLElement !== 'undefined' && target instanceof HTMLElement) {
      // Check action pill press first
      const pill = target.closest('[data-touch-action]') as HTMLElement | null;
      if (pill) {
        const action = pill.getAttribute('data-touch-action') as TouchActionId | null;
        if (action) {
          this.pressAction(action, e.pointerId);
          return;
        }
      }

      // Let interactive UI modals (Title, Options, Shop, Inventory) handle their own touch taps
      if (target.closest('.km-modal-panel, button:not(.km-touch-pill), input, select')) {
        return;
      }

      // Otherwise assign pointer to floating left (move) or right (aim+fire) stick
      if (target === this.leftZoneEl || e.clientX < this.getViewportWidth() * 0.48) {
        if (this.moveStick.pointerId === null) {
          this.beginStickDrag(this.moveStick, e.pointerId, e.clientX, e.clientY);
        }
      } else if (target === this.rightZoneEl || e.clientX >= this.getViewportWidth() * 0.48) {
        if (this.aimStick.pointerId === null) {
          this.beginStickDrag(this.aimStick, e.pointerId, e.clientX, e.clientY);
        }
      }
    }
  }

  private onWindowPointerMove(e: PointerEvent): void {
    if (e.pointerType !== 'touch' || !this.touchActive) return;

    if (this.moveStick.pointerId === e.pointerId) {
      this.updateStickDrag(this.moveStick, e.clientX, e.clientY);
      this.renderStickVisuals();
      this.hadActivitySincePoll = true;
      this.lastActivityMs = this.now();
    } else if (this.aimStick.pointerId === e.pointerId) {
      this.updateStickDrag(this.aimStick, e.clientX, e.clientY);
      this.renderStickVisuals();
      this.hadActivitySincePoll = true;
      this.lastActivityMs = this.now();
    }
  }

  private onWindowPointerUp(e: PointerEvent): void {
    if (e.pointerType !== 'touch') return;

    const action = this.actionPointerIds.get(e.pointerId);
    if (action) {
      this.actionPointerIds.delete(e.pointerId);
      // Only release if no other finger holds the same action
      let stillHeld = false;
      for (const a of this.actionPointerIds.values()) {
        if (a === action) {
          stillHeld = true;
          break;
        }
      }
      if (!stillHeld) {
        this.heldActions.delete(action);
        this.buttonEls.get(action)?.setAttribute('data-pressed', 'false');
      }
    }

    if (this.moveStick.pointerId === e.pointerId) {
      this.endStickDrag(this.moveStick);
      this.repositionIdleSticks();
      this.renderStickVisuals();
    }
    if (this.aimStick.pointerId === e.pointerId) {
      this.endStickDrag(this.aimStick);
      this.repositionIdleSticks();
      this.renderStickVisuals();
    }
  }

  private activateTouch(clientX: number, clientY: number): void {
    const nowMs = this.now();
    this.lastActivityMs = nowMs;
    this.hadActivitySincePoll = true;
    const wasActive = this.touchActive;
    this.touchActive = true;
    this.onTouchActivated?.(nowMs, clientX, clientY);
    if (!wasActive) {
      this.repositionIdleSticks();
      this.syncContainerVisibility();
      this.renderStickVisuals();
      this.onTouchStateChange?.(true);
    }
  }

  private pressAction(action: TouchActionId, pointerId: number): void {
    this.actionPointerIds.set(pointerId, action);
    if (!this.heldActions.has(action)) {
      this.heldActions.add(action);
      this.edgeActions.add(action);
    }
    this.buttonEls.get(action)?.setAttribute('data-pressed', 'true');
    this.hadActivitySincePoll = true;
    this.lastActivityMs = this.now();
  }

  private beginStickDrag(
    stick: ActiveStickState,
    pointerId: number,
    clientX: number,
    clientY: number,
  ): void {
    const vw = this.getViewportWidth();
    const vh = this.getViewportHeight();
    const pad = stick.radius + 14;
    stick.pointerId = pointerId;
    stick.originX = Math.max(pad, Math.min(vw - pad, clientX));
    stick.originY = Math.max(pad, Math.min(vh - pad, clientY));
    stick.knobX = stick.originX;
    stick.knobY = stick.originY;
    stick.dx = 0;
    stick.dy = 0;
    stick.magnitude = 0;
    this.renderStickVisuals();
  }

  private updateStickDrag(
    stick: ActiveStickState,
    clientX: number,
    clientY: number,
  ): void {
    const rawDx = clientX - stick.originX;
    const rawDy = clientY - stick.originY;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, stick.radius);

    if (dist > 1e-4) {
      stick.knobX = stick.originX + (rawDx / dist) * clampedDist;
      stick.knobY = stick.originY + (rawDy / dist) * clampedDist;
    } else {
      stick.knobX = stick.originX;
      stick.knobY = stick.originY;
    }

    const normMag = stick.radius > 0 ? clampedDist / stick.radius : 0;
    if (normMag <= STICK_DEADZONE || dist <= 1e-4) {
      stick.dx = 0;
      stick.dy = 0;
      stick.magnitude = 0;
      return;
    }

    const rescaled = Math.min(
      1,
      (normMag - STICK_DEADZONE) / (1 - STICK_DEADZONE),
    );
    stick.dx = (rawDx / dist) * rescaled;
    stick.dy = (rawDy / dist) * rescaled;
    stick.magnitude = rescaled;
  }

  private endStickDrag(stick: ActiveStickState): void {
    stick.pointerId = null;
    stick.dx = 0;
    stick.dy = 0;
    stick.magnitude = 0;
    stick.knobX = stick.originX;
    stick.knobY = stick.originY;
  }

  private resetInputState(): void {
    this.endStickDrag(this.moveStick);
    this.endStickDrag(this.aimStick);
    this.heldActions.clear();
    this.edgeActions.clear();
    this.actionPointerIds.clear();
    for (const btn of this.buttonEls.values()) {
      btn.setAttribute('data-pressed', 'false');
    }
  }

  private repositionIdleSticks(): void {
    const vw = this.getViewportWidth();
    const vh = this.getViewportHeight();
    const isNarrowPortrait = vw <= 640 && vh > vw;
    const isShortLandscape = vh <= 500;

    const radius = isNarrowPortrait
      ? Math.max(40, Math.min(52, Math.round(vw * 0.115)))
      : isShortLandscape
        ? Math.max(38, Math.min(48, Math.round(vh * 0.115)))
        : Math.max(48, Math.min(68, Math.round(Math.min(vw, vh) * 0.1)));

    this.moveStick.radius = radius;
    this.aimStick.radius = radius;

    if (this.moveStick.pointerId === null) {
      // Positioned cleanly above bottom-left HUD power medallions so zero HUD elements collide
      if (isNarrowPortrait) {
        this.moveStick.originX = radius + 20;
        this.moveStick.originY = Math.round(vh - radius - 166);
      } else if (isShortLandscape) {
        this.moveStick.originX = Math.max(radius + 22, Math.round(vw * 0.12));
        this.moveStick.originY = Math.round(vh - radius - 96);
      } else {
        this.moveStick.originX = Math.max(radius + 32, Math.round(vw * 0.11));
        this.moveStick.originY = Math.round(vh - radius - 122);
      }
      this.moveStick.knobX = this.moveStick.originX;
      this.moveStick.knobY = this.moveStick.originY;
    }
    if (this.aimStick.pointerId === null) {
      if (isNarrowPortrait) {
        this.aimStick.originX = vw - radius - 20;
        this.aimStick.originY = Math.round(vh - radius - 166);
      } else if (isShortLandscape) {
        this.aimStick.originX = Math.min(vw - radius - 132, Math.round(vw * 0.77));
        this.aimStick.originY = Math.round(vh - radius - 92);
      } else {
        this.aimStick.originX = Math.min(vw - radius - 150, Math.round(vw * 0.78));
        this.aimStick.originY = Math.round(vh - radius - 116);
      }
      this.aimStick.knobX = this.aimStick.originX;
      this.aimStick.knobY = this.aimStick.originY;
    }
    this.renderStickVisuals();
  }

  private syncContainerVisibility(): void {
    if (!this.rootEl) return;
    const visible = this.touchActive && this.gameplayActive;
    if (visible) {
      this.rootEl.setAttribute('data-touch-active', 'true');
      this.rootEl.setAttribute('aria-hidden', 'false');
      this.rootEl.style.display = 'block';
      this.rootEl.style.opacity = '1';
      this.rootEl.style.visibility = 'visible';
      this.rootEl.style.pointerEvents = 'none';
    } else {
      this.rootEl.setAttribute('data-touch-active', 'false');
      this.rootEl.setAttribute('aria-hidden', 'true');
      this.rootEl.style.display = 'none';
      this.rootEl.style.opacity = '0';
      this.rootEl.style.visibility = 'hidden';
      this.rootEl.style.pointerEvents = 'none';
    }
  }

  private renderStickVisuals(): void {
    this.applyStickDom(this.moveStick, this.moveRingEl, this.moveKnobEl, false);
    this.applyStickDom(
      this.aimStick,
      this.aimRingEl,
      this.aimKnobEl,
      this.aimStick.pointerId !== null &&
        this.aimStick.magnitude >= AIM_DRAG_FIRE_THRESHOLD,
    );
  }

  private applyStickDom(
    stick: ActiveStickState,
    ring: HTMLDivElement | null,
    knob: HTMLDivElement | null,
    firing: boolean,
  ): void {
    if (!ring || !knob) return;
    const diameter = stick.radius * 2;
    const idle = stick.pointerId === null;
    ring.style.width = `${diameter}px`;
    ring.style.height = `${diameter}px`;
    ring.style.left = `${stick.originX}px`;
    ring.style.top = `${stick.originY}px`;
    ring.setAttribute('data-idle', idle ? 'true' : 'false');

    knob.style.left = `${stick.knobX}px`;
    knob.style.top = `${stick.knobY}px`;
    knob.setAttribute('data-idle', idle ? 'true' : 'false');
    knob.setAttribute('data-firing', firing ? 'true' : 'false');
  }

  private toStickVisual(stick: ActiveStickState): TouchStickVisual {
    return {
      active: stick.pointerId !== null,
      originX: stick.originX,
      originY: stick.originY,
      knobX: stick.knobX,
      knobY: stick.knobY,
      radius: stick.radius,
    };
  }

  private injectStylesOnce(): void {
    if (typeof document === 'undefined') return;
    if (document.getElementById(TOUCH_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = TOUCH_STYLE_ID;
    style.textContent = TOUCH_OVERLAY_CSS;
    document.head.appendChild(style);
  }

  private getViewportWidth(): number {
    return typeof window !== 'undefined' ? window.innerWidth : 1280;
  }

  private getViewportHeight(): number {
    return typeof window !== 'undefined' ? window.innerHeight : 720;
  }

  private now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }
}
