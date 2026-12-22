import { overrideThreadDpiAwareness } from "#src/window/display/dpi-awareness.js";
import { installUiTimers } from "#src/window/timers/install-timers.js";
import { keepRunningOnUncaught } from "#src/runtime/ui-errors.js";
import { roInitialize } from "@microsoft/dynwinrt";

// The UI thread: a worker, so the host's main thread stays its own (WinUI's
// messages and libuv take turns here, see loop/message-pump.ts). Its apartment
// comes first, so everything loaded after it may create WinRT objects as it
// loads. This file imports nothing of WinRT for that reason (the timers it
// installs are plain JavaScript): `main` loads the rest.

const SINGLE_THREADED_APARTMENT = 0;

/**
 * Keeps the thread running past an uncaught error (`keepRunningOnUncaught`),
 * installs the UI thread's timers (`installUiTimers`), raises a per-monitor
 * process's thread to per-monitor v2, enters the apartment,
 * runs `main` (which loads and starts the window), and ends the process.
 * WinUI has ended by then, but handles it left would keep the
 * thread alive; in a worker this ends only the worker, so the host ends the
 * process when the worker exits.
 *
 * It never returns: the process ends once `main` has, with code 1 and the
 * error on stderr when `main` rejects, so a failed start is never silent.
 */
export async function runOnUiThread(main: () => Promise<void>) {
  keepRunningOnUncaught();
  installUiTimers();
  overrideThreadDpiAwareness();
  roInitialize(SINGLE_THREADED_APARTMENT);
  try {
    await main();
  } catch (error) {
    console.error(error);
    process.exit(1);
  }

  process.exit(0);
}
