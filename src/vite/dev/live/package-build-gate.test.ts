import { BUILD_STAMP } from "#src/vite/dev/live/package-build.js";
import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { startSwapHarnessWith } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// The live app's 21:38 build, again: the stamp removed, nine of the package's
// files written over a few seconds (one of them a file Node loads itself),
// a long pause, then the stamp back. Nothing swaps until the stamp is back,
// then the build swaps as one batch.

const FILE_COUNT = 8;
const WRITE_INTERVAL_MILLISECONDS = 350;
// Many times the dev server's settle delays: a build this quiet halfway is still under way.
const BUILD_PAUSE_MILLISECONDS = 10_000;
const AFTER_STAMP_MILLISECONDS = 3000;
const SWAP_REPORT = /swapped \d+ module/u;
let harness: Awaited<ReturnType<typeof startSwapHarnessWith>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  harness = await startSwapHarnessWith({
    name: "package-build-gate",
    isNative: file => file.endsWith(".cjs")
  });
  await active().settle();
});

after(async () => {
  delete process.env[PACKAGE_FOLDERS_VARIABLE];
  await harness?.close();
});

test("a package build is taken only once its stamp is back, as one batch, whatever it writes meanwhile", async () => {
  const lib = path.join(active().root, "pkg", "lib");
  const stamp = path.join(active().root, "pkg", BUILD_STAMP);
  mkdirSync(lib, { recursive: true });
  mkdirSync(path.dirname(stamp), { recursive: true });
  writeFileSync(stamp, "built");
  process.env[PACKAGE_FOLDERS_VARIABLE] = lib;
  const names = Array.from({ length: FILE_COUNT }, (_, i) => `part${i}.js`);
  const code = (version: number) => names.map(name => active().write({
    name: `pkg/lib/${name}`,
    code: `export function version() { return ${version}; }\n`
  }));
  code(1);
  active().write({
    name: "pkg/lib/native.cjs",
    code: "exports.version = 1;\n"
  });
  const entry = active().write({
    name: "app.js",
    code: `${names.map((name, i) => `import { version as v${i} } from "./pkg/lib/${name}";`).join("\n")}\nimport native from "./pkg/lib/native.cjs";\nexport function versions() { return [${names.map((_, i) => `v${i}()`).join(", ")}, native.version]; }\n`
  });
  const app = await active().runner.import<{ versions: () => number[] }>(entry);
  await active().settle();
  active().lines.length = 0;

  rmSync(stamp);
  for (const name of names) {
    active().write({
      name: `pkg/lib/${name}`,
      code: "export function version() { return 2; }\n"
    });
    await sleep(WRITE_INTERVAL_MILLISECONDS);
  }

  active().write({
    name: "pkg/lib/native.cjs",
    code: "exports.version = 2;\n"
  });
  await sleep(BUILD_PAUSE_MILLISECONDS);

  assert.deepEqual(active().lines.filter(line => SWAP_REPORT.test(line)), [], "a swap went out before the build finished");
  assert.deepEqual(app.versions(), [...names.map(() => 1), 1]);

  writeFileSync(stamp, "built");
  await active().logged(SWAP_REPORT);
  await sleep(AFTER_STAMP_MILLISECONDS);

  assert.equal(active().lines.filter(line => SWAP_REPORT.test(line)).length, 1, active().lines.join("\n"));
  assert.deepEqual(app.versions().slice(0, FILE_COUNT), names.map(() => 2));
});
