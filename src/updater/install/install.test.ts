import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";

const { install } = await import("./install.ts");

const KEY = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\demo";
const DELETION_LIMIT_MILLISECONDS = 20_000;
const POLL_MILLISECONDS = 50;
// Longer than the first tries of the deletion take.
const HELD_MILLISECONDS = 3500;

function fakeRegistry() {
  const values = new Map<string, string>();
  return {
    values,
    setString({ key, name, value }: {
      key: string;
      name: string;
      value: string;
    }) {
      values.set(`${key}|${name}`, value);
    },
    readString: () => undefined,
    hasKey: () => false,
    deleteTree: () => undefined,
    deleteValue: () => undefined,
    deleteKeyIfEmpty: () => false
  };
}

test("install writes the Add or remove programs entry and a shortcut", () => {
  const registry = fakeRegistry();
  const shortcuts: string[] = [];
  install({
    id: "demo",
    displayName: "Demo",
    publisher: "Avi",
    version: "1.2.0",
    root: "C:\\Users\\x\\AppData\\Local\\Demo",
    launcher: "C:\\Users\\x\\AppData\\Local\\Demo\\Demo.exe",
    registry,
    startMenuDirectory: "C:\\Users\\x\\Programs",
    shellBackend: {
      recycle: () => ({
        ok: true
      }),
      writeShortcut({ path }) {
        shortcuts.push(path);
      },
      readShortcut() {
        throw new Error("unused");
      }
    }
  });
  assert.equal(registry.values.get(`${KEY}|DisplayVersion`), "1.2.0");
  assert.equal(registry.values.get(`${KEY}|UninstallString`), "\"C:\\Users\\x\\AppData\\Local\\Demo\\Demo.exe\" \"--uninstall\"");
  assert.deepEqual(shortcuts, ["C:\\Users\\x\\Programs\\Demo.lnk"]);
});

function uninstallIn(root: string) {
  const script = `
    const { uninstall } = await import(${JSON.stringify(new URL("install.ts", import.meta.url).href)});
    uninstall({
      id: "demo",
      displayName: "Demo",
      root: ${JSON.stringify(root)},
      startMenuDirectory: ${JSON.stringify(root)},
      registry: { deleteTree() {} }
    });
    process.exit(0);
  `;
  const { status, stderr } = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    encoding: "utf8",
    windowsHide: true
  });
  assert.equal(status, 0, stderr);
}

async function deletionOf(root: string) {
  const deadline = Date.now() + DELETION_LIMIT_MILLISECONDS;
  while (existsSync(root) && Date.now() < deadline) {
    await setTimeout(POLL_MILLISECONDS);
  }

  return !existsSync(root);
}

test("uninstall deletes the install root after the app has exited, whatever its name holds", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "winui-uninstall-"));
  const root = path.join(parent, "a & b (c) %TEMP% !x! ^ d");
  const neighbour = path.join(parent, "a");
  for (const folder of [root, neighbour]) {
    mkdirSync(folder);
    writeFileSync(path.join(folder, "app.txt"), "installed");
  }

  uninstallIn(root);
  assert.ok(await deletionOf(root), "the command outlives the app and deletes the folder");
  assert.ok(existsSync(neighbour), "and nothing else");
  rmSync(parent, { recursive: true });
});

test("uninstall waits for a copy of the app that still runs in the install root", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "winui-uninstall-"));
  // A process holds its working folder, as a running version holds its own
  const running = spawn(process.execPath, ["-e", "process.stdin.resume()"], {
    cwd: root,
    stdio: ["pipe", "ignore", "ignore"],
    windowsHide: true
  });
  await once(running, "spawn");
  uninstallIn(root);
  await setTimeout(HELD_MILLISECONDS);
  assert.ok(existsSync(root), "the folder is in use");

  running.stdin.end();
  assert.ok(await deletionOf(root), "a later try deletes it");
});
