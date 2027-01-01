import { onDevSwap } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport } from "#src/dev/runtime/swap-report.js";
import { withPinnedClosures } from "#src/dev/runtime/pinned-closures.js";
import { startSwapHarness } from "#test/support/swap-harness.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

// A real dev server and module runner: a module is imported, its file edited,
// and the closures it made before the edit are called after it.

let harness: Awaited<ReturnType<typeof startSwapHarness>> | null = null;

function active() {
  assert.ok(harness !== null);
  return harness;
}

const swaps: DevSwapReport[] = [];

before(async () => {
  onDevSwap(report => swaps.push(report));
  harness = await startSwapHarness("closure-swap");
  await active().settle();
});

after(async () => {
  await harness?.close();
});

interface Media {
  createMedia: (start: number) => {
    send: (value: number) => string;
    readonly total: number;
    tick: () => number;
  };
}

const MEDIA_V1 = `export function createMedia(start) {
  let total = start;
  return {
    send(value) { total += value; return "v1:" + total; },
    get total() { return total; },
    tick: () => total + 1
  };
}
`;

test("a closure made before a swap runs the new body, with the variables it had", async () => {
  const file = active().write({
    name: "media.js",
    code: MEDIA_V1
  });
  const media = await active().runner.import<Media>(file);
  const made = media.createMedia(10);
  assert.equal(made.send(1), "v1:11");

  await active().edit({
    file,
    code: MEDIA_V1.replace("\"v1:\" + total", "\"v2:\" + total").replace("total + 1", "total + 100")
  });

  assert.equal(made.send(1), "v2:12");
  assert.equal(made.total, 12);
  assert.equal(made.tick(), 112);
  const report = swaps.at(-1)?.closures;
  assert.deepEqual(report?.sites.map(entry => entry.site).sort(), ["createMedia>return.send", "createMedia>return.tick"]);
  assert.ok((report?.sites.find(entry => entry.site === "createMedia>return.send")?.closures ?? 0) >= 1);
  assert.deepEqual(swaps.at(-1)?.unswappable, []);
});

type ButtonModule = Record<"Button", new () => { press: () => string }> & {
  makeLater: () => () => Promise<string>;
};

const FIELD_V1 = `export class Button {
  label = "a";
  press = () => "v1 " + this.label;
}
export function makeLater() {
  return async () => {
    await new Promise(resolve => setTimeout(resolve, 150));
    return "v1";
  };
}
`;

test("an arrow field of an instance, and an async body that is already running", async () => {
  const file = active().write({
    name: "button.js",
    code: FIELD_V1
  });
  const module = await active().runner.import<ButtonModule>(file);
  const button = new module["Button"]();
  const later = module.makeLater();
  assert.equal(button.press(), "v1 a");
  const running = later();

  await active().edit({
    file,
    code: FIELD_V1.replaceAll("v1", "v2")
  });

  assert.equal(button.press(), "v2 a");
  assert.equal(await running, "v1");
  assert.equal(await later(), "v2");
});

const GROW_V1 = `export function make() {
  const base = 1;
  return { read: () => base };
}
`;

test("a closure whose new body reads a variable the swap added gets it as the new code begins it", async () => {
  const file = active().write({
    name: "grow.js",
    code: GROW_V1
  });
  const module = await active().runner.import<{ make: () => {
     read: () => unknown;
     gone?: () => string 
  } }>(file);
  const made = module.make();
  assert.equal(made.read(), 1);

  await active().edit({
    file,
    code: `export function make() {
  const base = 1;
  const extra = 5;
  return { read: () => [base, extra] };
}
`
  });
  assert.deepEqual(made.read(), [1, 5]);
  assert.deepEqual(module.make().read(), [1, 5]);
});

const TOOLS_V1 = `const log = [];
export function made() { return log; }
export function open(name) {
  let count = 0;
  return { next: () => count += name.length };
}
`;

const TOOLS_V2 = `const log = [];
export function made() { return log; }
function start(name) { log.push(name); return { name, uses: 0 }; }
export function open(name) {
  let count = 0;
  const tool = start(name);
  const { name: label, step = 10 } = tool;
  function describe() { return label + ":" + step; }
  let isUsed = false;
  return { next: () => { const before = isUsed; isUsed = true; tool.uses += 1; count += step; return [describe(), count, before, tool.uses]; } };
}
`;

test("variables a swap added are made once for each older scope, from those it has and each other", async () => {
  const file = active().write({
    name: "tools.js",
    code: TOOLS_V1
  });
  const module = await active().runner.import<{
    made: () => string[];
    open: (name: string) => { next: () => unknown };
  }>(file);
  const [first, second] = [module.open("a"), module.open("b")];
  assert.equal(first.next(), 1);

  await active().edit({
    file,
    code: TOOLS_V2
  });
  assert.deepEqual(first.next(), ["a:10", 11, false, 1]);
  assert.deepEqual(first.next(), ["a:10", 21, true, 2]);
  assert.deepEqual(second.next(), ["b:10", 10, false, 1]);
  assert.deepEqual(module.made(), ["a", "b"]);
});

test("a variable of the current version is never made ahead of its turn", async () => {
  const early = `const log = [];
export function made() { return log; }
function start() { log.push("started"); return { stop() {} }; }
export function open(run) {
  let isOpen = false;
  function close() { if (isOpen) { timer.stop(); } return "closed"; }
  const first = run(close);
  const timer = start();
  isOpen = true;
  return first;
}
`;
  const file = active().write({
    name: "early.js",
    code: early.replace("closed", "shut")
  });
  const module = await active().runner.import<{
    made: () => string[];
    open: (run: (close: () => string) => string) => string;
  }>(file);
  await active().edit({
    file,
    code: early
  });
  assert.equal(module.open(close => close()), "closed");
  assert.deepEqual(module.made(), ["started"]);
});

test("a variable whose beginning needs what is gone leaves the closures that read it as they were", async () => {
  const file = active().write({
    name: "gone.js",
    code: `export function open(...names) {
  return { read: () => "old" };
}
`
  });
  const module = await active().runner.import<{ open: (...names: string[]) => { read: () => string } }>(file);
  const made = module.open("a", "b");
  await active().edit({
    file,
    code: `export function open() {
  const count = arguments.length;
  return { read: () => "new " + count };
}
`
  });
  assert.equal(made.read(), "old");
  assert.equal(module.open("a", "b").read(), "new 2");
});

test("a closure keeps the code it had when the new version of its module throws, and takes one that awaits", async () => {
  const code = (text: string) => `export function open() {
  return { read: () => "${text}" };
}
`;
  const file = active().write({
    name: "throws.js",
    code: code("old")
  });
  const module = await active().runner.import<{ open: () => { read: () => string } }>(file);
  const made = module.open();
  assert.equal(made.read(), "old");
  const logged = active().logged(/boom/u);
  active().write({
    name: "throws.js",
    code: `${code("broken")}throw new Error("boom");\n`
  });
  await logged;
  assert.equal(made.read(), "old");

  await active().edit({
    file,
    code: `${code("awaited")}await new Promise(resolve => setTimeout(resolve, 20));\n`
  });
  assert.equal(made.read(), "awaited");
});

test("a site that cannot be swapped is reported with its reason", async () => {
  const code = `export function make() {
  function outer() {
    return () => arguments[0];
  }
  return outer(7);
}
`;
  const file = active().write({
    name: "args.js",
    code
  });
  const module = await active().runner.import<{ make: () => () => number }>(file);
  assert.equal(module.make()(), 7);
  await active().edit({
    file,
    code: code.replace("make()", "make( )")
  });
  const report = swaps.at(-1);
  assert.deepEqual(report?.unswappable.map(entry => entry.reason), ["an arrow that uses arguments of the function around it"]);
});

const INSIGHTS_V1 = `export function createInsights(state) {
  let count = 0;
  return {
    view() { count += 1; return "v1:" + state + ":" + count; }
  };
}
`;

test("a closure made before a swap calls an inner function the swap added, against the scope it had", async () => {
  const file = active().write({
    name: "insights.js",
    code: INSIGHTS_V1
  });
  const module = await active().runner.import<{ createInsights: (state: string) => { view: () => string } }>(file);
  const made = module.createInsights("a");
  assert.equal(made.view(), "v1:a:1");

  await active().edit({
    file,
    code: `export function createInsights(state) {
  let count = 0;
  function writeOnView(prefix) { count += 1; return prefix + ":" + state + ":" + count; }
  return {
    view() { return writeOnView("v2"); }
  };
}
`
  });
  assert.equal(made.view(), "v2:a:2");
  assert.equal(made.view(), "v2:a:3");
  assert.equal(module.createInsights("b").view(), "v2:b:1");
});

interface SignInModule {
  start: () => void;
  press: (name: string) => string;
}

const SIGN_IN = (body: string, key: string) => `const handlers = (globalThis.${key} ??= []);
export function press(name) { return handlers.find(entry => entry.name === name).run(); }
export function start() {
  let a = "a";
${body}
}
`;

const FIRST_SAVE = `  handlers.push({ name: "open", run: () => "v1 " + a });
  handlers.push({ name: "cancel", run: () => { a += "!"; return "v1c " + a; } });`;
const SECOND_SAVE = `  let emptying = false;
  async function drain() { emptying = true; return a; }
  handlers.push({ name: "open", run: () => { if (emptying) { return "busy"; } drain(); return "v2 " + a + emptying; } });
  handlers.push({ name: "cancel", run: () => { emptying = false; a += "?"; return "v2c " + a + emptying; } });`;
const THIRD_SAVE = `  handlers.push({ name: "open", run: () => "v3 " + a });
  handlers.push({ name: "cancel", run: () => { a += "#"; return "v3c " + a; } });`;

for (const [title, isPressed] of [["pressed between saves", true], ["saved back to back", false]] as const) {
  test(`a closure never runs code its scope cannot supply after a later save drops the variable (${title})`, async () => {
    const file = active().write({
      name: `sign-in-${isPressed}.js`,
      code: SIGN_IN(FIRST_SAVE, `signIn${isPressed}`)
    });
    const module = await active().runner.import<SignInModule>(file);
    module.start();
    const press = (name: string) => module.press(name);
    await active().edit({
      file,
      code: SIGN_IN(SECOND_SAVE, `signIn${isPressed}`)
    });

    if (isPressed) {
      assert.match(press("open"), /^v2 /);
    }

    await active().edit({
      file,
      code: SIGN_IN(THIRD_SAVE, `signIn${isPressed}`)
    });
    assert.match(press("open"), /^v3 /);
    assert.match(press("cancel"), /^v3c /);
  });
}

const MOVED = (key: string, body: string, outside = "") => `const handlers = (globalThis.${key} ??= []);
export function press(name) { return handlers.find(entry => entry.name === name).run(); }
${outside}
export function start() {
  let a = "a";
${body}
}
`;

test("a function the swap made and a later save moved out of the scope is not run from the old scope", async () => {
  const key = "signInMoved";
  const file = active().write({
    name: "sign-in-moved.js",
    code: MOVED(key, `  handlers.push({ name: "open", run: () => "v1 " + a });`)
  });
  const module = await active().runner.import<SignInModule>(file);
  module.start();
  await active().edit({
    file,
    code: MOVED(
            key, `  let emptying = false;
  function drain() { emptying = true; return a; }
  handlers.push({ name: "open", run: () => { const before = emptying; drain(); return "v2 " + a + before + emptying; } });`
          )
  });
  assert.equal(module.press("open"), "v2 afalsetrue");
  await active().edit({
    file,
    code: MOVED(key, `  handlers.push({ name: "open", run: () => "v3 " + drain(a) });`, "function drain(value) { return value + \"!\"; }")
  });
  assert.equal(module.press("open"), "v3 a!");
});

test("a closure keeps the oldest code that runs when more saves than the history holds cannot be run by its scope", async () => {
  const version = (number: number) => `export function start(...names) {
  const count = arguments.length;
  return { read: () => "v${number} " + count };
}
`;
  const file = active().write({
    name: "history.js",
    code: `export function start(...names) {\n  return { read: () => "v1" };\n}\n`
  });
  const module = await active().runner.import<{
    start: (...names: string[]) => {
      read: () => string;
    };
  }>(file);
  const made = module.start("a", "b");
  for (let iVersion = 2; iVersion <= 9; iVersion++) {
    await active().edit({
      file,
      code: version(iVersion)
    });
  }

  assert.equal(made.read(), "v1");
  assert.equal(module.start("a", "b").read(), "v9 2");
  await active().edit({
    file,
    code: version(10)
  });
  const kept = swaps.flatMap(report => report.unswappable).filter(entry => entry.reason.includes("keeps its code"));
  assert.ok(kept.length > 0);
  assert.match(kept[0]?.reason ?? "", /made before, keeps its code: count is not available/);
});

interface HandoverModule {
  makeRunner: () => {
    start: (previous?: object) => object;
    release: () => unknown;
  };
}

const HANDOVER = (body: string) => `export function makeRunner() {
${body}
}
`;
const HANDOVER_V1 = `  let child = null;
  return {
    start(previous) { child = previous ?? { pid: 7 }; return child; },
    release() { return child; }
  };`;
const HANDOVER_V2 = `  let state = { child: null };
  return {
    start(previous) { state.child = previous ?? { pid: 7 }; return state.child; },
    release() { return state.child; }
  };`;

test("a closure that stops a run hands over the child it held when a save moves the variable into an object", async () => {
  const file = active().write({
    name: "handover.js",
    code: HANDOVER(HANDOVER_V1)
  });
  const module = await active().runner.import<HandoverModule>(file);
  const runner = module.makeRunner();
  const child = runner.start();
  await active().edit({
    file,
    code: HANDOVER(HANDOVER_V2)
  });
  assert.equal(await withPinnedClosures(() => runner.release()), child);
});
