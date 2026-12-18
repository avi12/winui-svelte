import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/plugin.js";
import { PACKAGE_RESTART_MESSAGE } from "#src/vite/hot-swap/runtime.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";

// A module of the package an app is built on (the harness's folder stands in
// for winui-svelte's own dist) swaps without resetting the registries it
// holds, or says that it cannot.

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  process.env[PACKAGE_FOLDERS_VARIABLE] = path.join(import.meta.dirname, "..", "..", "..", ".verify");
  harness = await startSwapHarness("package-modules");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

interface PoolClass {
  members: Set<string>;
  new (): { size: () => number };
}

interface Registry {
  controls: Map<string, unknown>;
  handlers: Record<string, string>;
  registerControls: (winui: Record<string, unknown>) => void;
  isControlClass: (value: unknown) => boolean;
  describe: () => string;
}

// The shape of renderer/host/core/registry.ts: a Map filled at mount, a record, and a class check.
const REGISTRY_V1 = `export const controls = new Map();
export const handlers = {};
export function registerControls(winui) {
  for (const [name, value] of Object.entries(winui)) {
    controls.set(name.toLowerCase(), value);
  }
}
export function isControlClass(value) {
  return typeof value === "function" && "prototype" in value;
}
export function describe() {
  return "v1 " + controls.size;
}
`;

test("a swap of a package module keeps the controls registered at mount", async () => {
  const file = active().write({
    name: "registry.js",
    code: REGISTRY_V1
  });
  const registry = await active().runner.import<Registry>(file);
  class StackPanel {}
  registry.registerControls({ StackPanel });
  registry.handlers["click"] = "kept";
  const { controls, handlers } = registry;

  await active().edit({
    file,
    code: REGISTRY_V1.replace("\"v1 \"", "\"v2 \"")
  });

  assert.equal(registry.describe(), "v2 1");
  assert.equal(registry.controls, controls);
  assert.equal(registry.controls.get("stackpanel"), StackPanel);
  assert.equal(registry.handlers, handlers);
  assert.equal(handlers["click"], "kept");
  const reloaded = await active().runner.import<Registry>(file);
  assert.equal(reloaded.controls.size, 1);
  assert.ok(reloaded.isControlClass(StackPanel));
});

test("a swap that would reset a package module's registry is refused with its reason", async () => {
  const file = active().write({
    name: "refused.js",
    code: "export const controls = new Map();\nexport function size() { return controls.size; }\n"
  });
  const refused = await active().runner.import<{
    controls: Map<string, unknown>;
    size: () => number;
  }>(file);
  refused.controls.set("kept", true);
  const logged = active().logged(new RegExp(`${PACKAGE_RESTART_MESSAGE}: the initialiser of controls changed`, "u"));

  active().write({
    name: "refused.js",
    code: "export const controls = new Map([[\"seed\", 1]]);\nexport function size() { return controls.size + 100; }\n"
  });
  await logged;

  assert.equal(refused.size(), 1);
  assert.equal(refused.controls.get("kept"), true);
});

test("a package module whose class holds static state is refused", async () => {
  const code = "export class pool {\n  static members = new Set();\n  size() { return pool.members.size; }\n}\n";
  const file = active().write({
    name: "pool.js",
    code
  });
  const { pool } = await active().runner.import<{ pool: PoolClass }>(file);
  pool.members.add("kept");
  const logged = active().logged(new RegExp(`${PACKAGE_RESTART_MESSAGE}: class pool holds static state`, "u"));

  active().write({
    name: "pool.js",
    code: code.replace("size()", "count()")
  });
  await logged;

  assert.equal(new pool().size(), 1);
});
