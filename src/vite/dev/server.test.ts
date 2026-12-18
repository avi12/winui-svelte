import { startModuleServer } from "./server.ts";
import { WINDOW_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { MessageChannel } from "node:worker_threads";
import { z } from "zod";

// The dev server watches the window's sources, not the folders beside them
// that hold thousands of files of other things.

const WATCH_SETTLE_MILLISECONDS = 500;

// Nested ones too: a Tauri app's cargo output sits in src-tauri/target
const SKIPPED_FOLDERS = ["dist", ".worktrees", ".claude", ".winapp", "target", "src-tauri/target", ".cache", "coverage"];

test("the watcher skips build output (cargo's too, at any depth), caches, worktrees (also an agent session's) and the restored SDK", async () => {
  // The watcher reports long names, and a runner's temp folder is a short one (RUNNER~1).
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-server-")));
  for (const folder of ["src", ...SKIPPED_FOLDERS]) {
    mkdirSync(path.join(root, folder), { recursive: true });
    writeFileSync(path.join(root, folder, "file.ts"), "export const a = 1;\n");
  }

  const channel = new MessageChannel();
  const server = await startModuleServer({
    root,
    port: channel.port1
  });
  try {
    await new Promise(resolve => setTimeout(resolve, WATCH_SETTLE_MILLISECONDS));
    const watched = Object.keys(server.watcher.getWatched()).map(folder => path.relative(root, folder));
    assert.ok(watched.includes("src"));
    for (const folder of SKIPPED_FOLDERS) {
      assert.deepEqual(watched.filter(watchedFolder => watchedFolder.replaceAll(path.sep, "/").startsWith(folder)), []);
    }
  } finally {
    await server.close();
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});

test("a root inside a worktrees folder is still watched", async () => {
  // The watcher reports long names, and a runner's temp folder is a short one (RUNNER~1).
  const outer = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-server-")));
  const root = path.join(outer, ".worktrees", "branch");
  mkdirSync(path.join(root, "src"), { recursive: true });
  writeFileSync(path.join(root, "src", "file.ts"), "export const a = 1;\n");
  const channel = new MessageChannel();
  const server = await startModuleServer({
    root,
    port: channel.port1
  });
  try {
    await new Promise(resolve => setTimeout(resolve, WATCH_SETTLE_MILLISECONDS));
    const watched = Object.keys(server.watcher.getWatched()).map(folder => path.relative(root, folder));
    assert.ok(watched.includes("src"));
  } finally {
    await server.close();
    channel.port2.close();
    rmSync(outer, {
      recursive: true,
      force: true
    });
  }
});

test("the window's channel still answers after the server restarts itself", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "winui-server-"));
  writeFileSync(path.join(root, "file.ts"), "export const a = 1;\n");
  const channel = new MessageChannel();
  const server = await startModuleServer({
    root,
    port: channel.port1
  });
  try {
    // A changed vite.config or .env does this.
    await server.restart();
    const answer = new Promise((resolve, reject) => {
      const giveUp = setTimeout(() => reject(new Error("no answer")), WATCH_SETTLE_MILLISECONDS * 4);
      channel.port2.once("message", message => {
        clearTimeout(giveUp);
        resolve(message);
      });
    });
    channel.port2.postMessage({
      type: "custom",
      event: "vite:invoke",
      data: {
        name: "fetchModule",
        id: "send:restart",
        data: ["/file.ts"]
      }
    });
    assert.ok(await answer);
  } finally {
    await server.close();
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});

test("a full reload Vite sends for a changed tsconfig names that file", async () => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-server-")));
  const tsconfig = path.join(root, "tsconfig.json");
  writeFileSync(tsconfig, "{}\n");
  const channel = new MessageChannel();
  const server = await startModuleServer({
    root,
    port: channel.port1
  });
  try {
    await new Promise(resolve => setTimeout(resolve, WATCH_SETTLE_MILLISECONDS));
    const reload = new Promise<unknown>((resolve, reject) => {
      const giveUp = setTimeout(() => reject(new Error("no reload")), WATCH_SETTLE_MILLISECONDS * 10);
      channel.port2.on("message", message => {
        clearTimeout(giveUp);
        resolve(message);
      });
    });
    writeFileSync(tsconfig, "{ \"compilerOptions\": {} }\n");
    const message = z.object({
      type: z.literal("full-reload"),
      triggeredBy: z.string()
    }).parse(await reload);
    assert.equal(path.relative(tsconfig, message.triggeredBy), "");
  } finally {
    await server.close();
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});

test("the handle exposes the reload state and awaitSwap, which resolves when nothing is in flight", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "winui-server-"));
  const channel = new MessageChannel();
  const server = await startModuleServer({
    root,
    port: channel.port1
  });
  try {
    await server.awaitSwap();
    assert.equal(server.reloadState.phase, "idle");
    assert.equal(server.reloadState.lastError, undefined);
    assert.equal(server.reloadState.pendingRestarts.size, 0);
  } finally {
    await server.close();
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});

const STYLED_COMPONENT = `<text-block text="styled" />

<style>
  text-block {
    margin: 4px;
  }
</style>
`;

test("a component's sheet answers again by the url the server gave it, a drive path", async () => {
  // The component sits outside the root, as a workspace package's does
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-server-")));
  const root = path.join(parent, "app");
  const component = path.join(parent, "package", "Styled.svelte").replaceAll("\\", "/");
  mkdirSync(root);
  mkdirSync(path.dirname(component));
  writeFileSync(component, STYLED_COMPONENT);
  const channel = new MessageChannel();
  const server = await startModuleServer({
    root,
    port: channel.port1
  });
  try {
    const environment = server.environments[WINDOW_ENVIRONMENT];
    assert.ok(environment !== undefined);
    const sheet = await environment.fetchModule(`/@id/${component}-winui-css.js`, component, { cached: false });
    assert.ok("url" in sheet);
    assert.equal(sheet.url, `${component}-winui-css.js`);
    const again = await environment.fetchModule(sheet.url, component, { cached: false });
    assert.ok("code" in again);
    assert.equal(again.id, sheet.id);
  } finally {
    await server.close();
    channel.port2.close();
    rmSync(parent, {
      recursive: true,
      force: true
    });
  }
});
