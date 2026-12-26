import { BUILD_MANIFEST_FILE, incompleteFolder, measureFolders } from "./build-manifest.ts";
import { waitForInstall } from "./install-settled.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// A package arrives file by file, over a second: the answer waits for the last.

const GAP_MILLISECONDS = 400;
const POLL_MILLISECONDS = 20;
const QUIET_MILLISECONDS = 150;

function packageIn(parent: string) {
  const root = path.join(parent, "pkg");
  mkdirSync(path.join(root, "dist"), { recursive: true });
  writeFileSync(
    path.join(root, "package.json"), JSON.stringify({
    name: "pkg",
    version: "1.0.0"
  })
  );
  return root;
}

// A build with its manifest, and a file the published package leaves out
function writeWhole(dist: string) {
  mkdirSync(path.join(dist, "inner"), { recursive: true });
  writeFileSync(path.join(dist, "first.js"), "12345");
  writeFileSync(path.join(dist, "second.js"), "123456");
  writeFileSync(path.join(dist, "inner", "third.js"), "1234567");
  writeFileSync(path.join(dist, "inner", "x-test-support.js"), "1");
  const unpublished = ["**/*-test-support.*"];
  writeFileSync(
    path.join(dist, BUILD_MANIFEST_FILE), JSON.stringify({
    version: "1.0.0",
    unpublished,
    folders: measureFolders({
      distFolder: dist,
      unpublished
    })
  })
  );
}

test("a published copy is whole without the files the package leaves out", async () => {
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-install-")));
  try {
    const dist = path.join(packageIn(parent), "dist");
    writeWhole(dist);
    assert.equal(incompleteFolder(dist), undefined);
    rmSync(path.join(dist, "inner", "x-test-support.js"));
    assert.equal(incompleteFolder(dist), undefined);
    writeFileSync(path.join(dist, "inner", "third.js"), "123");
    assert.equal(incompleteFolder(dist), "inner");
  } finally {
    await removeFolder(parent);
  }
});

test("a package with a build manifest is whole only once every file has its full size", async () => {
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-install-")));
  try {
    const root = packageIn(parent);
    const dist = path.join(root, "dist");
    writeWhole(dist);
    rmSync(path.join(dist, "inner", "third.js"));
    // The second file is there, but cut short
    writeFileSync(path.join(dist, "second.js"), "12");
    let settledAt = 0;
    const started = performance.now();
    const waiting = waitForInstall({
      roots: [root],
      lastWrite: () => 0,
      pollMilliseconds: POLL_MILLISECONDS
    }).then(isSettled => {
      assert.equal(isSettled, true);
      settledAt = performance.now() - started;
    });
    await sleep(GAP_MILLISECONDS);
    writeFileSync(path.join(dist, "second.js"), "123456");
    await sleep(GAP_MILLISECONDS);
    assert.equal(settledAt, 0, "settled before the last file arrived");
    writeFileSync(path.join(dist, "inner", "third.js"), "1234567");
    await waiting;
    assert.ok(settledAt >= GAP_MILLISECONDS * 2, `settled after ${settledAt} ms`);
  } finally {
    await removeFolder(parent);
  }
});

test("a package with no manifest is whole once it has been quiet, and not while its files are written", async () => {
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-install-")));
  try {
    const root = packageIn(parent);
    let lastWrite = performance.now();
    let settledAt = 0;
    const started = performance.now();
    const waiting = waitForInstall({
      roots: [root],
      lastWrite: () => lastWrite,
      quietMilliseconds: QUIET_MILLISECONDS,
      pollMilliseconds: POLL_MILLISECONDS
    }).then(() => {
      settledAt = performance.now() - started;
    });
    for (let i = 0; i < 3; i += 1) {
      await sleep(QUIET_MILLISECONDS / 2);
      lastWrite = performance.now();
    }

    assert.equal(settledAt, 0);
    await waiting;
    assert.ok(settledAt >= QUIET_MILLISECONDS * 2.5, `settled after ${settledAt} ms`);
  } finally {
    await removeFolder(parent);
  }
});

test("a version that changes between two reads is not settled", async () => {
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-install-")));
  try {
    const root = packageIn(parent);
    let isDone = false;
    const waiting = waitForInstall({
      roots: [root],
      lastWrite: () => 0,
      pollMilliseconds: POLL_MILLISECONDS
    }).then(() => {
      isDone = true;
    });
    // Rewritten faster than the polls
    for (let i = 0; i < 24; i += 1) {
      writeFileSync(
        path.join(root, "package.json"), JSON.stringify({
        name: "pkg",
        version: `1.0.${i + 1}`
      })
      );
      await sleep(POLL_MILLISECONDS / 4);
    }

    assert.equal(isDone, false);
    await waiting;
    assert.equal(isDone, true);
  } finally {
    await removeFolder(parent);
  }
});
