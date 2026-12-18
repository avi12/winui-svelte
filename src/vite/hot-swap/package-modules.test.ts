import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";

// A module of the package an app is built on (the harness's folder stands in
// for winui-svelte's own dist) swaps without resetting the registries it
// holds, even when an initialiser or a class with static state changed.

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
  new (): {
    size: () => number;
    count: () => number;
  };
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

test("a changed initialiser of a kept Map keeps its identity and its entries, and takes the new seed", async () => {
  const file = active().write({
    name: "migrated.js",
    code: "export const controls = new Map();\nexport function size() { return controls.size; }\n"
  });
  const migrated = await active().runner.import<{
    controls: Map<string, unknown>;
    size: () => number;
  }>(file);
  migrated.controls.set("kept", true);
  const { controls } = migrated;

  await active().edit({
    file,
    code: "export const controls = new Map([[\"seed\", 1]]);\nexport function size() { return controls.size + 100; }\n"
  });

  assert.equal(migrated.size(), 102);
  assert.equal(migrated.controls, controls);
  assert.equal(controls.get("kept"), true);
  assert.equal(controls.get("seed"), 1);
});

function shapesCode({ extra, label }: {
  extra: string;
  label: string;
}) {
  return `export const bag = { count: 0${extra} };
export const list = [];
class Counter { constructor() { this.total = 0; } read() { return "${label} " + this.total; } }
export const counter = new Counter();
`;
}

test("a changed object, array and class instance initialiser keeps the old objects", async () => {
  const file = active().write({
    name: "shapes.js",
    code: shapesCode({
      extra: "",
      label: "old"
    })
  });
  const shapes = await active().runner.import<{
    bag: Record<string, number>;
    list: number[];
    counter: {
       total: number;
       read: () => string 
    };
  }>(file);
  shapes.bag["count"] = 7;
  shapes.list.push(1, 2);
  shapes.counter.total = 5;
  const { bag, list, counter } = shapes;

  await active().edit({
    file,
    code: shapesCode({
      extra: ", extra: 3",
      label: "new"
    })
  });

  assert.equal(shapes.bag, bag);
  assert.deepEqual({ ...bag }, {
    count: 7,
    extra: 3
  });
  assert.equal(shapes.list, list);
  assert.deepEqual(list, [1, 2]);
  assert.equal(shapes.counter, counter);
  assert.equal(counter.read(), "new 5");
});

test("a changed initialiser of a primitive let is re-initialised, seen through the live binding", async () => {
  const file = active().write({
    name: "primitive.js",
    code: "export let level = 1;\nexport function bump() { level += 1; }\n"
  });
  const primitive = await active().runner.import<{
    level: number;
    bump: () => void;
  }>(file);
  primitive.bump();

  await active().edit({
    file,
    code: "export let level = 10;\nexport function bump() { level += 1; }\n"
  });

  assert.equal(primitive.level, 10);
});

test("installed state in a let with no initialiser is kept when its module swaps, as the animations context is", async () => {
  const code = ({ message }: { message: string }) => `export let context;
export function setContext(value) { context = value; }
export function requireContext() { if (!context) { throw new Error("${message}"); } return context; }
`;
  const file = active().write({
    name: "installed.js",
    code: code({ message: "not installed" })
  });
  const installed = await active().runner.import<{
    setContext: (value: object) => void;
    requireContext: () => object;
  }>(file);
  const context = { installed: true };
  installed.setContext(context);

  await active().edit({
    file,
    code: code({ message: "Animations are not installed" })
  });

  assert.equal(installed.requireContext(), context);
});

test("a changed weak collection keeps the old object", async () => {
  const file = active().write({
    name: "weak.js",
    code: "export const owners = new WeakMap();\n"
  });
  const weak = await active().runner.import<{ owners: WeakMap<object, string> }>(file);
  const key = {};
  weak.owners.set(key, "kept");
  const { owners } = weak;

  await active().edit({
    file,
    code: "export const owners = new WeakMap([[{}, \"x\"]]);\n"
  });

  assert.equal(weak.owners, owners);
  assert.equal(owners.get(key), "kept");
});

test("a package module whose class holds static state keeps it across a change", async () => {
  const code = "export class pool {\n  static members = new Set();\n  static label = \"v1\";\n  size() { return pool.members.size; }\n}\n";
  const file = active().write({
    name: "pool.js",
    code
  });
  const { pool } = await active().runner.import<{ pool: PoolClass & { label: string } }>(file);
  pool.members.add("kept");
  const { members } = pool;
  const instance = new pool();

  await active().edit({
    file,
    code: code.replace("size()", "count()").replace("v1", "v2")
  });

  assert.equal(pool.members, members);
  assert.equal(pool.members.size, 1);
  assert.equal(pool.label, "v1");
  assert.equal(instance.count(), 1);
});
