import { activeDisplayId, displayIdUnderCursor, getDisplayMonitors, windowsDisplaySource } from "#src/devices/display/display.js";
import { BASE_DPI, type ScreenBackend } from "#src/web-apis/window/screen/classes.js";
import { bind, numberOf, U32 } from "#src/win32/win32-calls.js";

function systemScale() {
  const systemDpi = bind({
    dll: "user32.dll",
    entryPoint: "GetDpiForSystem",
    parameters: [],
    returnType: U32
  });
  return numberOf(systemDpi.invoke([]).returnValue) / BASE_DPI;
}

/**
 * The backend over `DisplayArea`, the system DPI and `DisplayMonitor`. The
 * display areas need the Windows App SDK to be running, which a window does.
 *
 * @returns A backend for `installScreen`.
 */
export function windowsScreenBackend() {
  return {
    source: windowsDisplaySource(),
    scale: systemScale,
    monitors: () => getDisplayMonitors(),
    activeDisplayId,
    displayIdUnderCursor
  } satisfies ScreenBackend;
}
