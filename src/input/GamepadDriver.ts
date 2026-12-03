import type {
  GamepadCalibrationReport,
  InputDeviceKind,
  MenuNavAction,
  RumbleSpec,
} from '../contracts';
import { AxisBaselineCalibrator } from './AxisBaselineCalibrator';

export interface GamepadAnalogSnapshot {
  readonly connected: boolean;
  readonly deviceKind: InputDeviceKind;
  /** Calibrated left stick X in [-1, 1] (+right) */
  readonly stickX: number;
  /** Calibrated left stick Y in [-1, 1] (+down, screen space) */
  readonly stickY: number;
  /** Calibrated left trigger magnitude in [0, 1] (zero at rest even on -1.0 axes) */
  readonly leftTrigger: number;
  /** Calibrated right trigger magnitude in [0, 1] (zero at rest even on -1.0 axes) */
  readonly rightTrigger: number;
  /** True when any D-Pad directional button is currently held */
  readonly dpadHeld: boolean;
  readonly timestampMs: number;
}

const NEUTRAL_ANALOG_SNAPSHOT: GamepadAnalogSnapshot = {
  connected: false,
  deviceKind: 'gamepad_generic',
  stickX: 0,
  stickY: 0,
  leftTrigger: 0,
  rightTrigger: 0,
  dpadHeld: false,
  timestampMs: 0,
};

let latestGamepadAnalogSnapshot: GamepadAnalogSnapshot = NEUTRAL_ANALOG_SNAPSHOT;

/**
 * Read-only access to the latest calibrated gamepad stick & trigger snapshot.
 * Used by interactive overlays (such as the zoomable World Map) for smooth Left-Stick pan
 * and LT/RT zoom without ever bypassing `AxisBaselineCalibrator`.
 */
export function getLatestGamepadAnalogSnapshot(): GamepadAnalogSnapshot {
  return latestGamepadAnalogSnapshot;
}

export interface GamepadPollResult {
  readonly connected: boolean;
  readonly deviceKind: InputDeviceKind;
  readonly moveX: number;
  readonly moveY: number;
  readonly aimX: number;
  readonly aimY: number;
  readonly hasAimInput: boolean;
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

export interface GamepadDriverOptions {
  /** Called immediately when any meaningful gamepad button/stick/trigger input occurs */
  onRealInput?: (deviceKind: InputDeviceKind) => void;
  /** Initial repeat delay for D-pad / Left-Stick menu navigation (default 320ms) */
  menuRepeatDelayMs?: number;
  /** Steady repeat interval for D-pad / Left-Stick menu navigation (default 110ms) */
  menuRepeatIntervalMs?: number;
  /** Custom gamepad provider for headless unit testing */
  getGamepads?: () => readonly (Gamepad | null)[];
}

interface VibrationActuatorLike {
  playEffect?: (
    type: string,
    params: {
      startDelay?: number;
      duration: number;
      weakMagnitude: number;
      strongMagnitude: number;
    },
  ) => Promise<string> | void;
}

interface TrackedGamepad {
  index: number;
  id: string;
  deviceKind: InputDeviceKind;
  calibrator: AxisBaselineCalibrator;
  prevButtons: boolean[];
  prevLeftTriggerActive: boolean;
  prevRightTriggerActive: boolean;
}

const MENU_REPEAT_DELAY_MS = 320;
const MENU_REPEAT_INTERVAL_MS = 110;
const MENU_STICK_THRESHOLD = 0.52;
const TRIGGER_PRESS_THRESHOLD = 0.22;

/**
 * Pure controller-family detector mapping `Gamepad.id` strings to glyph families.
 * Recognizes Xbox/XInput, PlayStation DualSense/DS4, Nintendo Switch Pro/Joy-Con,
 * and generic/Tesla USB & Bluetooth HID gamepads.
 */
export function detectGamepadFamily(gamepadId: string): InputDeviceKind {
  const id = (gamepadId || '').toLowerCase();

  // Check explicit Xbox / XInput identifiers before generic "wireless controller"
  if (
    id.includes('xbox') ||
    id.includes('xinput') ||
    id.includes('microsoft') ||
    id.includes('045e') ||
    id.includes('360 controller') ||
    id.includes('one controller') ||
    id.includes('series x')
  ) {
    return 'xbox';
  }

  if (
    id.includes('nintendo') ||
    id.includes('switch') ||
    id.includes('joy-con') ||
    id.includes('pro controller') ||
    id.includes('057e')
  ) {
    return 'switch';
  }

  if (
    id.includes('dualsense') ||
    id.includes('dualshock') ||
    id.includes('playstation') ||
    id.includes('sony') ||
    id.includes('054c') ||
    id.includes('wireless controller')
  ) {
    return 'playstation';
  }

  return 'gamepad_generic';
}

function isButtonDown(pad: Gamepad, index: number): boolean {
  const btn = pad.buttons[index];
  if (!btn) return false;
  return btn.pressed || btn.value >= 0.5;
}

function getButtonAnalog(pad: Gamepad, index: number): number {
  const btn = pad.buttons[index];
  if (!btn) return 0;
  if (Number.isFinite(btn.value)) return btn.value;
  return btn.pressed ? 1 : 0;
}

/**
 * Full-featured Gamepad input driver:
 * - Per-pad `AxisBaselineCalibrator` handling resting -1.0 triggers (Tesla/Xbox/DirectInput)
 * - Auto-detection of Xbox, PlayStation, Switch, and Generic/Tesla families
 * - Twin-stick combat layout (Left Move, Right Aim+Fire, RT/R1 Fire, LT/L2 Boost,
 *   LB/L1/A Dash, RB/R1 Supershot, X/Y/B Powers & Interact, Start Pause, Select Map, Y/Upgrades)
 * - D-Pad + Left-Stick menu navigation with crisp repeat cadence
 * - Safe dual-motor rumble via `vibrationActuator.playEffect('dual-rumble', ...)`
 */
export class GamepadDriver {
  private readonly tracked = new Map<number, TrackedGamepad>();
  private primaryIndex: number | null = null;
  private lastDeviceKind: InputDeviceKind = 'gamepad_generic';
  private lastActivityMs = 0;

  // Menu navigation repeat state
  private heldMenuDir: 'up' | 'down' | 'left' | 'right' | null = null;
  private menuRepeatNextMs = 0;
  private readonly menuRepeatDelayMs: number;
  private readonly menuRepeatIntervalMs: number;

  private readonly onRealInput?: (deviceKind: InputDeviceKind) => void;
  private readonly getGamepadsFn: () => readonly (Gamepad | null)[];

  private targetWindow: Window | null = null;
  private readonly handleConnectedBound: (e: GamepadEvent) => void;
  private readonly handleDisconnectedBound: (e: GamepadEvent) => void;

  constructor(options: GamepadDriverOptions = {}) {
    this.onRealInput = options.onRealInput;
    this.menuRepeatDelayMs = options.menuRepeatDelayMs ?? MENU_REPEAT_DELAY_MS;
    this.menuRepeatIntervalMs =
      options.menuRepeatIntervalMs ?? MENU_REPEAT_INTERVAL_MS;
    this.getGamepadsFn =
      options.getGamepads ??
      (() => {
        if (
          typeof navigator === 'undefined' ||
          typeof navigator.getGamepads !== 'function'
        ) {
          return [];
        }
        try {
          return navigator.getGamepads() ?? [];
        } catch {
          return [];
        }
      });

    this.handleConnectedBound = this.onGamepadConnected.bind(this);
    this.handleDisconnectedBound = this.onGamepadDisconnected.bind(this);
  }

  mount(): void {
    if (typeof window === 'undefined') return;
    if (this.targetWindow) {
      this.dispose();
    }
    this.targetWindow = window;
    window.addEventListener('gamepadconnected', this.handleConnectedBound);
    window.addEventListener('gamepaddisconnected', this.handleDisconnectedBound);

    // Immediately sample any already-connected gamepads
    const pads = this.getGamepadsFn();
    for (const pad of pads) {
      if (pad && pad.connected) {
        this.ensureTracked(pad);
      }
    }
  }

  dispose(): void {
    if (this.targetWindow) {
      this.targetWindow.removeEventListener(
        'gamepadconnected',
        this.handleConnectedBound,
      );
      this.targetWindow.removeEventListener(
        'gamepaddisconnected',
        this.handleDisconnectedBound,
      );
    }
    this.targetWindow = null;
    this.tracked.clear();
    this.primaryIndex = null;
    this.heldMenuDir = null;
    latestGamepadAnalogSnapshot = NEUTRAL_ANALOG_SNAPSHOT;
  }

  /** Calibration reports for every currently connected gamepad. */
  getCalibrations(): readonly GamepadCalibrationReport[] {
    const reports: GamepadCalibrationReport[] = [];
    for (const entry of this.tracked.values()) {
      reports.push(entry.calibrator.getReport(entry.id, entry.deviceKind));
    }
    return reports;
  }

  /** Trigger dual-motor haptic vibration safely on the active gamepad. */
  playRumble(spec: RumbleSpec, enabled: boolean): void {
    if (!enabled) return;
    if (spec.durationMs <= 0) return;

    const pads = this.getGamepadsFn();
    const activePad = this.resolveActiveGamepad(pads);
    if (!activePad) return;

    const actuator = (
      activePad as Gamepad & { vibrationActuator?: VibrationActuatorLike }
    ).vibrationActuator;
    if (!actuator || typeof actuator.playEffect !== 'function') return;

    const strongMagnitude = Math.max(0, Math.min(1, spec.strongMagnitude));
    const weakMagnitude = Math.max(0, Math.min(1, spec.weakMagnitude));
    const duration = Math.max(10, Math.min(5000, Math.round(spec.durationMs)));

    try {
      const result = actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration,
        strongMagnitude,
        weakMagnitude,
      });
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          // Ignore browser focus/permission rejections safely
        });
      }
    } catch {
      // Ignore unsupported actuator implementations safely
    }
  }

  /** Poll connected gamepads, update calibration, and produce normalized input. */
  poll(nowMs: number): GamepadPollResult {
    const pads = this.getGamepadsFn();

    // Sync tracked gamepads & drop disconnected ones
    const activeIndices = new Set<number>();
    for (const pad of pads) {
      if (pad && pad.connected) {
        activeIndices.add(pad.index);
        this.ensureTracked(pad);
      }
    }
    for (const idx of Array.from(this.tracked.keys())) {
      if (!activeIndices.has(idx)) {
        this.tracked.delete(idx);
        if (this.primaryIndex === idx) {
          this.primaryIndex = null;
        }
      }
    }

    const pad = this.resolveActiveGamepad(pads);
    if (!pad) {
      this.heldMenuDir = null;
      latestGamepadAnalogSnapshot = NEUTRAL_ANALOG_SNAPSHOT;
      return this.emptyResult();
    }

    const entry = this.ensureTracked(pad);
    const axes = pad.axes ?? [];
    entry.calibrator.sample(axes);

    // Calibrated sticks (browser gamepad Y is +down, so negate Y for Y-up world space)
    const leftStick = entry.calibrator.getStick(0, 1, axes[0] ?? 0, axes[1] ?? 0);
    const rightStick =
      axes.length >= 4
        ? entry.calibrator.getStick(2, 3, axes[2] ?? 0, axes[3] ?? 0)
        : { x: 0, y: 0, magnitude: 0 };

    // D-Pad buttons (standard W3C indices 12..15)
    const dpadUp = isButtonDown(pad, 12);
    const dpadDown = isButtonDown(pad, 13);
    const dpadLeft = isButtonDown(pad, 14);
    const dpadRight = isButtonDown(pad, 15);

    // Movement combines Left Stick with D-Pad fallback (avoid -0)
    let moveX = leftStick.x || 0;
    let moveY = leftStick.y === 0 ? 0 : -leftStick.y;
    if (leftStick.magnitude <= 1e-3 && (dpadUp || dpadDown || dpadLeft || dpadRight)) {
      const dx = (dpadRight ? 1 : 0) - (dpadLeft ? 1 : 0);
      const dy = (dpadUp ? 1 : 0) - (dpadDown ? 1 : 0);
      const dMag = Math.hypot(dx, dy);
      if (dMag > 0) {
        moveX = dx / dMag;
        moveY = dy / dMag;
      }
    }

    // Twin-stick Aim (invert Y for Y-up world space)
    const hasAimInput = rightStick.magnitude > 0.05;
    let aimX = 1;
    let aimY = 0;
    if (hasAimInput) {
      const len = Math.hypot(rightStick.x, -rightStick.y);
      if (len > 1e-4) {
        aimX = (rightStick.x / len) || 0;
        aimY = (-rightStick.y / len) || 0;
      }
    }

    // Calibrated Triggers (handles BOTH standard buttons[6]/[7] AND raw trigger axes resting at -1.0!)
    const { leftTrigger, rightTrigger } = this.readCalibratedTriggers(pad, entry);
    const ltHeld = leftTrigger >= TRIGGER_PRESS_THRESHOLD;
    const rtHeld = rightTrigger >= TRIGGER_PRESS_THRESHOLD;

    latestGamepadAnalogSnapshot = {
      connected: true,
      deviceKind: entry.deviceKind,
      stickX: leftStick.x || 0,
      stickY: leftStick.y || 0,
      leftTrigger,
      rightTrigger,
      dpadHeld: dpadUp || dpadDown || dpadLeft || dpadRight,
      timestampMs: nowMs,
    };

    // Button states & rising edges
    const btnCount = Math.max(pad.buttons.length, 17);
    const currButtons: boolean[] = new Array(btnCount);
    const edgeButtons: boolean[] = new Array(btnCount);
    let anyButtonPressed = false;

    for (let i = 0; i < btnCount; i++) {
      const down = isButtonDown(pad, i);
      currButtons[i] = down;
      edgeButtons[i] = down && !entry.prevButtons[i];
      if (down) anyButtonPressed = true;
    }

    const ltEdge = ltHeld && !entry.prevLeftTriggerActive;
    const rtEdge = rtHeld && !entry.prevRightTriggerActive;

    // Gameplay mappings (ergonomic Minishoot twin-stick layout):
    // - Fire: Right Trigger (RT/R2) OR Right Stick deflection > 0.35 (twin-stick drag-to-fire)
    // - Supershot: Right Bumper (RB/R1)
    // - Boost: Left Trigger (LT/L2)
    // - Dash: Left Bumper (LB/L1) OR South Face Button (A / Cross)
    // - SlowMove: L3 (Left Stick Click, button 10)
    // - Powers: X/Square (2) = Bomb, Y/Triangle (3) = Slow, R3 (11) = Ally
    // - Interact: B/Circle (1) OR A/Cross (0)
    // - Teleport Hold: Hold D-Pad Down (or Select/View hold? Keep clean: button 8 tap = Map, button 9 = Pause, button 16/Home or L3+R3 or Back+Up)
    // - Pause: Start/Options (9)
    // - Map: Select/Back/View (8)
    // - Upgrades/Inventory: D-Pad Up or Select? Let's bind:
    //     button 9 = Pause, button 8 = Upgrades/Inventory, D-Pad Down = Map (in gameplay),
    //     D-Pad Left = Power Bomb, D-Pad Up = Power Slow, D-Pad Right = Power Ally (super accessible!),
    //     plus X(2) = Power Bomb, Y(3) = Power Slow, B(1) = Interact / Cancel, A(0) = Dash / Confirm!
    const fireHeld = rtHeld || rightStick.magnitude >= 0.35;
    const supershotHeld = currButtons[5]; // RB / R1
    const boostHeld = ltHeld; // LT / L2
    const dashPressed = edgeButtons[4] || edgeButtons[0]; // LB / L1 or A / Cross
    const slowMoveHeld = currButtons[10]; // L3

    const powerBombPressed = edgeButtons[2] || edgeButtons[14]; // X/Square or D-Pad Left
    const powerSlowPressed = edgeButtons[3] || edgeButtons[12]; // Y/Triangle or D-Pad Up
    const powerAllyPressed = edgeButtons[11] || edgeButtons[15]; // R3 or D-Pad Right
    const interactPressed = edgeButtons[1] || edgeButtons[0]; // B/Circle or A/Cross
    const teleportHold = currButtons[13]; // Hold D-Pad Down
    const mapPressed = edgeButtons[13]; // Tap D-Pad Down (or L3+Map in UI)
    const upgradesPressed = edgeButtons[8]; // Select / View / Share / Minus
    const pausePressed = edgeButtons[9]; // Start / Options / Plus

    // Menu navigation (D-Pad + Left Stick with repeat cadence, plus Face/Bumper edges)
    const menuNav = this.computeMenuNav(
      nowMs,
      leftStick.x,
      leftStick.y,
      dpadUp,
      dpadDown,
      dpadLeft,
      dpadRight,
      edgeButtons,
    );

    // Save previous state for next poll's edge detection
    entry.prevButtons = currButtons;
    entry.prevLeftTriggerActive = ltHeld;
    entry.prevRightTriggerActive = rtHeld;

    const hadActivity =
      anyButtonPressed ||
      ltHeld ||
      rtHeld ||
      ltEdge ||
      rtEdge ||
      leftStick.magnitude > 0.05 ||
      rightStick.magnitude > 0.05;

    if (hadActivity) {
      this.primaryIndex = pad.index;
      this.lastDeviceKind = entry.deviceKind;
      this.lastActivityMs = nowMs;
      this.onRealInput?.(entry.deviceKind);
    }

    return {
      connected: true,
      deviceKind: entry.deviceKind,
      moveX,
      moveY,
      aimX,
      aimY,
      hasAimInput,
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
   * Read calibrated Left & Right trigger magnitudes in [0, 1].
   * Safely handles:
   * - W3C standard `buttons[6]` (LT) & `buttons[7]` (RT)
   * - DirectInput / Linux / Tesla controllers exposing triggers on `axes[4]`/`axes[5]`
   *   or `axes[2]`/`axes[5]` resting at `-1.0`!
   * Note: We NEVER let an uncalibrated `-1.0` axis or ghost button phantom-fire!
   */
  private readCalibratedTriggers(
    pad: Gamepad,
    entry: TrackedGamepad,
  ): { leftTrigger: number; rightTrigger: number } {
    const axes = pad.axes ?? [];

    // Standard W3C buttons[6] & buttons[7]
    let ltBtn = getButtonAnalog(pad, 6);
    let rtBtn = getButtonAnalog(pad, 7);

    // Guard against buggy non-standard browsers reporting -1..1 on button.value
    if (ltBtn < 0) ltBtn = 0;
    if (rtBtn < 0) rtBtn = 0;

    // Apply deadzone to button analog values too
    const dz = 0.12;
    const ltFromBtn = ltBtn <= dz ? 0 : Math.min(1, (ltBtn - dz) / (1 - dz));
    const rtFromBtn = rtBtn <= dz ? 0 : Math.min(1, (rtBtn - dz) / (1 - dz));

    // Also inspect calibrated trigger axes (axes[4], axes[5], or any axis detected as trigger)
    let ltFromAxis = 0;
    let rtFromAxis = 0;

    if (axes.length >= 6 && (entry.calibrator.isTriggerAxis(4) || entry.calibrator.isTriggerAxis(5))) {
      ltFromAxis = entry.calibrator.getTrigger(4, axes[4] ?? -1);
      rtFromAxis = entry.calibrator.getTrigger(5, axes[5] ?? -1);
    } else if (axes.length >= 6 && pad.mapping !== 'standard') {
      // Non-standard DirectInput / Tesla pads commonly put LT/RT on axes 2/5 or 4/5
      if (entry.calibrator.isTriggerAxis(2) && entry.calibrator.isTriggerAxis(5)) {
        ltFromAxis = entry.calibrator.getTrigger(2, axes[2] ?? -1);
        rtFromAxis = entry.calibrator.getTrigger(5, axes[5] ?? -1);
      } else {
        ltFromAxis = entry.calibrator.getTrigger(4, axes[4] ?? 0);
        rtFromAxis = entry.calibrator.getTrigger(5, axes[5] ?? 0);
      }
    }

    return {
      leftTrigger: Math.max(ltFromBtn, ltFromAxis),
      rightTrigger: Math.max(rtFromBtn, rtFromAxis),
    };
  }

  private computeMenuNav(
    nowMs: number,
    stickX: number,
    stickY: number,
    dpadUp: boolean,
    dpadDown: boolean,
    dpadLeft: boolean,
    dpadRight: boolean,
    edgeButtons: boolean[],
  ): MenuNavAction | null {
    // Immediate face / bumper menu actions take precedence on edge
    if (edgeButtons[0]) return 'confirm';
    if (edgeButtons[1]) return 'cancel';
    if (edgeButtons[4]) return 'tabLeft';
    if (edgeButtons[5]) return 'tabRight';

    // Determine directional intent from D-Pad or Left Stick (stickY < 0 is UP in browser Gamepad API)
    let dir: 'up' | 'down' | 'left' | 'right' | null = null;
    if (dpadUp) dir = 'up';
    else if (dpadDown) dir = 'down';
    else if (dpadLeft) dir = 'left';
    else if (dpadRight) dir = 'right';
    else if (Math.abs(stickX) >= MENU_STICK_THRESHOLD || Math.abs(stickY) >= MENU_STICK_THRESHOLD) {
      if (Math.abs(stickY) >= Math.abs(stickX)) {
        dir = stickY < 0 ? 'up' : 'down';
      } else {
        dir = stickX < 0 ? 'left' : 'right';
      }
    }

    if (!dir) {
      this.heldMenuDir = null;
      return null;
    }

    if (dir !== this.heldMenuDir) {
      this.heldMenuDir = dir;
      this.menuRepeatNextMs = nowMs + this.menuRepeatDelayMs;
      return dir;
    }

    if (nowMs >= this.menuRepeatNextMs) {
      this.menuRepeatNextMs = nowMs + this.menuRepeatIntervalMs;
      return dir;
    }

    return null;
  }

  private ensureTracked(pad: Gamepad): TrackedGamepad {
    const existing = this.tracked.get(pad.index);
    if (existing && existing.id === pad.id) {
      return existing;
    }

    const deviceKind = detectGamepadFamily(pad.id);
    const calibrator = new AxisBaselineCalibrator({}, pad.axes ?? []);
    const created: TrackedGamepad = {
      index: pad.index,
      id: pad.id,
      deviceKind,
      calibrator,
      prevButtons: Array.from(pad.buttons, (b) => Boolean(b?.pressed || (b?.value ?? 0) >= 0.5)),
      prevLeftTriggerActive: false,
      prevRightTriggerActive: false,
    };
    this.tracked.set(pad.index, created);
    if (this.primaryIndex === null) {
      this.primaryIndex = pad.index;
      this.lastDeviceKind = deviceKind;
    }
    return created;
  }

  private resolveActiveGamepad(pads: readonly (Gamepad | null)[]): Gamepad | null {
    if (this.primaryIndex !== null) {
      const preferred = pads[this.primaryIndex];
      if (preferred && preferred.connected) {
        return preferred;
      }
    }
    for (const pad of pads) {
      if (pad && pad.connected) {
        this.primaryIndex = pad.index;
        return pad;
      }
    }
    return null;
  }

  private onGamepadConnected(e: GamepadEvent): void {
    if (e.gamepad) {
      this.ensureTracked(e.gamepad);
    }
  }

  private onGamepadDisconnected(e: GamepadEvent): void {
    if (e.gamepad) {
      this.tracked.delete(e.gamepad.index);
      if (this.primaryIndex === e.gamepad.index) {
        this.primaryIndex = null;
      }
    }
  }

  private emptyResult(): GamepadPollResult {
    return {
      connected: false,
      deviceKind: this.lastDeviceKind,
      moveX: 0,
      moveY: 0,
      aimX: 1,
      aimY: 0,
      hasAimInput: false,
      fireHeld: false,
      supershotHeld: false,
      dashPressed: false,
      boostHeld: false,
      slowMoveHeld: false,
      powerBombPressed: false,
      powerSlowPressed: false,
      powerAllyPressed: false,
      teleportHold: false,
      interactPressed: false,
      pausePressed: false,
      mapPressed: false,
      upgradesPressed: false,
      menuNav: null,
      hadActivity: false,
      lastActivityMs: this.lastActivityMs,
    };
  }
}
