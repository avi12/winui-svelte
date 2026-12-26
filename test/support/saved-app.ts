import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

// An app linked to this checkout under `startDev`, in a window off screen,
// whose files a test saves while it runs. The app says how it is by printing.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const EDIT_TIMEOUT_MILLISECONDS = 60_000;
const POLL_MILLISECONDS = 100;
// For an event of WinUI's to follow a save: it closes a flyout about 100 ms after what closed it
const SETTLE_MILLISECONDS = 1000;
const UNTOUCHED_MILLISECONDS = 3000;
const LINES_SHOWN = 40;

/** One save: `from` becomes `to` in a file, and the app prints `expected`. */
export interface Save {
  readonly file: string;
  readonly from: string;
  readonly to: string;
  readonly expected: RegExp;
}

/**
 * Starts the app: its `App.svelte` is what the window shows.
 *
 * @param options - Its name, its files and what it must never print from the first save on.
 */
export function startSavedApp({ name, files, never }: {
  readonly name: string;
  readonly files: Readonly<Record<string, string>>;
  readonly never: RegExp;
}) {
  mkdirSync(path.join(PACKAGE_ROOT, ".verify"), { recursive: true });
  const root = mkdtempSync(path.join(PACKAGE_ROOT, ".verify", `${name}-`));
  const written: Record<string, string> = {
    "package.json": `{ "name": "${name}-app", "type": "module" }\n`,
    "main.ts": `import { startDev } from "winui-svelte/dev";

process.exitCode = await startDev({
  root: import.meta.dirname,
  component: "/App.svelte",
  window: { title: "${name}", isBackground: true }
});
`,
    ...files
  };
  for (const [file, text] of Object.entries(written)) {
    writeFileSync(path.join(root, file), text);
  }

  const installed = path.join(root, "node_modules", "winui-svelte");
  mkdirSync(path.dirname(installed), { recursive: true });
  symlinkSync(PACKAGE_ROOT, installed, "junction");
  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", path.join(root, "main.ts")], {
    cwd: root,
    env: backgroundEnvironment(),
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", chunk => {
      output += String(chunk);
    });
  }

  async function shows(expected: RegExp) {
    const deadline = Date.now() + EDIT_TIMEOUT_MILLISECONDS;
    while (!expected.test(output) && child.exitCode === null && Date.now() < deadline) {
      await sleep(POLL_MILLISECONDS);
    }

    assert.match(output, expected, output.split("\n").slice(-LINES_SHOWN).join("\n"));
    assert.equal(child.exitCode, null, "the process ended");
  }

  return {
    /** Checks that a moment passes with nothing in `never`: what is open does not close on its own. */
    async settles() {
      output = "";
      await sleep(UNTOUCHED_MILLISECONDS);
      assert.doesNotMatch(output, never);
    },
    /** Waits until the app has printed `expected` since the last save. */
    shows,
    /** Saves an edit, waits for what it shows, and checks that nothing in `never` came with it or soon after. */
    async saves({ file, from, to, expected }: Save) {
      const target = path.join(root, file);
      const text = readFileSync(target, "utf8");
      assert.ok(text.includes(from), from);
      output = "";
      writeFileSync(target, text.replace(from, () => to));
      await shows(expected);
      await sleep(SETTLE_MILLISECONDS);
      assert.doesNotMatch(output, never);
      return output;
    },
    /** Ends the app, with the processes it started, and removes it. */
    stop() {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true });
      // The link first, so removing the app can never follow it into the package.
      unlinkSync(installed);
      rmSync(root, {
        recursive: true,
        force: true,
        maxRetries: 5
      });
    }
  };
}
