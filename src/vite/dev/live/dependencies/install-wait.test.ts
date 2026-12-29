import { noteDeclared, settleInstall } from "./install-wait.ts";
import { INSTALL_QUIET_MILLISECONDS } from "./install-settled.ts";
import { restore } from "./served-packages.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// The server restarts for a change of the dependencies once the install that made it is whole.

const WRITE_AFTER_MILLISECONDS = 800;
const SLACK_MILLISECONDS = 600;

function appWith(dependencies: Record<string, string>) {
  const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-install-wait-")));
  mkdirSync(path.join(folder, "node_modules"));
  const manifest = path.join(folder, "package.json");
  function declare(next: Record<string, string>) {
    writeFileSync(
      manifest, JSON.stringify({
      name: "app",
      dependencies: next
    })
    );
  }

  declare(dependencies);
  noteDeclared(folder);
  return {
    folder,
    declare
  };
}

test("a manifest that declares no new dependency settles once it has been quiet", async () => {
  const { folder, declare } = appWith({ zod: "1.0.0" });
  try {
    declare({ zod: "1.0.0" });
    const started = performance.now();
    assert.equal(await settleInstall({ manifestFolder: folder }), true);
    const waited = performance.now() - started;
    assert.ok(waited >= INSTALL_QUIET_MILLISECONDS - SLACK_MILLISECONDS && waited < INSTALL_QUIET_MILLISECONDS + SLACK_MILLISECONDS * 3, `waited ${waited} ms`);
  } finally {
    await removeFolder(folder);
  }
});

test("a manifest that declares another version waits for the install's first write, and then for its end", async () => {
  const { folder, declare } = appWith({ zod: "1.0.0" });
  try {
    declare({ zod: "2.0.0" });
    const started = performance.now();
    const settled = settleInstall({ manifestFolder: folder });
    // The package manager is busy elsewhere for a while, then extracts
    await sleep(WRITE_AFTER_MILLISECONDS);
    mkdirSync(path.join(folder, "node_modules", "zod"));
    writeFileSync(path.join(folder, "node_modules", "zod", "index.js"), "export {};\n");
    assert.equal(await settled, true);
    const waited = performance.now() - started;
    assert.ok(waited >= WRITE_AFTER_MILLISECONDS + INSTALL_QUIET_MILLISECONDS - SLACK_MILLISECONDS, `waited only ${waited} ms`);
  } finally {
    await removeFolder(folder);
  }
});

test("a manifest the package manager wrote at the end of its install waits for no further write", async () => {
  const { folder, declare } = appWith({ zod: "1.0.0" });
  try {
    writeFileSync(path.join(folder, "bun.lock"), "{}");
    declare({ zod: "2.0.0" });
    const started = performance.now();
    assert.equal(await settleInstall({ manifestFolder: folder }), true);
    const waited = performance.now() - started;
    assert.ok(waited < INSTALL_QUIET_MILLISECONDS + SLACK_MILLISECONDS * 3, `waited ${waited} ms`);
  } finally {
    await removeFolder(folder);
  }
});

test("an install that wrote before the wait began waits for no further write", { timeout: INSTALL_QUIET_MILLISECONDS * 4 }, async () => {
  const { folder, declare } = appWith({ zod: "1.0.0" });
  try {
    declare({ zod: "2.0.0" });
    assert.equal(
      await settleInstall({
      manifestFolder: folder,
      isUnderway: () => true
    }), true
    );
  } finally {
    await removeFolder(folder);
  }
});

test("a package whose folder is being replaced is waited for, however long it is gone, unless the app no longer declares it", async () => {
  const { folder, declare } = appWith({ dep: "1.0.0" });
  const root = path.join(folder, "node_modules", "dep");
  restore({
    apps: [folder],
    handed: [],
    packages: [
      {
        root,
        name: "dep",
        version: "1.0.0",
        now: root,
        importers: []
      }
    ]
  });
  try {
    let isSettled = false;
    const settled = settleInstall({ manifestFolder: folder }).then(() => {
      isSettled = true;
    });
    await sleep(INSTALL_QUIET_MILLISECONDS * 2);
    assert.equal(isSettled, false);
    mkdirSync(root);
    writeFileSync(
      path.join(root, "package.json"), JSON.stringify({
        name: "dep",
        version: "2.0.0"
      })
    );
    await settled;

    await removeFolder(root);
    const removed = settleInstall({ manifestFolder: folder });
    declare({});
    await removed;

    declare({ dep: "1.0.0" });
    const closing = new AbortController();
    const unfinished = settleInstall({
      manifestFolder: folder,
      signal: closing.signal
    });
    closing.abort();
    assert.equal(await unfinished, false);
  } finally {
    restore({
      apps: [],
      handed: [],
      packages: []
    });
    await removeFolder(folder);
  }
});

test("a nested package that is gone while the app's own copy is not written yet is an unfinished install, however a folder above the app has one", async () => {
  const { folder } = appWith({ dep: "1.0.0" });
  const above = path.join(path.dirname(folder), "node_modules", "dep");
  mkdirSync(above, { recursive: true });
  const depManifest = JSON.stringify({
    name: "dep",
    version: "1.0.0"
  });
  writeFileSync(path.join(above, "package.json"), depManifest);
  const nested = path.join(folder, "node_modules", "host", "node_modules", "dep");
  const importer = path.join(folder, "node_modules", "host", "index.js");
  restore({
    apps: [folder],
    handed: [],
    packages: [
      {
        root: nested,
        name: "dep",
        version: "1.0.0",
        now: nested,
        importers: [{
          owner: path.dirname(importer),
          file: importer
        }]
      }
    ]
  });
  try {
    let isSettled = false;
    const settled = settleInstall({ manifestFolder: folder }).then(() => {
      isSettled = true;
    });
    await sleep(INSTALL_QUIET_MILLISECONDS * 2);
    assert.equal(isSettled, false);
    const own = path.join(folder, "node_modules", "dep");
    mkdirSync(own);
    writeFileSync(path.join(own, "package.json"), depManifest);
    await settled;
  } finally {
    restore({
      apps: [],
      handed: [],
      packages: []
    });
    await removeFolder(path.join(path.dirname(folder), "node_modules"));
    await removeFolder(folder);
  }
});
