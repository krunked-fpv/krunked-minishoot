import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYBINDS,
  SAVE_SCHEMA_VERSION,
  SAVE_SLOT_COUNT,
  createEmptySaveSlot,
} from '../src/contracts';
import {
  SaveManager,
  sanitizeGameOptions,
  sanitizeSaveRoot,
  type StorageLike,
} from '../src/app/SaveManager';
import {
  AxisBaselineCalibrator,
  applyRadialDeadzone,
  normalizeTriggerValue,
} from '../src/input/AxisBaselineCalibrator';
import { GamepadDriver, detectGamepadFamily } from '../src/input/GamepadDriver';
import { InputManager } from '../src/input/InputManager';
import { TouchOverlayController } from '../src/input/TouchOverlayController';
import { createInitialSimState } from '../src/sim';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

function createMockGamepad(opts: {
  id?: string;
  index?: number;
  mapping?: GamepadMappingType;
  axes?: number[];
  buttons?: Array<{ pressed?: boolean; value?: number }>;
}): Gamepad {
  const btnSpecs = opts.buttons ?? [];
  const buttons: GamepadButton[] = Array.from({ length: Math.max(17, btnSpecs.length) }, (_, i) => {
    const spec = btnSpecs[i];
    return {
      pressed: Boolean(spec?.pressed),
      touched: Boolean(spec?.pressed || (spec?.value ?? 0) > 0),
      value: spec?.value ?? (spec?.pressed ? 1 : 0),
    };
  });
  return {
    id: opts.id ?? 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    index: opts.index ?? 0,
    connected: true,
    timestamp: 1000,
    mapping: opts.mapping ?? 'standard',
    axes: opts.axes ?? [0, 0, 0, 0, -1, -1],
    buttons,
    hapticActuators: [],
    vibrationActuator: null,
  } as unknown as Gamepad;
}

describe('Controls & Save — AxisBaselineCalibrator, TouchOverlayController & SaveManager', () => {
  it('calibrates resting -1.0 Xbox/Tesla trigger axes to 0.0 (zero phantom firing) and applies deadzones', () => {
    // Pure trigger normalization for resting -1.0, 0.0, and +1.0
    expect(normalizeTriggerValue(-1.0, -1.0, 0.12)).toBe(0);
    expect(normalizeTriggerValue(-0.9, -1.0, 0.12)).toBe(0); // inside 0.12 deadzone
    expect(normalizeTriggerValue(0.0, -1.0, 0.12)).toBeCloseTo((0.5 - 0.12) / 0.88, 6);
    expect(normalizeTriggerValue(1.0, -1.0, 0.12)).toBe(1);
    expect(normalizeTriggerValue(1.0, 1.0, 0.12)).toBe(0); // inverted resting +1.0
    expect(normalizeTriggerValue(-1.0, 1.0, 0.12)).toBe(1);
    expect(normalizeTriggerValue(0.0, 0.0, 0.12)).toBe(0);
    expect(normalizeTriggerValue(1.0, 0.0, 0.12)).toBe(1);

    // Pure circular radial stick deadzone
    expect(applyRadialDeadzone(0.1, 0.08, 0.15, 0.95)).toEqual({ x: 0, y: 0, magnitude: 0 });
    const fullStick = applyRadialDeadzone(1.0, 0.0, 0.15, 0.95);
    expect(fullStick.x).toBeCloseTo(1, 5);
    expect(fullStick.magnitude).toBeCloseTo(1, 5);

    // AxisBaselineCalibrator with resting -1.0 triggers and slight stick drift
    const cal = new AxisBaselineCalibrator({}, [0.04, -0.03, 0, 0, -1.0, -1.0]);
    expect(cal.isCalibrated()).toBe(true);
    expect(cal.isTriggerAxis(4)).toBe(true);
    expect(cal.isTriggerAxis(5)).toBe(true);
    expect(cal.getTrigger(4, -1.0)).toBe(0);
    expect(cal.getTrigger(5, -1.0)).toBe(0);
    expect(cal.getTrigger(5, 1.0)).toBe(1);

    // Slight resting stick drift subtracts cleanly to (0, 0)
    const restingStick = cal.getStick(0, 1, 0.04, -0.03);
    expect(restingStick).toEqual({ x: 0, y: 0, magnitude: 0 });

    // Full deflection on drifted stick still reaches magnitude 1.0
    const pushedStick = cal.getStick(0, 1, 1.0, -0.03);
    expect(pushedStick.x).toBeCloseTo(1, 4);
    expect(pushedStick.magnitude).toBeCloseTo(1, 4);

    // GamepadDriver end-to-end check: resting -1.0 triggers produce ZERO phantom fire / boost / activity
    let currentPad = createMockGamepad({
      id: 'Tesla USB Gamepad (DirectInput)',
      mapping: '',
      axes: [0, 0, 0, 0, -1.0, -1.0],
    });
    const driver = new GamepadDriver({
      getGamepads: () => [currentPad],
    });

    const idlePoll = driver.poll(100);
    expect(idlePoll.connected).toBe(true);
    expect(idlePoll.fireHeld).toBe(false);
    expect(idlePoll.boostHeld).toBe(false);
    expect(idlePoll.hadActivity).toBe(false);

    // Pulling RT (axis 5 -> +1.0) fires cleanly; pulling LT (axis 4 -> +1.0) boosts cleanly
    currentPad = createMockGamepad({
      id: 'Tesla USB Gamepad (DirectInput)',
      mapping: '',
      axes: [0, 0, 0, 0, 1.0, 1.0],
    });
    const activePoll = driver.poll(120);
    expect(activePoll.fireHeld).toBe(true);
    expect(activePoll.boostHeld).toBe(true);
    expect(activePoll.hadActivity).toBe(true);

    // Controller family detection
    expect(detectGamepadFamily('Xbox Wireless Controller (045e)')).toBe('xbox');
    expect(detectGamepadFamily('Sony DualSense Wireless Controller (054c)')).toBe('playstation');
    expect(detectGamepadFamily('Nintendo Switch Pro Controller (057e)')).toBe('switch');
    expect(detectGamepadFamily('Tesla USB HID Controller')).toBe('gamepad_generic');
  });

  it('enforces TouchOverlayController strict state machine (boot false -> touch true -> KB/Mouse/Gamepad hides -> modal hides)', () => {
    const stateChanges: boolean[] = [];
    const touch = new TouchOverlayController({
      onTouchStateChange: (active) => stateChanges.push(active),
    });

    // Strict boot invariant: touchActive === false
    expect(touch.isTouchActive()).toBe(false);
    expect(touch.getState().touchActive).toBe(false);
    expect(touch.poll(0).touchActive).toBe(false);

    // Explicit touch activation -> true
    touch.setSyntheticTouch(true);
    expect(touch.isTouchActive()).toBe(true);
    expect(touch.getState().touchActive).toBe(true);
    expect(touch.poll(16).touchActive).toBe(true);
    expect(stateChanges).toEqual([true]);

    // External KB/Mouse/Gamepad input immediately hides touch controls
    touch.deactivateFromExternalInput();
    expect(touch.isTouchActive()).toBe(false);
    expect(touch.getState().touchActive).toBe(false);
    expect(stateChanges).toEqual([true, false]);

    // InputManager integration: boot touchActive false -> touch activates -> Gamepad input immediately hides!
    let pad = createMockGamepad({ axes: [0, 0, 0, 0, -1, -1] });
    const manager = new InputManager({ getGamepads: () => [pad] });
    const bootFrame = manager.poll(100);
    expect(bootFrame.touchActive).toBe(false);
    expect(manager.getActiveDevice()).toBe('keyboard_mouse');

    // Activate synthetic touch
    manager.setSyntheticTouch(true);
    expect(manager.isTouchActive()).toBe(true);
    expect(manager.getActiveDevice()).toBe('touch');
    expect(manager.poll(120).touchActive).toBe(true);

    // Non-gameplay modal (Pause/Options/Shop/Title) resets touch state safely without crash
    manager.setGameplayActive(false);
    manager.setGameplayActive(true);

    // Any real gamepad input hides touch controls immediately and switches activeDevice
    pad = createMockGamepad({
      id: 'Xbox Series X Controller',
      axes: [0.85, 0, 0, 0, -1, -1],
    });
    const padFrame = manager.poll(150);
    expect(padFrame.touchActive).toBe(false);
    expect(manager.isTouchActive()).toBe(false);
    expect(padFrame.activeDevice).toBe('xbox');
    expect(padFrame.moveX).toBeGreaterThan(0.5);
  });

  it('persists saves, migrates legacy options/schema, and recovers cleanly from corrupted JSON', () => {
    const storage = createMemoryStorage();
    const mgr1 = new SaveManager('test_save_key', storage);

    // Default root structure
    expect(mgr1.getRoot().schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(mgr1.getRoot().slots.length).toBe(SAVE_SLOT_COUNT);
    expect(mgr1.getSlot(0).empty).toBe(true);
    expect(mgr1.getSlot(0).world.unlockedRegions.Green).toBe('Unlocked');

    // Start slot 1, modify SimState, save, and reload in a fresh SaveManager instance
    const slot1 = mgr1.startNewSlot(1, 'Advanced');
    const simState = createInitialSimState(slot1, undefined, 99);
    simState.player.superCrystals = 123;
    simState.player.scarabs = 7;
    simState.player.bulletNumberLevel = 4;
    simState.player.skills.Dash = true;
    simState.defeatedBosses.Dungeon1_Boss1 = true;
    simState.achievements.BeatBoss1 = true;
    mgr1.saveSlotFromSimState(simState);
    mgr1.updateOptions({ masterVolume: 0.55, controlMode: 'AimAssist' });

    const mgr2 = new SaveManager('test_save_key', storage);
    expect(mgr2.getCorruptedRecoveryCount()).toBe(0);
    expect(mgr2.getRoot().lastSlotIndex).toBe(1);
    expect(mgr2.getSlot(1).empty).toBe(false);
    expect(mgr2.getSlot(1).difficulty).toBe('Advanced');
    expect(mgr2.getSlot(1).player.superCrystals).toBe(123);
    expect(mgr2.getSlot(1).player.scarabs).toBe(7);
    expect(mgr2.getSlot(1).player.bulletNumberLevel).toBe(4);
    expect(mgr2.getSlot(1).player.skills.Dash).toBe(true);
    expect(mgr2.getSlot(1).world.defeatedBosses.Dungeon1_Boss1).toBe(true);
    expect(mgr2.getRoot().achievements.BeatBoss1).toBe(true);
    expect(mgr2.getOptions().masterVolume).toBeCloseTo(0.55, 6);
    expect(mgr2.getOptions().controlMode).toBe('AimAssist');

    // Delete slot & resetAll
    mgr2.deleteSlot(1);
    expect(mgr2.getSlot(1).empty).toBe(true);
    mgr2.resetAll();
    expect(mgr2.getRoot().achievements.BeatBoss1).toBe(false);

    // Legacy keybind migration & range clamping
    const migratedOpts = sanitizeGameOptions({
      masterVolume: 5.0,
      gameSpeed: 0.1,
      controlMode: 'InvalidMode',
      keybinds: {
        slowMove: 'ShiftLeft',
        boost: 'ShiftLeft',
        interact: 'KeyE',
        powerBomb: 'Digit1',
        powerSlow: 'Digit2',
        powerAlly: 'Digit3',
      },
    });
    expect(migratedOpts.masterVolume).toBe(1);
    expect(migratedOpts.gameSpeed).toBe(0.5);
    expect(migratedOpts.controlMode).toBe('Manual');
    expect(migratedOpts.keybinds.slowMove).toBe(DEFAULT_KEYBINDS.slowMove);
    expect(migratedOpts.keybinds.powerBomb).toBe(DEFAULT_KEYBINDS.powerBomb);
    expect(migratedOpts.keybinds.interact).toBe(DEFAULT_KEYBINDS.interact);

    // Schema migration from older schemaVersion=0 with partial/corrupt fields
    const migratedRoot = sanitizeSaveRoot({
      schemaVersion: 0,
      lastSlotIndex: 99,
      slots: [
        {
          ...createEmptySaveSlot(0),
          empty: false,
          player: {
            hpMaxQuarters: 999, // clamped to 40
            energyMax: -5, // clamped to 2.0
            bulletNumberLevel: 99, // clamped to 5
          },
        },
      ],
    });
    expect(migratedRoot.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migratedRoot.lastSlotIndex).toBe(2);
    expect(migratedRoot.slots[0].player.hpMaxQuarters).toBe(40);
    expect(migratedRoot.slots[0].player.energyMax).toBe(2);
    expect(migratedRoot.slots[0].player.bulletNumberLevel).toBe(5);

    // Corrupted JSON string recovery
    const corruptStorage = createMemoryStorage();
    corruptStorage.setItem('corrupt_key', '{not valid json!!!');
    const recoveredMgr = new SaveManager('corrupt_key', corruptStorage);
    expect(recoveredMgr.getCorruptedRecoveryCount()).toBe(1);
    expect(recoveredMgr.getRoot().schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(recoveredMgr.getSlot(0).empty).toBe(true);

    // Non-object JSON recovery (e.g. array or number)
    corruptStorage.setItem('corrupt_key', '[1, 2, 3]');
    recoveredMgr.load();
    expect(recoveredMgr.getCorruptedRecoveryCount()).toBe(2);
  });
});
