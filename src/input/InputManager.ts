import {
  createNeutralInputFrame,
  type ControlModeType,
  type GameOptions,
  type GamepadCalibrationReport,
  type InputDeviceKind,
  type InputFrame,
  type MenuNavAction,
  type RumbleSpec,
  type SimEvent,
  type TouchOverlayState,
  type Vec2,
} from '../contracts';
import {
  KeyboardMouseDriver,
  type ClientToWorldFn,
} from './KeyboardMouseDriver';
import { GamepadDriver, type GamepadDriverOptions } from './GamepadDriver';
import { TouchOverlayController } from './TouchOverlayController';

export interface InputManagerOptions {
  /** Initial control mode (default 'Manual') */
  controlMode?: ControlModeType;
  /** Optional custom `clientToWorld` projection injected from renderer */
  clientToWorld?: ClientToWorldFn;
  /** Optional gamepad provider override for headless unit testing */
  getGamepads?: GamepadDriverOptions['getGamepads'];
}

export type DeviceChangeListener = (device: InputDeviceKind) => void;

const RUMBLE_PRESETS = {
  fireNormal: { durationMs: 28, strongMagnitude: 0.05, weakMagnitude: 0.14 },
  fireSupershot: { durationMs: 90, strongMagnitude: 0.35, weakMagnitude: 0.55 },
  firePrimordial: { durationMs: 135, strongMagnitude: 0.62, weakMagnitude: 0.42 },
  fireBurst: { durationMs: 120, strongMagnitude: 0.5, weakMagnitude: 0.6 },
  dash: { durationMs: 65, strongMagnitude: 0.2, weakMagnitude: 0.38 },
  playerDamaged: { durationMs: 240, strongMagnitude: 0.85, weakMagnitude: 0.65 },
  enemyKilled: { durationMs: 75, strongMagnitude: 0.28, weakMagnitude: 0.35 },
  bossPhase: { durationMs: 280, strongMagnitude: 0.72, weakMagnitude: 0.55 },
  bossDefeated: { durationMs: 520, strongMagnitude: 0.95, weakMagnitude: 0.8 },
  majorPickup: { durationMs: 115, strongMagnitude: 0.25, weakMagnitude: 0.48 },
} as const satisfies Record<string, RumbleSpec>;

/**
 * Unified input coordinator combining Keyboard & Mouse, calibrated Gamepad,
 * and strictly touch-activated TouchOverlay into an immutable per-frame `InputFrame`.
 */
export class InputManager {
  readonly keyboardMouse: KeyboardMouseDriver;
  readonly gamepad: GamepadDriver;
  readonly touch: TouchOverlayController;

  private activeDevice: InputDeviceKind = 'keyboard_mouse';
  private controlMode: ControlModeType;
  private lastAimX = 1;
  private lastAimY = 0;
  private lastFireRumbleMs = 0;
  private readonly deviceListeners = new Set<DeviceChangeListener>();

  constructor(options: InputManagerOptions = {}) {
    this.controlMode = options.controlMode ?? 'Manual';

    this.touch = new TouchOverlayController({
      onTouchActivated: (nowMs, clientX, clientY) => {
        this.keyboardMouse.noteNativeTouch(nowMs, clientX, clientY);
        this.setActiveDevice('touch');
      },
      onTouchStateChange: (active) => {
        if (active) {
          this.setActiveDevice('touch');
        }
      },
    });

    this.keyboardMouse = new KeyboardMouseDriver({
      clientToWorld: options.clientToWorld,
      onRealInput: () => {
        // Any real keyboard or mouse input immediately hides the touch overlay
        this.touch.deactivateFromExternalInput();
        this.setActiveDevice('keyboard_mouse');
      },
    });

    this.gamepad = new GamepadDriver({
      getGamepads: options.getGamepads,
      onRealInput: (deviceKind) => {
        // Any real gamepad input immediately hides the touch overlay
        this.touch.deactivateFromExternalInput();
        this.setActiveDevice(deviceKind);
      },
    });
  }

  /** Attach all DOM/browser input listeners and mount the hidden touch overlay into `container`. */
  mount(container?: HTMLElement | null, canvas?: HTMLElement | null): void {
    this.keyboardMouse.mount(canvas);
    this.gamepad.mount();
    if (container) {
      this.touch.mount(container);
    }
  }

  dispose(): void {
    this.keyboardMouse.dispose();
    this.gamepad.dispose();
    this.touch.dispose();
    this.deviceListeners.clear();
  }

  /** Inject renderer `screenToWorld(clientX, clientY)` so mouse aiming stays accurate on any resize/DPI. */
  setClientToWorld(fn: ClientToWorldFn): void {
    this.keyboardMouse.setClientToWorld(fn);
  }

  /** Pause gameplay key/mouse capture while OptionsScreen listens for a custom keybind. */
  setSuspendedForRebind(suspended: boolean): void {
    this.keyboardMouse.setSuspendedForRebind(suspended);
  }

  setControlMode(mode: ControlModeType): void {
    this.controlMode = mode;
  }

  getControlMode(): ControlModeType {
    return this.controlMode;
  }

  getActiveDevice(): InputDeviceKind {
    return this.activeDevice;
  }

  isTouchActive(): boolean {
    return this.touch.isTouchActive();
  }

  getTouchOverlayState(): TouchOverlayState {
    return this.touch.getState();
  }

  /** Gate C QA hook to force-enable or disable touch controls cleanly. */
  setSyntheticTouch(active: boolean): void {
    this.touch.setSyntheticTouch(active);
    if (active) {
      this.setActiveDevice('touch');
    } else if (this.activeDevice === 'touch') {
      this.setActiveDevice('keyboard_mouse');
    }
  }

  /** Automatically hides the touch overlay whenever modals (Options/Title/Inventory/Shop/Pause) are open. */
  setGameplayActive(active: boolean): void {
    this.touch.setGameplayActive(active);
  }

  getGamepadCalibrations(): readonly GamepadCalibrationReport[] {
    return this.gamepad.getCalibrations();
  }

  onDeviceChange(listener: DeviceChangeListener): () => void {
    this.deviceListeners.add(listener);
    return () => {
      this.deviceListeners.delete(listener);
    };
  }

  /** Play a calibrated dual-motor rumble pulse safely when enabled. */
  playRumble(spec: RumbleSpec, enabled: boolean): void {
    this.gamepad.playRumble(spec, enabled);
  }

  /** Consume `SimEvent[]` drained after fixed simulation steps and emit appropriate haptic rumble. */
  consumeRumbleEvents(
    events: readonly SimEvent[],
    options: Pick<GameOptions, 'rumble'>,
  ): void {
    if (!options.rumble || events.length === 0) return;

    const nowMs =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    let strongest: RumbleSpec | null = null;

    const consider = (spec: RumbleSpec): void => {
      if (
        !strongest ||
        spec.strongMagnitude + spec.weakMagnitude >
          strongest.strongMagnitude + strongest.weakMagnitude
      ) {
        strongest = spec;
      }
    };

    for (const ev of events) {
      switch (ev.type) {
        case 'rumble':
          consider(ev.spec);
          break;
        case 'player_damaged':
          consider(RUMBLE_PRESETS.playerDamaged);
          break;
        case 'boss_defeated':
          consider(RUMBLE_PRESETS.bossDefeated);
          break;
        case 'boss_started':
        case 'boss_phase_changed':
          consider(RUMBLE_PRESETS.bossPhase);
          break;
        case 'player_dashed':
          consider(RUMBLE_PRESETS.dash);
          break;
        case 'enemy_killed':
          consider(RUMBLE_PRESETS.enemyKilled);
          break;
        case 'pickup_collected':
          if (
            ev.kind === 'Skill' ||
            ev.kind === 'Power' ||
            ev.kind === 'Module' ||
            ev.kind === 'BulletNumber' ||
            ev.kind === 'HpShard' ||
            ev.kind === 'EnergyCore'
          ) {
            consider(RUMBLE_PRESETS.majorPickup);
          }
          break;
        case 'player_fired':
          if (ev.emission === 'PlayerEmissionSuper') {
            consider(RUMBLE_PRESETS.fireSupershot);
          } else if (ev.emission === 'PlayerPrimordial') {
            consider(RUMBLE_PRESETS.firePrimordial);
          } else if (ev.emission === 'PlayerBurst') {
            consider(RUMBLE_PRESETS.fireBurst);
          } else if (nowMs - this.lastFireRumbleMs >= 95) {
            this.lastFireRumbleMs = nowMs;
            consider(RUMBLE_PRESETS.fireNormal);
          }
          break;
        default:
          break;
      }
    }

    if (strongest) {
      this.gamepad.playRumble(strongest, true);
    }
  }

  /**
   * Poll Keyboard/Mouse, calibrated Gamepad, and Touch Overlay into a complete `InputFrame`.
   */
  poll(
    nowMs: number,
    options?: Pick<GameOptions, 'keybinds' | 'controlMode'>,
    playerWorldPos?: Vec2,
  ): InputFrame {
    if (options?.controlMode) {
      this.controlMode = options.controlMode;
    }

    const kb = this.keyboardMouse.poll(nowMs, options?.keybinds, playerWorldPos);
    const pad = this.gamepad.poll(nowMs);
    const touch = this.touch.poll(nowMs);

    // Reconcile active device from live poll activity as well (covers programmatic injections)
    if (pad.hadActivity) {
      this.touch.deactivateFromExternalInput();
      this.setActiveDevice(pad.deviceKind);
    } else if (kb.hadActivity) {
      this.touch.deactivateFromExternalInput();
      this.setActiveDevice('keyboard_mouse');
    } else if (touch.touchActive && touch.hadActivity) {
      this.setActiveDevice('touch');
    }

    const touchActive = this.touch.isTouchActive();
    const frame = createNeutralInputFrame(this.activeDevice);
    frame.touchActive = touchActive;

    // Movement vector priority: active moving source wins cleanly
    const kbMoveMag = Math.hypot(kb.moveX, kb.moveY);
    const padMoveMag = Math.hypot(pad.moveX, pad.moveY);
    const touchMoveMag = touchActive ? Math.hypot(touch.moveX, touch.moveY) : 0;

    if (touchMoveMag > 0.01 && this.activeDevice === 'touch') {
      frame.moveX = touch.moveX;
      frame.moveY = touch.moveY;
    } else if (padMoveMag > 0.01 && (padMoveMag >= kbMoveMag || this.isGamepadDevice(this.activeDevice))) {
      frame.moveX = pad.moveX;
      frame.moveY = pad.moveY;
    } else if (kbMoveMag > 0.01) {
      frame.moveX = kb.moveX;
      frame.moveY = kb.moveY;
    } else if (touchMoveMag > 0.01) {
      frame.moveX = touch.moveX;
      frame.moveY = touch.moveY;
    }

    // Aim vector & pointer state
    if (touchActive && touch.hasAimInput) {
      frame.aimX = touch.aimX;
      frame.aimY = touch.aimY;
      frame.aimUsingPointer = false;
      this.lastAimX = frame.aimX;
      this.lastAimY = frame.aimY;
    } else if (pad.hasAimInput) {
      frame.aimX = pad.aimX;
      frame.aimY = pad.aimY;
      frame.aimUsingPointer = false;
      this.lastAimX = frame.aimX;
      this.lastAimY = frame.aimY;
    } else if (this.activeDevice === 'keyboard_mouse' && kb.aimUsingPointer) {
      frame.aimUsingPointer = true;
      frame.pointerWorldX = kb.pointerWorldX;
      frame.pointerWorldY = kb.pointerWorldY;
      frame.aimX = kb.aimX;
      frame.aimY = kb.aimY;
      if (Math.hypot(kb.aimX, kb.aimY) > 1e-4) {
        this.lastAimX = kb.aimX;
        this.lastAimY = kb.aimY;
      }
    } else if (Math.hypot(frame.moveX, frame.moveY) > 0.15) {
      // Twin-stick / AutoFire fallback: face movement heading when right stick is idle
      const mLen = Math.hypot(frame.moveX, frame.moveY);
      frame.aimX = frame.moveX / mLen;
      frame.aimY = frame.moveY / mLen;
      frame.aimUsingPointer = false;
      this.lastAimX = frame.aimX;
      this.lastAimY = frame.aimY;
    } else {
      frame.aimX = this.lastAimX;
      frame.aimY = this.lastAimY;
      frame.aimUsingPointer = false;
    }

    // Actions (merged cleanly across all active drivers)
    frame.fireHeld =
      kb.fireHeld ||
      pad.fireHeld ||
      (touchActive && touch.fireHeld);
    frame.supershotHeld =
      kb.supershotHeld ||
      pad.supershotHeld ||
      (touchActive && touch.supershotHeld);
    frame.dashPressed =
      kb.dashPressed ||
      pad.dashPressed ||
      (touchActive && touch.dashPressed);
    frame.boostHeld =
      kb.boostHeld ||
      pad.boostHeld ||
      (touchActive && touch.boostHeld);
    frame.slowMoveHeld = kb.slowMoveHeld || pad.slowMoveHeld;

    frame.powerBombPressed =
      kb.powerBombPressed ||
      pad.powerBombPressed ||
      (touchActive && touch.powerBombPressed);
    frame.powerSlowPressed =
      kb.powerSlowPressed ||
      pad.powerSlowPressed ||
      (touchActive && touch.powerSlowPressed);
    frame.powerAllyPressed =
      kb.powerAllyPressed ||
      pad.powerAllyPressed ||
      (touchActive && touch.powerAllyPressed);
    frame.teleportHold = kb.teleportHold || pad.teleportHold;
    frame.interactPressed =
      kb.interactPressed ||
      pad.interactPressed ||
      (touchActive && touch.interactPressed);

    frame.pausePressed =
      kb.pausePressed ||
      pad.pausePressed ||
      (touchActive && touch.pausePressed);
    frame.mapPressed =
      kb.mapPressed ||
      pad.mapPressed ||
      (touchActive && touch.mapPressed);
    frame.upgradesPressed =
      kb.upgradesPressed ||
      pad.upgradesPressed ||
      (touchActive && touch.upgradesPressed);

    // Menu navigation merges gamepad and keyboard cleanly
    const nav: MenuNavAction | null = pad.menuNav ?? kb.menuNav ?? null;
    frame.menuNav = nav;

    return frame;
  }

  private isGamepadDevice(device: InputDeviceKind): boolean {
    return (
      device === 'xbox' ||
      device === 'playstation' ||
      device === 'switch' ||
      device === 'gamepad_generic'
    );
  }

  private setActiveDevice(next: InputDeviceKind): void {
    if (this.activeDevice === next) return;
    this.activeDevice = next;
    for (const listener of this.deviceListeners) {
      listener(next);
    }
  }
}
