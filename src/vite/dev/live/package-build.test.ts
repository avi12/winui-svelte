import { BUILD_MANIFEST_FILE, measureFolders } from "#src/vite/dev/live/dependencies/build-manifest.js";
import { INSTALL_QUIET_MILLISECONDS } from "#src/vite/dev/live/dependencies/install-settled.js";
import { BUILD_SETTLE_MILLISECONDS, BUILD_STAMP, packageBuildBatch, packageBuilt } from "#src/vite/dev/live/package-build.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { test } from "node:test";

// A burst of writes to the package's build folder is one batch, taken only once
// the build has finished.

const BURST = ["index.js", "vite/hot-swap/runtime.js", "web-apis/animation/animations/context.js"];

test("a burst of writes to the package's build folder is held, and taken as one batch once the build's stamp is back", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "package-build-"));
  const folder = path.join(root, "dist");
  mkdirSync(path.join(root, path.dirname(BUILD_STAMP)), { recursive: true });
  const batches: (readonly string[])[] = [];
  const { hold } = packageBuildBatch({
    onBuilt: files => batches.push(files),
    onAbandoned: () => assert.fail("the build was abandoned"),
    folders: () => [folder]
  });

  const held = BURST.map(name => hold(path.join(folder, name)));
  const outside = hold(path.join(root, "app.js"));
  await sleep(BUILD_SETTLE_MILLISECONDS * 3);

  assert.deepEqual(held, BURST.map(() => true));
  assert.equal(outside, false);
  assert.deepEqual(batches, []);

  writeFileSync(path.join(root, BUILD_STAMP), "stamp");
  await sleep(BUILD_SETTLE_MILLISECONDS * 3);

  assert.deepEqual(batches, [BURST.map(name => path.join(folder, name))]);
  rmSync(root, {
    recursive: true,
    force: true
  });
});

test("an installed package, with no build stamp, is taken once its writes have settled", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "package-build-"));
  const folder = path.join(root, "dist");
  const batches: (readonly string[])[] = [];
  const { hold } = packageBuildBatch({
    onBuilt: files => batches.push(files),
    onAbandoned: () => assert.fail("the build was abandoned"),
    folders: () => [folder]
  });

  for (const name of BURST) {
    hold(path.join(folder, name));
    await sleep(BUILD_SETTLE_MILLISECONDS / 4);
  }

  assert.deepEqual(batches, []);
  await sleep(INSTALL_QUIET_MILLISECONDS + BUILD_SETTLE_MILLISECONDS * 2);

  assert.equal(batches.length, 1);
  rmSync(root, {
    recursive: true,
    force: true
  });
});

function installedWithManifest() {
  const root = mkdtempSync(path.join(tmpdir(), "package-build-"));
  const folder = path.join(root, "dist");
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "index.js"), "123456");
  writeFileSync(path.join(folder, "late.js"), "1234");
  writeFileSync(
    path.join(folder, BUILD_MANIFEST_FILE), JSON.stringify({
    version: "1.0.0",
    unpublished: [],
    folders: measureFolders({
      distFolder: folder,
      unpublished: []
    })
  })
  );
  rmSync(path.join(folder, "late.js"));
  return {
    root,
    folder
  };
}

test("an installed package that ships a build manifest is taken once every file has its size, not when its writes pause", async () => {
  const { root, folder } = installedWithManifest();
  const batches: (readonly string[])[] = [];
  const { hold } = packageBuildBatch({
    onBuilt: files => batches.push(files),
    onAbandoned: () => assert.fail("the build was abandoned"),
    folders: () => [folder]
  });

  hold(path.join(folder, "index.js"));
  await sleep(BUILD_SETTLE_MILLISECONDS * 3);
  assert.deepEqual(batches, [], "taken while a file was missing");

  writeFileSync(path.join(folder, "late.js"), "1234");
  await sleep(BUILD_SETTLE_MILLISECONDS * 3);
  assert.equal(batches.length, 1);
  rmSync(root, {
    recursive: true,
    force: true
  });
});

test("an ordinary save does not check a package against its manifest while no write of it is pending", async () => {
  const { root, folder } = installedWithManifest();
  const started = Date.now();
  await packageBuilt({ folders: () => [folder] });
  assert.ok(Date.now() - started < BUILD_SETTLE_MILLISECONDS, "waited for a file that is not coming");
  rmSync(root, {
    recursive: true,
    force: true
  });
});
