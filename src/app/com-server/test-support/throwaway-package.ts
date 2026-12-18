// What the tests that register a throwaway sparse package share.

import type { AppIdentityOptions } from "#src/vite/msix/options.js";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const ROOT = path.resolve(import.meta.dirname, "..", "..", "..", "..");
/** The Rust example that stands in for Windows. */
export const CLIENT = path.join(ROOT, "shell-server", "target", "release", "examples", "client.exe");
/** How often the tests and their throwaway apps look again. */
export const POLL_MILLISECONDS = 100;
const WAIT_MILLISECONDS = 60_000;
// A 1 by 1 transparent PNG.
const LOGO_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==", "base64");

/** Runs a console program without a window. */
export const run = promisify(execFile);

/** An import specifier of a built module of `src/app/com-server`. */
export function dist(file: string) {
  return JSON.stringify(pathToFileURL(path.join(ROOT, "dist", "app", "com-server", file)).href);
}

function powershell(command: string) {
  return execFileSync("pwsh", ["-NoProfile", "-NonInteractive", "-Command", command], {
    encoding: "utf8",
    windowsHide: true
  }).trim();
}

/** A scratch folder, a package name nobody else has, and the app's log. */
export function throwawayPackage() {
  const scratch = mkdtempSync(path.join(tmpdir(), "winui-svelte-shell-"));
  const folder = path.join(scratch, "app");
  const logFile = path.join(folder, "log.txt");
  const name = `WinuiSvelte.ShellTest.${randomUUID().slice(0, 8)}`;
  const logo = path.join(scratch, "logo.png");
  writeFileSync(logo, LOGO_PNG);
  // registerAppIdentity writes under the working directory's `.winapp`: in the
  // scratch folder, so removing it leaves nothing behind
  const home = process.cwd();
  process.chdir(scratch);
  function log() {
    return existsSync(logFile) ? readFileSync(logFile, "utf8") : "";
  }
  const identity: Omit<AppIdentityOptions, "executableName" | "extensions"> = {
    appDirectory: folder,
    logo,
    identity: {
      name,
      publisher: "CN=WinuiSvelteThrowaway",
      version: "1.0.0.0"
    },
    displayName: "winui-svelte shell test",
    publisherDisplayName: "winui-svelte"
  };

  return {
    scratch,
    folder,
    name,
    identity,
    log,
    /** Waits for the app to log a line starting with `prefix`. */
    async logged(prefix: string) {
      const deadline = Date.now() + WAIT_MILLISECONDS;
      for (;;) {
        const line = log().split("\n").find(candidate => candidate.startsWith(prefix));
        if (line !== undefined) {
          return line;
        }

        assert.ok(Date.now() < deadline, `timed out waiting for "${prefix}" in the app's log`);
        await delay(POLL_MILLISECONDS);
      }
    },
    /**
     * Stops the app, unregisters the package (and any named after it) and removes the folder and the
     * per-user keys Windows leaves behind.
     *
     * @param fileTypes - The extensions the package registered.
     * @returns How many packages of this name are left.
     */
    async remove(fileTypes: readonly string[] = []) {
      if (existsSync(folder)) {
        writeFileSync(path.join(folder, "stop"), "");
      }

      const classes = "HKCU:\\Software\\Classes";
      const policies = `${classes}\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\PolicyCache`;
      // Registering a background task adds the package to the background apps list
      const backgroundAccess = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications";
      const keys = fileTypes.map(fileType => `'${classes}\\${fileType}'`);
      const removal = [
        `Get-AppxPackage -Name '${name}*' | Remove-AppxPackage`,
        ...[policies, backgroundAccess].map(parent => `Get-ChildItem '${parent}' -ErrorAction Ignore | Where-Object PSChildName -like '${name}*_*' | Remove-Item -Recurse`),
        ...keys.map(key => `if (Test-Path ${key}) { Remove-Item ${key} -Recurse }`),
        `@(Get-AppxPackage -Name '${name}*').Count`
      ];
      const left = powershell(removal.join("; "));
      process.chdir(home);
      // The server leaves a few seconds after its last use, and the app after `stop`
      await rm(scratch, {
        recursive: true,
        force: true,
        maxRetries: 50,
        retryDelay: 400
      });
      return left;
    }
  };
}
