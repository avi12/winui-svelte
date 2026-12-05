import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

// Microsoft's runtime installer (WindowsAppRuntimeInstall.exe), which the app
// carries: run once when `initWindowsAppSdk` finds no runtime.

const QUIET_FLAG = "--quiet";

function runFile({ file, parameters }: {
  file: string;
  parameters: readonly string[];
}) {
  return promisify(execFile)(file, parameters, { windowsHide: true });
}

/**
 * Installs the Windows App SDK runtime with the installer the app ships, for a
 * `WindowsAppRuntimeMissing`. Download `WindowsAppRuntimeInstall` for the
 * runtime version and architecture from Microsoft and put it beside the app.
 *
 * @param options - The full path of the installer and, in tests, what runs it.
 * @throws {TypeError} When the path is not a full path to an `.exe` that exists.
 * @throws {Error} When the installer exits with a failure.
 */
export async function installWindowsAppRuntime({ installer, run = runFile }: {
  installer: string;
  run?: (command: Parameters<typeof runFile>[0]) => Promise<unknown>;
}) {
  const isProgram = path.isAbsolute(installer) && installer.toLowerCase().endsWith(".exe") && existsSync(installer);
  if (!isProgram) {
    throw new TypeError(`'${installer}' is not the full path of an installer that exists`);
  }

  await run({
    file: installer,
    parameters: [QUIET_FLAG]
  });
}
