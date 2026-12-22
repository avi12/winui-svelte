import { readKeyChoice } from "./key-choice.ts";
import { APPLICATION_ID, EXECUTABLE, linkOf, PACKAGE_NAME, writeLayout } from "./package-layout.ts";
import { readLines } from "./spike-log.ts";
import type { SpikeEntry } from "./spike-log.ts";
import { verdictOf } from "./verdict.ts";
import { createWindowsRegistry } from "#src/app/activation/native.js";
import { CopilotKeyTrigger } from "#src/app/copilot-key/copilot-key.js";
import { signFile, winappAt } from "#src/vite/msix/winapp.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Installs the spike's package, starts it as the Start menu does, waits until
// its window is closed, and removes the package again, whatever happened.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const LOG_FILE = path.join(PACKAGE_ROOT, ".verify", "copilot-key.log");
const UNSIGNED_PUBLISHER = "CN=WinuiSvelteTest";
const POLL_MILLISECONDS = 250;
const START_MILLISECONDS = 60_000;
const REMOVE_ATTEMPTS = 5;

function powershell(script: string) {
  return execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", `$ErrorActionPreference = 'Stop'; ${script}`], {
    encoding: "utf8",
    windowsHide: true
  }).trim();
}

function quoted(text: string) {
  return `'${text.replaceAll("'", "''")}'`;
}

function removePackage() {
  powershell(`Get-AppxPackage -Name ${quoted(PACKAGE_NAME)} | Remove-AppxPackage`);
}

function isRunning(pid: number) {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

async function entryOf<Kind extends SpikeEntry["kind"]>(kind: Kind) {
  const deadline = Date.now() + START_MILLISECONDS;
  while (Date.now() < deadline) {
    const found = readLines(LOG_FILE).map(line => line.entry).find((entry): entry is Extract<SpikeEntry, { kind: Kind }> => entry.kind === kind);
    if (found !== undefined) {
      return found;
    }

    await delay(POLL_MILLISECONDS);
  }

  throw new Error(`the spike wrote no "${kind}" to ${LOG_FILE} within ${START_MILLISECONDS} ms`);
}

// Settings offers only signed packages for the key, so a certificate the machine already trusts makes a real MSIX.
async function installSigned({ manifest, folder, scratch, thumbprint }: {
  readonly manifest: string;
  readonly folder: string;
  readonly scratch: string;
  readonly thumbprint: string;
}) {
  const winapp = winappAt({});
  const file = path.join(scratch, "spike.msix");
  const certificate = { thumbprint };
  await signFile({
    winapp,
    file: path.join(folder, EXECUTABLE),
    certificate
  });
  await winapp({ commandArguments: ["package", folder, "--manifest", manifest, "--exe", EXECUTABLE, "--skip-pri", "--output", file, "--no-sign"] });
  await signFile({
    winapp,
    file,
    certificate
  });
  powershell(`Add-AppxPackage -Path ${quoted(file)}`);
}

/**
 * Runs the spike once.
 *
 * @param options - `thumbprint`: a trusted code-signing certificate in the
 *   user's store, to sign the package with; without one the folder is
 *   registered unsigned, which needs Developer Mode. `isRehearsal`: stand in
 *   for Windows and the person, with every window off screen, to prove that
 *   the spike itself works.
 * @returns The answer, what was seen, the log and whether the key is still set to the spike.
 */
export async function runSpike({ thumbprint, isRehearsal }: {
  readonly thumbprint?: string | undefined;
  readonly isRehearsal: boolean;
}) {
  const registry = createWindowsRegistry();
  const scratch = mkdtempSync(path.join(tmpdir(), "winui-svelte-copilot-key-"));
  const folder = path.join(scratch, "layout");
  mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  rmSync(LOG_FILE, { force: true });
  try {
    const manifest = await writeLayout({
      folder,
      publisher: thumbprint === undefined
        ? UNSIGNED_PUBLISHER
        : powershell(`(Get-Item ${quoted(`Cert:\\CurrentUser\\My\\${thumbprint}`)}).Subject`),
      settings: {
        logFile: LOG_FILE,
        previousAppId: readKeyChoice(registry),
        isRehearsal
      }
    });
    removePackage();

    if (thumbprint === undefined) {
      powershell(`Add-AppxPackage -Register ${quoted(manifest)}`);
    } else {
      await installSigned({
        manifest,
        folder,
        scratch,
        thumbprint
      });
    }

    const familyName = powershell(`(Get-AppxPackage -Name ${quoted(PACKAGE_NAME)}).PackageFamilyName`);
    const appId = `${familyName}!${APPLICATION_ID}`;
    powershell(`Start-Process ${quoted(`shell:AppsFolder\\${appId}`)}`);
    const { pid } = await entryOf("started");
    while (isRunning(pid)) {
      await delay(POLL_MILLISECONDS);
    }

    if (isRehearsal) {
      powershell(`Start-Process ${quoted(linkOf(CopilotKeyTrigger.TAP))}`);
      await entryOf("link");
    }

    const entries = readLines(LOG_FILE).map(line => line.entry);
    return {
      verdict: verdictOf(entries),
      entries,
      logFile: LOG_FILE,
      isKeyStillSet: readKeyChoice(registry) === appId
    };
  } finally {
    removePackage();
    rmSync(scratch, {
      recursive: true,
      force: true,
      maxRetries: REMOVE_ATTEMPTS
    });
  }
}
