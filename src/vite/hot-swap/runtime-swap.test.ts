import { startSwapHarnessWith } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";
import type { Plugin } from "vite";

// A rebuild of the package evaluates the hot swap runtime again under the
// running app. A module in an import loop with it (as a half written build's
// `#src/` import made) calls in before its class is initialised; the swap must
// still apply, and a failure must not poison the modules a later save needs.

const RUNTIME_FILE = path.join(import.meta.dirname, "runtime.ts").replaceAll(path.sep, "/");
const LOOP_NAME = "loop.js";
let loopImport: string | undefined;
let harness: Awaited<ReturnType<typeof startSwapHarnessWith>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

// The runtime imports `loopImport` last, as the half written build's runtime
// imported a module that the swap rewrites to import the runtime.
const loopPlugin: Plugin = {
  name: "test:runtime-loop",
  transform(code, id) {
    const isRuntime = id.replaceAll(path.sep, "/") === RUNTIME_FILE && loopImport !== undefined;
    return isRuntime ? `${code}\nimport ${JSON.stringify(loopImport)};\n` : null;
  }
};

function runtimeUrl() {
  const [node] = active().runner.evaluatedModules.getModulesByFile(RUNTIME_FILE) ?? [];
  assert.ok(node !== undefined);
  return node.url;
}

// The runtime evaluates again with the loop in place, as a rebuild makes it.
async function rebuildRuntimeWithLoop() {
  loopImport = path.join(active().root, LOOP_NAME).replaceAll(path.sep, "/");
  const environment = Object.values(active().server.environments).find(candidate => candidate.moduleGraph.getModulesByFile(RUNTIME_FILE) !== undefined);
  for (const node of environment?.moduleGraph.getModulesByFile(RUNTIME_FILE) ?? []) {
    environment?.moduleGraph.invalidateModule(node);
  }

  const failure = await active().runner.evaluateAgain(runtimeUrl());
  loopImport = undefined;
  return failure;
}

before(async () => {
  harness = await startSwapHarnessWith({
    name: "runtime-swap",
    config: {
      plugins: [loopPlugin]
    }
  });
  await active().settle();
});

after(async () => {
  await harness?.close();
});

test("the runtime swapped in a loop with a module it serves still serves the swap, and a later save applies", async () => {
  const file = active().write({
    name: "app.js",
    code: "export function label() { return \"before\"; }\n"
  });
  const app = await active().runner.import<{ label: () => string }>(file);
  active().write({
    name: LOOP_NAME,
    code: "export function looped() { return 1; }\n"
  });

  const failure = await rebuildRuntimeWithLoop();

  assert.equal(failure, undefined);
  await active().edit({
    file,
    code: "export function label() { return \"after\"; }\n"
  });
  assert.equal(app.label(), "after");
});

test("a module that fails while it swaps keeps the code it had, and a later save of another module applies", async () => {
  const broken = active().write({
    name: "broken.js",
    code: "export function value() { return 1; }\n"
  });
  const other = active().write({
    name: "other.js",
    code: "export function value() { return \"before\"; }\n"
  });
  const { value } = await active().runner.import<{ value: () => number }>(broken);
  const otherModule = await active().runner.import<{ value: () => string }>(other);
  const logged = active().logged(/boom/u);

  active().write({
    name: "broken.js",
    code: "export function value() { return 2; }\nthrow new Error(\"boom\");\n"
  });
  await logged;

  const again = await active().runner.import<{ value: () => number }>(broken);
  assert.equal(again.value(), 1);
  assert.equal(value(), 1);
  await active().edit({
    file: other,
    code: "export function value() { return \"after\"; }\n"
  });
  assert.equal(otherModule.value(), "after");
});
