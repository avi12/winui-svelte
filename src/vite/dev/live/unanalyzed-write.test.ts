import path from "node:path";
import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// A new server generation has transformed an importer but not yet the file it
// imports; a write to that file must still reach the runner that evaluated it

const DEADLINE_MILLISECONDS = 10_000;
const POLL_MILLISECONDS = 25;
let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

declare global {
  var outerLoads: number | undefined;
}

interface Valued {
  readonly value: () => number;
}

before(async () => {
  harness = await startSwapHarness("unanalyzed-write");
  await active().settle();
});

after(async () => {
  delete process.env[PACKAGE_FOLDERS_VARIABLE];
  await harness?.close();
});

test("a write to a file the server has not analyzed yet is evaluated again", async () => {
  const inner = active().write({
    name: "inner.js",
    code: "export function inner() { return 1; }\n"
  });
  active().write({
    name: "outer.js",
    code: "import { inner } from \"./inner.js\";\nexport function value() { return inner(); }\nglobalThis.outerLoads = (globalThis.outerLoads ?? 0) + 1;\n"
  });
  const module = await active().runner.import<Valued>(path.join(active().root, "outer.js"));
  await active().settle();
  assert.equal(module.value(), 1);
  // What a generation that transformed only the importer holds of the file
  for (const environment of Object.values(active().server.environments)) {
    for (const node of environment.moduleGraph.getModulesByFile(inner.replaceAll("\\", "/")) ?? []) {
      const unanalyzed: { isSelfAccepting?: boolean | undefined } = node;
      unanalyzed.isSelfAccepting = false;
    }
  }

  writeFileSync(inner, "export function inner() { return 2; }\n");
  const deadline = Date.now() + DEADLINE_MILLISECONDS;
  while (module.value() !== 2 && Date.now() < deadline) {
    await sleep(POLL_MILLISECONDS);
  }

  assert.equal(module.value(), 2);
  assert.equal(globalThis.outerLoads, 1);
});
