import { windowsGamepadSource } from "#src/devices/input/gamepad.js";
import type { Delivery } from "#src/devices/live/delivery.js";
import { listenToSource } from "#src/web-apis/events/source-events.js";
import {
  FULL_PERCENT,
  Gamepad,
  type GamepadBackend,
  GamepadButton,
  type GamepadDevice,
  GamepadEvent,
  GamepadHapticActuator,
  SLOT_COUNT
} from "#src/web-apis/input/gamepad/model.js";
import { defineNavigatorProperty, defineProperty } from "#src/web-apis/install.js";
import { windowEvents } from "#src/web-apis/window/window-events.js";
import { Gamepad as WindowsGamepad } from "#winui/windows/gaming/input/Gamepad";

export type {
  GamepadBackend,
  GamepadBatteryLevel,
  GamepadDevice,
  GamepadEffectParameters,
  GamepadEffectType,
  GamepadHapticsResult,
  GamepadVibrationLevels,
} from "#src/web-apis/input/gamepad/model.js";
export { Gamepad, GamepadButton, GamepadEvent, GamepadHapticActuator } from "#src/web-apis/input/gamepad/model.js";

declare global {
  interface Navigator {
    /** The gamepad slots: four, each a `Gamepad` or null; defined by `installGamepad`. */
    getGamepads(): (Gamepad | null)[];
  }
}

/**
 * The backend over `Windows.Gaming.Input.Gamepad`. Windows delivers gamepad
 * input to a window that has focus, so a background process reads neutral
 * values.
 *
 * @returns A backend for `installGamepad`.
 */
export function windowsGamepadBackend() {
  const devices = new WeakMap<WindowsGamepad, GamepadDevice>();
  return {
    list: () => [...WindowsGamepad.gamepads ?? []].map(native => {
      const known = devices.get(native);
      if (known) {
        return known;
      }

      const device = {
        isWireless: native.isWireless,
        read: () => native.getCurrentReading(),
        vibrate(levels) {
          native.vibration = levels;
        },
        battery() {
          const report = native.tryGetBatteryReport();
          const full = report?.fullChargeCapacityInMilliwattHours;
          const left = report?.remainingCapacityInMilliwattHours;
          const isKnown = full != null && left != null && full > 0;
          return { percent: isKnown ? Math.round(left / full * FULL_PERCENT) : null };
        }
      } satisfies GamepadDevice;
      devices.set(native, device);
      return device;
    }),
    subscriptions: windowsGamepadSource().subscriptions
  } satisfies GamepadBackend;
}

/** What `installGamepad` takes. */
export interface GamepadInstallOptions {
  /** Stands in for Windows; the tests give one. */
  readonly backend?: GamepadBackend;

  /** How a change reaches the thread the app runs on; the default is the UI thread's dispatcher queue. */
  readonly deliver?: Delivery;
}

/**
 * Defines `navigator.getGamepads()`, the `Gamepad`, `GamepadButton`,
 * `GamepadHapticActuator` and `GamepadEvent` globals, and fires
 * `gamepadconnected` and `gamepaddisconnected` on the global scope as
 * Windows reports controllers. A controller already connected fires
 * `gamepadconnected` on the first `getGamepads()` call, as a browser does.
 *
 * @param options - Test stand-ins.
 * @returns The function that takes it away again.
 */
export function installGamepad(options: GamepadInstallOptions = {}) {
  const backend = options.backend ?? windowsGamepadBackend();
  const events = windowEvents();
  const slots = Array.from<Gamepad | null>({ length: SLOT_COUNT }).fill(null);

  const known = new Map<GamepadDevice, Gamepad>();

  function sync() {
    const present = new Set(backend.list());
    for (const [device, gamepad] of known) {
      if (!present.has(device)) {
        gamepad.connected = false;
        slots[gamepad.index] = null;
        known.delete(device);
        events.dispatch(new GamepadEvent("gamepaddisconnected", { gamepad }));
      }
    }

    for (const device of present) {
      const iFree = slots.indexOf(null);
      const canAdd = !known.has(device) && iFree !== -1;
      if (canAdd) {
        const gamepad = new Gamepad({
          device,
          index: iFree
        });
        slots[iFree] = gamepad;
        known.set(device, gamepad);
        events.dispatch(new GamepadEvent("gamepadconnected", { gamepad }));
      }
    }
  }

  function getGamepads() {
    sync();
    for (const gamepad of known.values()) {
      gamepad.refresh();
    }

    return [...slots];
  }

  const stop = listenToSource({
    subscriptions: backend.subscriptions,
    onChange: sync,
    ...options.deliver === undefined ? {} : { deliver: options.deliver }
  });
  const uninstalls = [
    defineNavigatorProperty({
      name: "getGamepads",
      value: getGamepads
    }),
    defineProperty({
      name: "Gamepad",
      value: Gamepad
    }),
    defineProperty({
      name: "GamepadButton",
      value: GamepadButton
    }),
    defineProperty({
      name: "GamepadHapticActuator",
      value: GamepadHapticActuator
    }),
    defineProperty({
      name: "GamepadEvent",
      value: GamepadEvent
    })
  ];
  return () => {
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }

    stop();
    events.uninstall();
  };
}
