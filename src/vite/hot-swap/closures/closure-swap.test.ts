import { onDevSwap } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport } from "#src/dev/runtime/swap-report.js";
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

test("a closure whose new body reads a variable its scope lacks keeps the code it had", async () => {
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
  assert.equal(made.read(), 1);
  assert.deepEqual(module.make().read(), [1, 5]);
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
