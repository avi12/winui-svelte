import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";

// A class with #private members swaps while instances made before the swap
// keep their state and run the new methods, for the app's modules and for the
// package's (the harness folder stands in for winui-svelte's dist).

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

before(async () => {
  harness = await startSwapHarness("private-swap");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

interface Counter {
  readonly total: number;
  add: (value: number) => number;
  has: (other: object) => boolean;
}

const COUNTER_V1 = `export class counter {
  #total = 0;
  #scale(value) { return value * 1; }
  static #made = 0;
  constructor() { counter.#made += 1; }
  get total() { return this.#total; }
  add(value) { this.#total += this.#scale(value); return this.#total; }
  has(other) { return #total in other; }
}
`;

const COUNTER_V2 = COUNTER_V1.replace("value * 1", "value * 10");

async function swapCounter({ name, folder }: {
  name: string;
  folder: string;
}) {
  const file = active().write({
    name: `${folder}${name}`,
    code: COUNTER_V1
  });
  const module = await active().runner.import<{ counter: new () => Counter }>(file);
  const old = new module.counter();
  old.add(2);
  await active().edit({
    file,
    code: COUNTER_V2
  });
  return {
    old,
    module
  };
}

test("an object made before a swap keeps its #private field and runs a new #private method", async () => {
  const { old, module } = await swapCounter({
    name: "counter.js",
    folder: ""
  });

  assert.equal(old.total, 2);
  assert.equal(old.add(1), 12);
  assert.equal(new module.counter().add(1), 10);
});

test("#x in object holds across a swap, for old and new instances", async () => {
  const { old, module } = await swapCounter({
    name: "brand.js",
    folder: ""
  });
  const made = new module.counter();

  assert.ok(old.has(made));
  assert.ok(made.has(old));
  assert.ok(!old.has({}));
});

test("a package module's #private members swap the same way", async () => {
  mkdirSync(path.join(active().root, "pkg"), { recursive: true });
  process.env[PACKAGE_FOLDERS_VARIABLE] = path.join(active().root, "pkg");
  const { old, module } = await swapCounter({
    name: "counter.js",
    folder: "pkg/"
  });

  assert.equal(old.add(1), 12);
  assert.equal(new module.counter().add(1), 10);
});

test("a Svelte class with $state fields swaps with its state kept", async () => {
  const code = "export class channel {\n  #label = \"a\";\n  count = $state(0);\n  bump() { this.count += 1; return this.#label + this.count; }\n}\n";
  const file = active().write({
    name: "channel.svelte.js",
    code
  });
  const { channel } = await active().runner.import<{ channel: new () => {
     count: number;
     bump: () => string 
  } }>(file);
  const old = new channel();
  old.bump();

  await active().edit({
    file,
    code: code.replace("this.#label + this.count", "this.#label + \"!\" + this.count")
  });

  assert.equal(old.bump(), "a!2");
  assert.equal(old.count, 2);
});
