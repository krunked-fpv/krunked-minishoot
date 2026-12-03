import type {
  AxisBaselineState,
  GamepadCalibrationReport,
  InputDeviceKind,
} from '../contracts';

export interface CalibratorConfig {
  /** Radial inner deadzone for 2D analog sticks (default 0.15) */
  readonly stickDeadzone: number;
  /** Radial outer saturation limit for 2D analog sticks (default 0.95) */
  readonly stickOuterDeadzone: number;
  /** Linear deadzone for normalized analog triggers (default 0.12) */
  readonly triggerDeadzone: number;
  /** Number of stable resting frames used to refine resting baselines (default 8) */
  readonly maxCalibrationSamples: number;
  /** Maximum deviation from initial sample considered still at rest (default 0.08) */
  readonly stabilityThreshold: number;
}

export const DEFAULT_CALIBRATOR_CONFIG: CalibratorConfig = {
  stickDeadzone: 0.15,
  stickOuterDeadzone: 0.95,
  triggerDeadzone: 0.12,
  maxCalibrationSamples: 8,
  stabilityThreshold: 0.08,
};

export interface CalibratedStick {
  readonly x: number;
  readonly y: number;
  readonly magnitude: number;
}

interface MutableAxisBaseline {
  axisIndex: number;
  restValue: number;
  isTriggerAxis: boolean;
  calibrated: boolean;
  sampleCount: number;
  locked: boolean;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

/**
 * Pure helper computing calibrated normalized trigger output in [0, 1].
 *
 * Handles DirectInput / Tesla / Xbox triggers resting at -1.0 (as well as 0.0 or +1.0):
 * - When `rest < -0.5`: `normalized = clamp((raw - rest) / (1 - rest), 0, 1)`
 * - When `rest > 0.5`:  `normalized = clamp((rest - raw) / (rest + 1), 0, 1)`
 * - Otherwise:          `normalized = clamp(raw - rest, 0, 1)`
 *
 * Applies `deadzone` (default 0.12) with smooth rescaling to [0, 1].
 */
export function normalizeTriggerValue(
  raw: number,
  rest: number,
  deadzone = DEFAULT_CALIBRATOR_CONFIG.triggerDeadzone,
): number {
  if (!Number.isFinite(raw)) return 0;
  const safeRest = Number.isFinite(rest) ? clamp(rest, -1, 1) : 0;

  let normalized: number;
  if (safeRest < -0.5) {
    const denom = 1 - safeRest;
    normalized = denom > 1e-4 ? clamp((raw - safeRest) / denom, 0, 1) : 0;
  } else if (safeRest > 0.5) {
    const denom = safeRest + 1;
    normalized = denom > 1e-4 ? clamp((safeRest - raw) / denom, 0, 1) : 0;
  } else {
    normalized = clamp(raw - safeRest, 0, 1);
  }

  const dz = clamp(deadzone, 0, 0.95);
  if (normalized <= dz) {
    return 0;
  }
  return clamp((normalized - dz) / (1 - dz), 0, 1);
}

/**
 * Pure 2D circular radial deadzone with smooth inner/outer rescaling.
 */
export function applyRadialDeadzone(
  dx: number,
  dy: number,
  innerDeadzone = DEFAULT_CALIBRATOR_CONFIG.stickDeadzone,
  outerDeadzone = DEFAULT_CALIBRATOR_CONFIG.stickOuterDeadzone,
): CalibratedStick {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
    return { x: 0, y: 0, magnitude: 0 };
  }
  const mag = Math.hypot(dx, dy);
  const inner = clamp(innerDeadzone, 0, 0.9);
  const outer = Math.max(inner + 0.05, clamp(outerDeadzone, 0.1, 1));
  if (mag <= inner || mag <= 1e-6) {
    return { x: 0, y: 0, magnitude: 0 };
  }
  const rescaled = clamp((mag - inner) / (outer - inner), 0, 1);
  const invMag = 1 / mag;
  return {
    x: dx * invMag * rescaled,
    y: dy * invMag * rescaled,
    magnitude: rescaled,
  };
}

/**
 * Pure, DOM-free gamepad axis baseline calibrator.
 *
 * Samples resting axis positions on gamepad connect and initial frames so triggers
 * idling at -1.0 (Tesla USB/BT, DirectInput, Linux/Chromium Xbox pads) NEVER
 * phantom-fire Boost or Supershot, and sticks with slight center drift never pull.
 */
export class AxisBaselineCalibrator {
  private readonly config: CalibratorConfig;
  private readonly axes: Map<number, MutableAxisBaseline> = new Map();
  private readonly explicitTriggerAxes: Set<number> = new Set();

  constructor(
    config: Partial<CalibratorConfig> = {},
    initialAxes?: readonly number[],
  ) {
    this.config = {
      ...DEFAULT_CALIBRATOR_CONFIG,
      ...config,
    };
    if (initialAxes && initialAxes.length > 0) {
      this.sample(initialAxes);
    }
  }

  /** Explicitly mark an axis index as an analog trigger axis. */
  markTriggerAxis(axisIndex: number): void {
    this.explicitTriggerAxes.add(axisIndex);
    const existing = this.axes.get(axisIndex);
    if (existing) {
      existing.isTriggerAxis = true;
    }
  }

  /** Clear all calibration baselines (e.g., on gamepad reconnect). */
  reset(): void {
    this.axes.clear();
  }

  /**
   * Sample a full raw axes array from `Gamepad.axes`.
   * Establishes immediate resting baseline on the very first call (zero phantom fire on frame 1),
   * then refines resting drift across the first `maxCalibrationSamples` stable frames.
   */
  sample(rawAxes: readonly number[]): void {
    for (let i = 0; i < rawAxes.length; i++) {
      const raw = Number.isFinite(rawAxes[i]) ? clamp(rawAxes[i], -1, 1) : 0;
      const existing = this.axes.get(i);

      if (!existing) {
        const isTrigger =
          this.explicitTriggerAxes.has(i) ||
          raw < -0.5 ||
          raw > 0.5 ||
          (i >= 4 && Math.abs(raw) > 0.35);

        this.axes.set(i, {
          axisIndex: i,
          restValue: raw,
          isTriggerAxis: isTrigger,
          calibrated: true,
          sampleCount: 1,
          locked: false,
        });
        continue;
      }

      if (existing.locked || existing.sampleCount >= this.config.maxCalibrationSamples) {
        continue;
      }

      // If the player moves an axis away from rest during calibration, lock the resting baseline
      if (Math.abs(raw - existing.restValue) > this.config.stabilityThreshold) {
        existing.locked = true;
        continue;
      }

      const nextCount = existing.sampleCount + 1;
      existing.restValue =
        (existing.restValue * existing.sampleCount + raw) / nextCount;
      existing.sampleCount = nextCount;

      if (
        this.explicitTriggerAxes.has(i) ||
        existing.restValue < -0.5 ||
        existing.restValue > 0.5
      ) {
        existing.isTriggerAxis = true;
      }
    }
  }

  /** Whether at least one axis baseline has been sampled. */
  isCalibrated(): boolean {
    if (this.axes.size === 0) return false;
    for (const axis of this.axes.values()) {
      if (!axis.calibrated) return false;
    }
    return true;
  }

  /** Read the stored resting baseline for an axis (defaults to 0 if unseen). */
  getRestValue(axisIndex: number): number {
    return this.axes.get(axisIndex)?.restValue ?? 0;
  }

  /** Whether an axis was identified as a resting trigger axis (e.g., resting at -1.0). */
  isTriggerAxis(axisIndex: number): boolean {
    return (
      this.explicitTriggerAxes.has(axisIndex) ||
      (this.axes.get(axisIndex)?.isTriggerAxis ?? false)
    );
  }

  /**
   * Read a calibrated analog trigger axis value in [0, 1] with deadzone applied.
   * Automatically initializes the baseline if the axis has never been sampled yet.
   */
  getTrigger(axisIndex: number, rawValue: number): number {
    const safeRaw = Number.isFinite(rawValue) ? clamp(rawValue, -1, 1) : 0;
    let baseline = this.axes.get(axisIndex);
    if (!baseline) {
      baseline = {
        axisIndex,
        restValue: safeRaw < -0.5 || safeRaw > 0.5 ? safeRaw : 0,
        isTriggerAxis: true,
        calibrated: true,
        sampleCount: 1,
        locked: false,
      };
      this.axes.set(axisIndex, baseline);
    }
    return normalizeTriggerValue(
      safeRaw,
      baseline.restValue,
      this.config.triggerDeadzone,
    );
  }

  /** Alias for `getTrigger` for ergonomic API usage. */
  readTrigger(axisIndex: number, rawValue: number): number {
    return this.getTrigger(axisIndex, rawValue);
  }

  /**
   * Read a calibrated 2D analog stick pair with resting offset subtraction
   * and circular radial deadzone rescaling.
   */
  getStick(
    xAxisIndex: number,
    yAxisIndex: number,
    rawX: number,
    rawY: number,
  ): CalibratedStick {
    const restX = this.getStickRestOffset(xAxisIndex);
    const restY = this.getStickRestOffset(yAxisIndex);
    const safeX = Number.isFinite(rawX) ? clamp(rawX, -1, 1) : 0;
    const safeY = Number.isFinite(rawY) ? clamp(rawY, -1, 1) : 0;

    // Rescale remaining range gently so hitting physical edge still reaches 1.0
    const dx = this.normalizeStickComponent(safeX, restX);
    const dy = this.normalizeStickComponent(safeY, restY);

    return applyRadialDeadzone(
      dx,
      dy,
      this.config.stickDeadzone,
      this.config.stickOuterDeadzone,
    );
  }

  /** Alias for `getStick` for ergonomic API usage. */
  readStick(
    xAxisIndex: number,
    yAxisIndex: number,
    rawX: number,
    rawY: number,
  ): CalibratedStick {
    return this.getStick(xAxisIndex, yAxisIndex, rawX, rawY);
  }

  /** Read a single centered axis in [-1, 1] with linear deadzone. */
  getAxis(axisIndex: number, rawValue: number): number {
    const rest = this.getStickRestOffset(axisIndex);
    const safeRaw = Number.isFinite(rawValue) ? clamp(rawValue, -1, 1) : 0;
    const shifted = this.normalizeStickComponent(safeRaw, rest);
    const abs = Math.abs(shifted);
    const dz = this.config.stickDeadzone;
    if (abs <= dz) return 0;
    const rescaled = clamp((abs - dz) / (this.config.stickOuterDeadzone - dz), 0, 1);
    return shifted < 0 ? -rescaled : rescaled;
  }

  /** Snapshot of all calibrated axis states for diagnostics & DebugBridge. */
  getAxesState(): readonly AxisBaselineState[] {
    const ordered = Array.from(this.axes.values()).sort(
      (a, b) => a.axisIndex - b.axisIndex,
    );
    return ordered.map((a) => ({
      axisIndex: a.axisIndex,
      restValue: a.restValue,
      isTriggerAxis: a.isTriggerAxis,
      calibrated: a.calibrated,
      sampleCount: a.sampleCount,
    }));
  }

  /** Build a contract-compliant `GamepadCalibrationReport`. */
  getReport(
    gamepadId: string,
    deviceKind: InputDeviceKind,
  ): GamepadCalibrationReport {
    return {
      gamepadId,
      deviceKind,
      calibrated: this.isCalibrated(),
      axes: this.getAxesState(),
    };
  }

  private getStickRestOffset(axisIndex: number): number {
    const axis = this.axes.get(axisIndex);
    if (!axis || axis.isTriggerAxis) return 0;
    // Clamp stick center offset so a wildly stuck axis never inverts polarity
    return clamp(axis.restValue, -0.35, 0.35);
  }

  private normalizeStickComponent(raw: number, rest: number): number {
    const delta = raw - rest;
    if (delta >= 0) {
      const span = Math.max(0.2, 1 - rest);
      return clamp(delta / span, 0, 1);
    }
    const span = Math.max(0.2, 1 + rest);
    return clamp(delta / span, -1, 0);
  }
}
