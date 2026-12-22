import type { PixelRectangle } from "./displays.svelte.ts";
import { packPoint } from "#src/tray/events/native.js";
import { bindDll, DWORD_BYTES, I32, I64, POINTER, U32, withMemory } from "#src/win32/win32-calls.js";

// A display's refresh rate, which neither `DisplayArea` nor `DisplayMonitor`
// carries: the monitor at the display's center (`MonitorFromPoint`), its GDI
// device name (`GetMonitorInfoW` with a `MONITORINFOEXW`), and that device's
// current mode (`EnumDisplaySettingsExW`, `DEVMODEW.dmDisplayFrequency`).

const MONITOR_DEFAULT_TO_NEAREST = 2;

const MONITOR_INFO_EX_BYTES = 104;

const DEVICE_NAME_OFFSET = 40;

const DEVICE_NAME_BYTES = 64;

const DEVMODE_BYTES = 220;

const DEVMODE_SIZE_OFFSET = 68;

const DISPLAY_FREQUENCY_OFFSET = 184;

const ENUM_CURRENT_SETTINGS = 0xffffffff;

const HALF = 2;

/** The rate assumed when a driver reports its hardware default (0 or 1) instead of a rate. */
export const DEFAULT_REFRESH_RATE = 60;

/**
 * The refresh rate a `dmDisplayFrequency` stands for: 0 and 1 mean the
 * hardware's default, read as 60.
 *
 * @param frequency - What `DEVMODEW.dmDisplayFrequency` holds.
 * @returns Frames a second.
 */
export function refreshRateOf(frequency: number) {
  const isRate = frequency > 1;
  return isRate ? frequency : DEFAULT_REFRESH_RATE;
}

function bindUser32() {
  return bindDll({
    dll: "user32.dll",
    functions: {
      monitorFromPoint: ["MonitorFromPoint", [I64, U32], POINTER],
      monitorInfo: ["GetMonitorInfoW", [POINTER, POINTER], I32],
      displaySettings: ["EnumDisplaySettingsExW", [POINTER, U32, POINTER, U32], I32]
    }
  });
}

/**
 * Starts reading displays' refresh rates; the calls are bound once, here.
 *
 * @returns A reader that gives the refresh rate of the display with the given
 *   bounds, in frames a second; 60 when Windows cannot say.
 */
export function createRefreshRateReader() {
  const { monitorFromPoint, monitorInfo, displaySettings } = bindUser32();
  function deviceNameOf(monitor: bigint) {
    return withMemory({
      size: MONITOR_INFO_EX_BYTES,
      alignment: DWORD_BYTES,
      use(info) {
        info.writeU32(0, MONITOR_INFO_EX_BYTES);
        const isRead = monitorInfo(monitor, info) !== 0;
        if (!isRead) {
          return undefined;
        }

        return info.readBytes(DEVICE_NAME_OFFSET, DEVICE_NAME_BYTES).toString("utf16le").replace(/\0.*$/su, "");
      }
    });
  }

  return ({ x, y, width, height }: PixelRectangle) => {
    const center = packPoint({
      x: x + Math.floor(width / HALF),
      y: y + Math.floor(height / HALF)
    });
    const monitor = monitorFromPoint(center, MONITOR_DEFAULT_TO_NEAREST);
    const deviceName = deviceNameOf(monitor);
    if (deviceName === undefined) {
      return DEFAULT_REFRESH_RATE;
    }

    return withMemory({
      size: DEVMODE_BYTES,
      alignment: DWORD_BYTES,
      use(mode) {
        mode.writeU16(DEVMODE_SIZE_OFFSET, DEVMODE_BYTES);
        const isRead = displaySettings(deviceName, ENUM_CURRENT_SETTINGS, mode, 0) !== 0;
        return refreshRateOf(isRead ? mode.readU32(DISPLAY_FREQUENCY_OFFSET) : 0);
      }
    });
  };
}
