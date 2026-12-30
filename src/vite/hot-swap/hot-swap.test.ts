import { createWindowModuleRunner, LOG_EVENT, SWAPPED_EVENT } from "#src/vite/dev/runner.js";
import { startModuleServer } from "#src/vite/dev/server.js";
import { swapReports } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { MessageChannel } from "node:worker_threads";
import { z } from "zod";

// A real dev server and module runner over a MessagePort, as the window has
// them: a module is imported, its file rewritten, and the test waits for the
// runner to say the swap applied (or failed).

const SWAP_DEADLINE_MILLISECONDS = 15_000;
// The watcher sees a file written in the same instant it started watching
// as part of its first scan, not as a change.
const WATCH_SETTLE_MILLISECONDS = 500;

const logSchema = z.object({
  type: z.literal("custom"),
  event: z.literal(LOG_EVENT),
  data: z.string()
});
const swappedSchema = z.object({
  files: z.array(z.string())
});

let root = "";
let channel = new MessageChannel();
let server: Awaited<ReturnType<typeof startModuleServer>> | null = null;
let runner: ReturnType<typeof createWindowModuleRunner>["runner"] | null = null;
const logLines: string[] = [];

function fileOf(name: string) {
  return path.join(root, name);
}

function write({ name, code }: {
  name: string;
  code: string;
}) {
  writeFileSync(fileOf(name), code);
}

function activeRunner() {
  assert.ok(runner !== null);
  return runner;
}

async function load<TModule>(name: string) {
  return activeRunner().import<TModule>(fileOf(name));
}

function nextSwap(file: string) {
  const { hmrClient } = activeRunner();
  assert.ok(hmrClient !== undefined);
  return new Promise<string[]>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no swap arrived")), SWAP_DEADLINE_MILLISECONDS);
    hmrClient.customListenersMap.set(SWAPPED_EVENT, [
      (data: unknown) => {
        if (!swapReports({
          data,
          file
        })) {
          return;
        }

        clearTimeout(timer);
        resolve(swappedSchema.parse(data).files);
      }
    ]);
  });
}

async function edit({ name, code }: {
  name: string;
  code: string;
}) {
  const swapped = nextSwap(fileOf(name));
  write({
    name,
    code
  });
  return swapped;
}

function nextLog(pattern: RegExp) {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no log line matched ${pattern}`)), SWAP_DEADLINE_MILLISECONDS);
    const poll = setInterval(() => {
      const line = logLines.find(candidate => pattern.test(candidate));
      if (line !== undefined) {
        clearInterval(poll);
        clearTimeout(timer);
        resolve(line);
      }
    }, WATCH_SETTLE_MILLISECONDS / 10);
  });
}

const COUNTER_V1 = `export let count = 0;
export const registry = new Map<string, number>();
export const LIMIT: number = 1;
export function increment() {
  count += LIMIT;
  registry.set("count", count);
  return count;
}
export const describe = () => \`v1 \${count}\`;
`;

const COUNTER_V2 = COUNTER_V1.replace("LIMIT: number = 1", "LIMIT: number = 10").replace("`v1", "`v2");

const USES = `import { describe } from "./counter.ts";
export const held = { describe };
export function describeLater() {
  return describe();
}
`;

const SHAPE_V1 = `export class Shape {
  static kind = "v1";
  area() {
    return 1;
  }
}
`;

const GREET_V1 = `export default function () {
  return "hello";
}
`;

const FRAGILE_V1 = `export function value() {
  return 1;
}
`;

// It handles its own updates (it declines them), so the hot swap does not make
// it accept itself, and with no importer to accept it, a change is a full reload.
const PLAIN_V1 = `// import.meta.hot.decline() is the module's own business
export const value = 1;
`;

// Private fields, methods, accessors, statics and the \`in\` test, written
// without semicolons.
const SEALED_V1 = `export class Sealed {
  static #made = 0
  #count = 0
  #step() {
    this.#count++
  }
  get #label() {
    return "v1"
  }
  static make() {
    this.#made++
    return new this()
  }
  static made() {
    return this.#made
  }
  static is(value: object) {
    return #count in value
  }
  run() {
    this.#step()
    return this.#label + " " + this?.#count
  }
}
`;

// A rune module: its signals are made by calls, so they are kept.
const RUNES_V1 = `let count = $state(0);
export const items = $state<string[]>([]);
export function add(item: string) {
  count += 1;
  items.push(item);
}
export function read() {
  return \`v1 \${count}\`;
}
`;

// It declines updates and undoes what it made: the log is kept, the handle
// its dispose callback stops is made again.
const OWN_V1 = `export const log = new Array<string>();
export const timer = Object.assign({ stopped: false });
function stop() {
  timer.stopped = true;
}
export function version() {
  return 1;
}
if (import.meta.hot) {
  import.meta.hot.decline();
  import.meta.hot.dispose(stop);
}
`;

before(async () => {
  // Inside the repository, so that a rune module finds Svelte's runtime.
  const parent = path.join(import.meta.dirname, "..", "..", "..", ".verify");
  mkdirSync(parent, { recursive: true });
  root = realpathSync.native(mkdtempSync(path.join(parent, "hot-swap-")));
  write({
    name: "runes.svelte.ts",
    code: RUNES_V1
  });
  write({
    name: "sealed.ts",
    code: SEALED_V1
  });
  write({
    name: "own.ts",
    code: OWN_V1
  });
  write({
    name: "counter.ts",
    code: COUNTER_V1
  });
  write({
    name: "uses.ts",
    code: USES
  });
  write({
    name: "shape.ts",
    code: SHAPE_V1
  });
  write({
    name: "greet.ts",
    code: GREET_V1
  });
  write({
    name: "fragile.ts",
    code: FRAGILE_V1
  });
  write({
    name: "plain.ts",
    code: PLAIN_V1
  });
  channel = new MessageChannel();
  channel.port1.on("message", (message: unknown) => {
    const line = logSchema.safeParse(message);
    if (line.success) {
      logLines.push(line.data.data);
    }
  });
  server = await startModuleServer({
    root,
    port: channel.port1
  });
  runner = createWindowModuleRunner(channel.port2).runner;
  await new Promise(resolve => setTimeout(resolve, WATCH_SETTLE_MILLISECONDS));
});

after(async () => {
  await runner?.close();
  await server?.close();
  channel.port1.close();
  channel.port2.close();
  rmSync(root, {
    recursive: true,
    force: true
  });
});

interface Counter {
  count: number;
  registry: Map<string, number>;
  LIMIT: number;
  increment: () => number;
  describe: () => string;
}

interface Uses {
  held: { describe: () => string };
  describeLater: () => string;
}

test("a function keeps its identity, an old importer runs the new code, state survives and literals update", async () => {
  const counter = await load<Counter>("counter.ts");
  const uses = await load<Uses>("uses.ts");
  const { describe, registry } = counter;
  counter.increment();
  counter.increment();
  assert.equal(uses.describeLater(), "v1 2");

  const files = await edit({
    name: "counter.ts",
    code: COUNTER_V2
  });
  assert.deepEqual(files, [fileOf("counter.ts")]);

  // The importer did not evaluate again, and holds what it imported.
  assert.equal(uses.held.describe, describe);
  assert.equal(counter.describe, describe);
  assert.equal(uses.describeLater(), "v2 2");
  assert.equal(describe(), "v2 2");
  // Its source is the newest code, for an eval'd worker built from it
  assert.match(String(describe), /`v2/u);
  // `let` and the `const` made by a call keep their values; the literal is the new one.
  assert.equal(counter.count, 2);
  assert.equal(counter.registry, registry);
  assert.equal(registry.get("count"), 2);
  assert.equal(counter.LIMIT, 10);
  assert.equal(counter.increment(), 12);
});

interface ShapeClass {
  readonly kind: string;
  new (): {
    area: () => number;
  };
}

// The module's export is named as the class is.
type ShapeModule = Record<"Shape", ShapeClass>;

test("a class swaps: one identity, new instances and old ones run the new methods, instanceof and statics hold", async () => {
  const shapes = await load<ShapeModule>("shape.ts");
  const shape = shapes.Shape;
  const old = new shape();
  assert.equal(old.area(), 1);

  await edit({
    name: "shape.ts",
    code: SHAPE_V1.replace("return 1", "return 2").replace("\"v1\"", "\"v2\"")
  });

  assert.equal(shapes.Shape, shape);
  assert.equal(new shape().area(), 2);
  assert.equal(old.area(), 2);
  assert.ok(old instanceof shape);
  assert.ok(new shape() instanceof shape);
  assert.equal(shape.kind, "v2");
});

test("a member installed on a class's prototype at run time survives a swap of the class, on new and old instances", async () => {
  write({
    name: "installed-shape.ts",
    code: SHAPE_V1
  });
  const shapes = await load<ShapeModule>("installed-shape.ts");
  const shape = shapes.Shape;
  const old = new shape();
  const prototype: object = Object.getPrototypeOf(old);
  Object.defineProperty(prototype, "installed", {
    configurable: true,
    value: () => "installed"
  });

  await edit({
    name: "installed-shape.ts",
    code: SHAPE_V1.replace("return 1", "return 3")
  });

  const fresh = new shape();
  assert.equal(fresh.area(), 3);
  assert.equal(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(fresh), "installed")?.value?.(), "installed");
  assert.equal(Object.getOwnPropertyDescriptor(prototype, "installed")?.value?.(), "installed");
});

test("a default export swaps behind the same identity", async () => {
  const greet = await load<{ default: () => string }>("greet.ts");
  const greeting = greet.default;
  assert.equal(greeting(), "hello");
  assert.equal(greeting.name, "default");

  await edit({
    name: "greet.ts",
    code: GREET_V1.replace("hello", "hi")
  });

  assert.equal(greet.default, greeting);
  assert.equal(greeting(), "hi");
});

test("a swap whose new code throws keeps the old code and says where it threw", async () => {
  const fragile = await load<{ value: () => number }>("fragile.ts");
  const { value } = fragile;
  assert.equal(value(), 1);

  write({
    name: "fragile.ts",
    code: `${FRAGILE_V1.replace("return 1", "return 2")}throw new Error("broken on purpose");\n`
  });
  const line = await nextLog(/broken on purpose/u);

  assert.match(line, /fragile\.ts:4:\d+: broken on purpose/u);
  assert.match(line, /not applied/u);
  // Past the microtask the rollback runs in.
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(value(), 1);
  assert.equal(fragile.value, value);
});

test("a change no module accepts evaluates again in place, never through the entry", async () => {
  const plain = await load<{ value: number }>("plain.ts");
  assert.equal(plain.value, 1);

  const files = await edit({
    name: "plain.ts",
    code: PLAIN_V1.replace("= 1", "= 2")
  });

  assert.deepEqual(files, [fileOf("plain.ts")]);
  assert.equal(plain.value, 2);
});

interface Runes {
  items: string[];
  add: (item: string) => void;
  read: () => string;
}

test("a runes module swaps and keeps its state", async () => {
  const runes = await load<Runes>("runes.svelte.ts");
  const { add, read, items } = runes;
  add("a");

  await edit({
    name: "runes.svelte.ts",
    code: RUNES_V1.replace("v1", "v2")
  });

  assert.equal(read(), "v2 1");
  add("b");
  assert.equal(read(), "v2 2");
  assert.equal(runes.items, items);
  assert.deepEqual([...items], ["a", "b"]);
});

interface Own {
  log: string[];
  timer: { stopped: boolean };
  version: () => number;
}

test("a module with its own hot handling keeps its state, and makes again what it disposes", async () => {
  const own = await load<Own>("own.ts");
  const { log, timer, version } = own;
  log.push("kept");

  await edit({
    name: "own.ts",
    code: OWN_V1.replace("return 1", "return 2")
  });

  assert.equal(own.log, log);
  assert.deepEqual(log, ["kept"]);
  assert.equal(version(), 2);
  assert.notEqual(own.timer, timer);
  assert.equal(own.timer.stopped, false);
});

interface SealedClass {
  make: () => { run: () => string };
  made: () => number;
  is: (value: object) => boolean;
}

test("an object with #private members runs the new methods and keeps its fields", async () => {
  const module = await load<Record<"Sealed", SealedClass>>("sealed.ts");
  const sealed = module.Sealed;
  const old = sealed.make();
  assert.equal(old.run(), "v1 1");

  await edit({
    name: "sealed.ts",
    code: SEALED_V1.replace("\"v1\"", "\"v2\"").replace("this.#count++", "this.#count += 10")
  });

  assert.equal(old.run(), "v2 11");
  assert.ok(sealed.is(old));
  assert.equal(sealed.is({}), false);
  assert.equal(sealed.make().run(), "v2 10");
});
