import { garbageCollector } from "#src/renderer/testing/hmr/saved-components.js";
import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

// A module the swap drops (nothing imports it any more) takes the timers it
// started with it, however often it was edited before, and in every other way
// its timers are the thread's own.

const TICK_MILLISECONDS = 5;
const WAIT_MILLISECONDS = 60;
// Longer than an edit takes to arrive
const PAUSE_MILLISECONDS = 1500;
const DEADLINE_MILLISECONDS = 10_000;
const PACKAGE_FOLDER = "package";
const WITHOUT_TICKER = "export const seen = false;\n";
const counts = new Map<string, number>();
let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

function countOf(name: string) {
  return counts.get(name) ?? 0;
}

// What a module of a test counts with
Object.assign(globalThis, {
  tick(name: string) {
    counts.set(name, countOf(name) + 1);
  }
});

/** The code of an interval that ticks as `name`. */
function intervalOf(name: string) {
  return `setInterval(() => tick(${JSON.stringify(name)}), ${TICK_MILLISECONDS})`;
}

/** Waits for what is to happen, on a machine however busy. */
async function until({ condition, what }: {
  condition: () => boolean;
  what: string;
}) {
  const deadline = Date.now() + DEADLINE_MILLISECONDS;
  while (!condition()) {
    assert.ok(Date.now() < deadline, what);
    await delay(1);
  }
}

/** Waits for `name` to tick again. */
function ticking(name: string) {
  const start = countOf(name);
  return until({
    condition: () => countOf(name) > start,
    what: `${name} ticks`
  });
}

/** How often `name` ticks from now on, in a while that is long against a tick. */
async function ticksOf(name: string) {
  const start = countOf(name);
  await delay(WAIT_MILLISECONDS);
  return countOf(name) - start;
}

function isLoaded(file: string) {
  return [...active().runner.evaluatedModules.idToModuleMap.values()].some(module => path.normalize(module.file) === file);
}

/** A module in a folder of its own, whose importer can drop it. */
async function importTicker({ name, code }: {
  name: string;
  code: string;
}) {
  mkdirSync(path.join(active().root, name), { recursive: true });
  const ticker = active().write({
    name: `${name}/ticker.js`,
    code
  });
  const parent = active().write({
    name: `${name}/parent.js`,
    code: "import * as ticker from \"./ticker.js\";\nexport const seen = ticker;\n"
  });
  const { seen } = await active().runner.import<{ seen: Record<string, (...values: unknown[]) => unknown> }>(parent);
  return {
    ticker,
    exports: seen,
    edit: (next: string) => active().edit({
      file: ticker,
      code: next
    }),
    async remove() {
      await active().edit({
        file: parent,
        code: WITHOUT_TICKER
      });
      // The server names what it dropped in a message of its own
      await until({
        condition: () => !isLoaded(ticker),
        what: "the module is removed"
      });
    }
  };
}

before(async () => {
  harness = await startSwapHarness("owned-timers");
  process.env[PACKAGE_FOLDERS_VARIABLE] = path.join(active().root, PACKAGE_FOLDER);
  await active().settle();
});

after(async () => {
  delete process.env[PACKAGE_FOLDERS_VARIABLE];
  await harness?.close();
});

test("a removed module's interval and timeout stop", async () => {
  const { remove } = await importTicker({
    name: "removed",
    code: `${intervalOf("removed")};\nsetTimeout(() => tick("late"), ${PAUSE_MILLISECONDS});\n`
  });
  await ticking("removed");

  await remove();
  const late = countOf("late");

  assert.equal(await ticksOf("removed"), 0);
  await delay(PAUSE_MILLISECONDS);
  assert.equal(countOf("late"), late);
});

// What the module is edited to before it is removed, after the interval its first evaluation started
const EDITS: Readonly<Record<string, string>> = {
  "another line": "export const version = 2;",
  "a timeout beside its interval": "setTimeout(() => undefined, 1);",
  "a dispose callback that clears another interval": "const other = setInterval(() => undefined, 1);\nimport.meta.hot.dispose(() => clearInterval(other));",
  "a prune callback": "import.meta.hot.prune(() => undefined);"
};

for (const [title, code] of Object.entries(EDITS)) {
  test(`a module edited to have ${title} takes the interval it started before`, async () => {
    const name = title.replaceAll(" ", "-");
    const first = `const timer = ${intervalOf(name)};\n`;
    const { edit, remove } = await importTicker({
      name,
      code: first
    });
    await edit(`${first}${code}\n`);
    await ticking(name);

    await remove();

    assert.equal(await ticksOf(name), 0);
  });
}

test("a module edited to have no timer takes the interval it started before", async () => {
  const { edit, remove } = await importTicker({
    name: "timerless",
    code: `const timer = ${intervalOf("timerless")};\n`
  });
  await edit("export const version = 2;\n");
  await edit("export const version = 3;\nimport.meta.hot.prune(() => undefined);\n");
  await ticking("timerless");

  await remove();

  assert.equal(await ticksOf("timerless"), 0);
});

test("a module's own prune callback runs, and its timers stop", async () => {
  const { remove } = await importTicker({
    name: "pruning",
    code: `${intervalOf("pruning")};\nimport.meta.hot.prune(() => tick("pruned"));\n`
  });

  await remove();

  assert.equal(await ticksOf("pruning"), 0);
  assert.equal(countOf("pruned"), 1);
});

test("a timer a dispose callback starts still runs", async () => {
  const { remove } = await importTicker({
    name: "disposing",
    code: `${intervalOf("disposing")};\nimport.meta.hot.dispose(() => { setTimeout(() => tick("closed"), ${TICK_MILLISECONDS}); });\n`
  });

  await remove();

  await until({
    condition: () => countOf("closed") === 1,
    what: "the timer fires"
  });
});

test("a module removed after its graph was rebuilt takes its timers", async () => {
  const twice = active().write({
    name: "twice.js",
    code: "export const version = 1;\n"
  });
  const { remove } = await importTicker({
    name: "rebuilt",
    code: `const timer = ${intervalOf("rebuilt")};\n`
  });
  const { runner } = active();
  await runner.import(twice);
  // One file as two modules, which a swap answers with a new graph
  await runner.import(path.join(path.dirname(twice), "TWICE.js"));
  await active().edit({
    file: twice,
    code: "export const version = 2;\n"
  });
  await active().logged(/was rebuilt in place/u);
  await active().settle();
  assert.notEqual(active().runner, runner, "the graph has a new runner");

  await remove();

  assert.equal(await ticksOf("rebuilt"), 0);
});

// Each names the timer functions in a way that is not the thread's own timer, beside a use that is
const NAMES: Readonly<Record<string, string>> = {
  "imports a promise timer under another name": "import { setInterval as every } from \"node:timers/promises\";\nexport const kept = every;",
  "declares its own clearInterval": "function clearInterval() { return \"own\"; }\nexport const cleared = clearInterval();",
  "names a parameter after one": "export function start(first, setInterval) { return setInterval(first); }",
  "lists them in an object": "export const timers = { clearInterval, setInterval };",
  "writes of them in text": "// import { setInterval } from\nexport const text = `, setInterval `;"
};

for (const [title, code] of Object.entries(NAMES)) {
  test(`a module that ${title} still takes its interval`, async () => {
    const name = title.replaceAll(" ", "-");
    const { remove } = await importTicker({
      name,
      code: `${code}\n${intervalOf(name)};\n`
    });
    await ticking(name);

    await remove();

    assert.equal(await ticksOf(name), 0);
  });
}

test("a name the module declares is called as the module's own", async () => {
  const { exports } = await importTicker({
    name: "shadowed",
    code: "import { setTimeout } from \"node:timers/promises\";\nexport const wait = () => setTimeout(1, \"waited\");\nexport const local = (setInterval = value => value) => setInterval(\"local\");\nexport const late = () => setInterval(() => undefined, 1);\n"
  });

  assert.equal(await exports["wait"]?.(), "waited");
  assert.equal(exports["local"]?.(), "local");
});

test("a callback gets the timer as `this` and the arguments after the delay", async () => {
  await importTicker({
    name: "arguments",
    code: `setInterval(function (name) { clearInterval(this); tick(name); }, ${TICK_MILLISECONDS}, "once");\nsetTimeout(function (name) { tick(name + typeof this.refresh); }, 1, "timer ");\n`
  });

  await until({
    condition: () => countOf("once") > 0 && countOf("timer function") > 0,
    what: "both timers fire"
  });
  assert.equal(await ticksOf("once"), 0);
});

test("a handle keeps what a timer's handle can do", async () => {
  const { exports } = await importTicker({
    name: "handle",
    code: `import { promisify } from "node:util";
export const sleep = () => promisify(setTimeout)(1, "slept");
export const refused = () => setTimeout("code", 1);
export function disposed() { using timer = setInterval(() => tick("disposed"), 1); return timer.unref().hasRef(); }
`
  });

  assert.equal(await exports["sleep"]?.(), "slept");
  assert.throws(() => exports["refused"]?.(), { code: "ERR_INVALID_ARG_TYPE" });
  assert.equal(exports["disposed"]?.(), false);
  assert.equal(await ticksOf("disposed"), 0);
});

test("a timeout that refreshes itself is still the module's", async () => {
  const { remove } = await importTicker({
    name: "refreshed",
    code: `const beat = setTimeout(() => { tick("beat"); beat.refresh(); }, ${TICK_MILLISECONDS});\n`
  });
  await ticking("beat");

  await remove();

  assert.equal(await ticksOf("beat"), 0);
});

test("a timer that another module cleared is not held", async () => {
  const { exports } = await importTicker({
    name: "cleared",
    code: "export const start = () => setTimeout(() => undefined, 60_000);\n"
  });
  const timers = Array.from({ length: 50 }, () => {
    const timer: object = Object(exports["start"]?.());
    clearTimeout(Number(timer));
    return new WeakRef(timer);
  });
  const collect = garbageCollector();
  await delay(1);
  collect();

  const held = timers.filter(timer => timer.deref() !== undefined);
  assert.ok(held.length <= 1, `${held.length} of ${timers.length} timers are held`);
});

test("a wait another module is in ends when the module it waits with is removed", async () => {
  const { exports, remove } = await importTicker({
    name: "waiting",
    code: `export const pause = () => new Promise(resolve => setTimeout(resolve, ${PAUSE_MILLISECONDS}));
export function limit() {
  const late = Promise.withResolvers();
  setTimeout(() => late.resolve(), ${PAUSE_MILLISECONDS});
  return late.promise;
}
`
  });
  void Promise.resolve(exports["pause"]?.()).then(() => counts.set("paused", 1));
  void Promise.resolve(exports["limit"]?.()).then(() => counts.set("limited", 1));

  await remove();

  await until({
    condition: () => countOf("paused") + countOf("limited") > 1,
    what: "both waits end"
  });
});

test("a tick that was under way when its module was removed is the last", async () => {
  const { remove } = await importTicker({
    name: "polling",
    code: `import { setTimeout as sleep } from "node:timers/promises";
async function poll() {
  await sleep(${WAIT_MILLISECONDS});
  tick("polled");
  setTimeout(poll, 1);
}
setTimeout(poll, 1);
`
  });
  await ticking("polled");

  await remove();
  const polled = countOf("polled");
  await delay(PAUSE_MILLISECONDS);

  assert.ok(countOf("polled") <= polled + 1);
});

test("a function that starts a timer runs before its module has, in an import loop", async () => {
  active().write({
    name: "eager.js",
    code: "import { start } from \"./start.js\";\nexport const started = start();\n"
  });
  await active().runner.import(
          active().write({
    name: "start.js",
    code: "import \"./eager.js\";\nexport function start() { return setTimeout(tick, 1, \"eager\"); }\n"
  })
        );

  await until({
    condition: () => countOf("eager") === 1,
    what: "the timer fires"
  });
});

test("an interval a package's module runs for the app goes on when that module moves", async () => {
  const { exports, remove } = await importTicker({
    name: PACKAGE_FOLDER,
    code: `export const subscribe = listener => setInterval(listener, ${TICK_MILLISECONDS});\n`
  });
  const subscription = exports["subscribe"]?.(() => counts.set("heard", countOf("heard") + 1));

  await remove();

  await ticking("heard");
  clearInterval(Number(subscription));
});
