import { devRegistry } from "#src/dev/runtime/dev-registry.js";
import { hotComponents, swapVersion } from "#src/renderer/testing/hmr/hot-components.js";
import { outline, probeRenderer } from "#src/renderer/testing/tree-probe.js";
import { isBun } from "#src/runtime/runtime-engine.js";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import { HOT_UPDATE_FAILED } from "#src/vite/runtime/runtime-patch.js";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import type { Component } from "svelte";
import { z } from "zod";

// What a saved component keeps: its $state goes over to the new version, and
// so does that of the components written in it. `component-swap/swap.ts` does
// it, from Svelte's runtime read as a dev server reads it.

process.env["NODE_ENV"] = "development";
registerSvelte({ isKeepingState: true });
const { flushSync } = await import("svelte");
const SVELTE_INTERNALS = "svelte/internal/client";
const { HMR: hmrSymbol } = z.object({ HMR: z.symbol() }).parse(await import(SVELTE_INTERNALS));
const { mountOnTree } = await import("#src/renderer/tree/document.js");
const hot = hotComponents();
after(() => hot.remove());

const SAVES_PER_COUNT = 50;

type Actions = Record<string, () => unknown>;

// Mounts a component whose script hands functions out through its `expose`
// prop; `calls` always holds the latest version's.
function show({ component, props = {} }: { component: Component<Record<string, unknown>>; props?: Record<string, unknown> }) {
  const target = probeRenderer.createFragment();
  const calls: Actions = {};
  mountOnTree({
    component,
    props: {
      ...props,
      expose: (actions: Actions) => Object.assign(calls, actions)
    },
    renderer: probeRenderer,
    target
  });
  flushSync();
  return {
    calls,
    text: () => [...outline(target).matchAll(/fake-text-block\(("[^"]*")\)/gu)].map(([, text]) => text).join(" "),
    run(name: string) {
      const result = calls[name]?.();
      flushSync();
      return result;
    },
    save(next: object) {
      swapVersion({
        mounted: component,
        next,
        hmrSymbol
      });
      flushSync();
    }
  };
}

async function versions({ name, sources }: { name: string; sources: readonly string[] }) {
  const loaded: Component<Record<string, unknown>>[] = [];
  for (const source of sources) {
    loaded.push(
      await hot.load({
      name,
      source
    })
    );
  }

  const [first, ...rest] = loaded;
  assert.ok(first !== undefined);
  return {
    first,
    rest
  };
}

// The lines of a component: a script, then one text block for each expression.
function component({ script, texts, markup = "" }: { script: string; texts: readonly string[]; markup?: string }) {
  return `<script>\nlet { expose, ...given } = $props();\n${script}\n</script>\n${texts.map(text => `<fake-text-block>${text}</fake-text-block>`).join("\n")}\n${markup}`;
}

async function savedOnce({ name, before, after: next, act }: { name: string; before: string; after: string; act: readonly string[] }) {
  const { first, rest: [second] } = await versions({
    name,
    sources: [before, next]
  });
  assert.ok(second !== undefined);
  const shown = show({ component: first });
  for (const action of act) {
    shown.run(action);
  }

  shown.save(second);
  return shown;
}

const BASIC = `let count = $state(0);
let raw = $state.raw({ value: 1 });
const rows = $state([{ name: "a" }]);
expose({ change() { count = 7; raw = { value: 2 }; rows[0].name = "b"; rows.push({ name: "c" }); }, more() { count += 1; rows.push({ name: "d" }); } });`;
const BASIC_TEXTS = ["{count}", "{raw.value}", "{rows.map(row => row.name).join()}"];

test("$state, $state.raw and a mutated deep proxy survive a markup save, and still work", async () => {
  const shown = await savedOnce({
    name: "Basic.svelte",
    before: component({
      script: BASIC,
      texts: BASIC_TEXTS
    }),
    after: component({
      script: BASIC,
      texts: ["new", ...BASIC_TEXTS]
    }),
    act: ["change"]
  });
  assert.equal(shown.text(), "\"new\" \"7\" \"2\" \"b,c\"");
  shown.run("more");
  assert.equal(shown.text(), "\"new\" \"8\" \"2\" \"b,c,d\"");
});

test("a changed initialiser starts only that state over, and the report names it", async () => {
  devRegistry().keptOutcomes.length = 0;
  const shown = await savedOnce({
    name: "Changed.svelte",
    before: component({
      script: BASIC,
      texts: BASIC_TEXTS
    }),
    after: component({
      script: BASIC.replace("$state(0)", "$state(100)"),
      texts: BASIC_TEXTS
    }),
    act: ["change"]
  });
  assert.equal(shown.text(), "\"100\" \"2\" \"b,c\"");
  assert.deepEqual(devRegistry().keptOutcomes.map(({ name, isRecreated }) => [name, isRecreated]), [["Changed.svelte", false], ["count of Changed.svelte", true]]);
});

test("a promise the old version waits for updates the new one", async () => {
  const pending = Promise.withResolvers<string>();
  const script = "let answer = $state(\"none\");\nexpose({ async ask() { answer = await given.pending; } });";
  const { first, rest: [second] } = await versions({
    name: "Pending.svelte",
    sources: ["{answer}", "now {answer}"].map(text => component({
      script,
      texts: [text]
    }))
  });
  assert.ok(second !== undefined);
  const shown = show({
    component: first,
    props: {
       pending: pending.promise 
    }
  });
  const asked = shown.run("ask");
  shown.save(second);
  pending.resolve("done");
  await asked;
  flushSync();
  assert.equal(shown.text(), "\"now done\"");
});

const TEARDOWN_CASES = [
  {
    title: "onDestroy",
    script: "import { onDestroy } from \"svelte\";\nlet d = $state(\"alive\");\nonDestroy(() => { d = \"destroyed\"; });\nexpose({ read: () => d });",
    texts: ["{d}"],
    expected: "\"alive\""
  },
  {
    title: "the real shape, a client and a flag cleared",
    script: "import { onDestroy } from \"svelte\";\nlet client = $state({ name: \"socket\" });\nlet isOpen = $state(true);\nclient = { name: \"socket\" };\nonDestroy(() => { client = null; isOpen = false; });",
    texts: ["{client?.name} {isOpen}"],
    expected: "\"socket true\""
  },
  {
    title: "an effect's cleanup",
    script: "let d = $state(\"alive\");\n$effect(() => () => { d = \"closed\"; });",
    texts: ["{d}"],
    expected: "\"alive\""
  }
] as const;

for (const { title, script, texts, expected } of TEARDOWN_CASES) {
  test(`what the old version's teardown writes is not shown after a save: ${title}`, async () => {
    const shown = await savedOnce({
      name: "Teardown.svelte",
      before: component({
        script,
        texts
      }),
      after: component({
        script,
        texts: ["new", ...texts]
      }),
      act: []
    });
    assert.equal(shown.text(), `"new" ${expected}`);
  });
}

test("a timer of the old version still writes to the state on screen after a save", async () => {
  const script = "let d = $state(\"alive\");\nexpose({ later() { d = \"timer\"; } });";
  const shown = await savedOnce({
    name: "Timer.svelte",
    before: component({
      script,
      texts: ["{d}"]
    }),
    after: component({
      script,
      texts: ["new {d}"]
    }),
    act: []
  });
  shown.run("later");
  assert.equal(shown.text(), "\"new timer\"");
});

const COUNTER = "class Counter { value = $state(0); add() { this.value += 1; } }";
const ROW = "class Row { count = $state(0); constructor(name) { this.name = name; } }";

test("the state of a class instance is kept with the statement that makes it, whatever the order", async () => {
  const shown = await savedOnce({
    name: "Named.svelte",
    before: component({
      script: `${COUNTER}\nconst first = new Counter();\nconst second = new Counter();\nexpose({ add: () => first.add() });`,
      texts: ["{first.value} {second.value}"]
    }),
    after: component({
      script: `${COUNTER}\nconst second = new Counter();\nconst first = new Counter();\nexpose({ add: () => first.add() });`,
      texts: ["{first.value} {second.value}"]
    }),
    act: ["add"]
  });
  assert.equal(shown.text(), "\"1 0\"");
});

test("instances made from a list never swap values when the list is reordered", async () => {
  const [before, next] = ["[\"a\", \"b\"]", "[\"b\", \"a\"]"].map(names => component({
    script: `${ROW}\nconst names = ${names};\nconst rows = names.map(name => new Row(name));\nexpose({ add: () => rows[0].count += 1 });`,
    texts: ["{rows.map(row => row.name + row.count).join()}"]
  }));
  assert.ok(before !== undefined && next !== undefined);
  const shown = await savedOnce({
    name: "Listed.svelte",
    before,
    after: next,
    act: ["add"]
  });
  assert.equal(shown.text(), "\"b0,a0\"");
});

test("a state read from a parameter starts over, and one a helper makes itself is kept", async () => {
  const script = "function makeCounter(start) { let from = $state(start); let steps = $state(0); return { step() { steps += 1; from += 1; }, get text() { return `${from} ${steps}`; } }; }\nconst counter = makeCounter(5);\nexpose({ step: () => counter.step() });";
  const shown = await savedOnce({
    name: "Helper.svelte",
    before: component({
      script,
      texts: ["{counter.text}"]
    }),
    after: component({
      script,
      texts: ["{counter.text}", "new"]
    }),
    act: ["step"]
  });
  assert.equal(shown.text(), "\"5 1\" \"new\"");
});

test("another number of instances starts them all over", async () => {
  const [before, next] = ["[\"a\"]", "[\"z\", \"a\"]"].map(names => component({
    script: `${ROW}\nconst names = ${names};\nlet other = $state(0);\nconst rows = names.map(name => new Row(name));\nexpose({ add() { rows[0].count += 1; other += 1; } });`,
    texts: ["{rows.map(row => row.name + row.count).join()} {other}"]
  }));
  assert.ok(before !== undefined && next !== undefined);
  const shown = await savedOnce({
    name: "Counted.svelte",
    before,
    after: next,
    act: ["add"]
  });
  assert.equal(shown.text(), "\"z0,a0 1\"");
});

test("instances held in kept state are kept with it, and start over with their class", async () => {
  const [before, moved, changed] = ["", "new", ""].map((text, i) => component({
    script: `${i === 2 ? COUNTER.replace("+= 1", "+= 10") : COUNTER}\nconst held = $state([new Counter(), new Counter()]);\nexpose({ add: () => held[1].add() });`,
    texts: ["{held.map(counter => counter.value).join()}", text]
  }));
  const { first, rest } = await versions({
    name: "Held.svelte",
    sources: [before ?? "", moved ?? "", changed ?? ""]
  });
  const shown = show({ component: first });
  shown.run("add");
  for (const next of rest) {
    const isChanged = next === rest.at(-1);
    shown.save(next);
    shown.run("add");
    assert.match(shown.text(), isChanged ? /"0,10"/u : /"0,2"/u);
  }
});

test("a variable that becomes assigned, or stops being, keeps its object", async () => {
  const held = "let held = $state({ value: 1 });";
  const { first, rest: [assigned, plain] } = await versions({
    name: "Assigned.svelte",
    sources: ["", "held = { value: 9 };", ""].map(assignment => component({
      script: `${held}\nexpose({ add() { held.value += 1; }, assign() { ${assignment} } });`,
      texts: ["{held.value}"]
    }))
  });
  assert.ok(assigned !== undefined && plain !== undefined);
  const shown = show({ component: first });
  shown.run("add");
  shown.save(assigned);
  assert.equal(shown.text(), "\"2\"");
  shown.run("assign");
  shown.save(plain);
  shown.run("add");
  assert.equal(shown.text(), "\"10\"");
});

test("the components written in a saved one keep their state, by where they are written and by their item", async () => {
  const child = component({
    script: "let count = $state(0);\nexpose({ [given.name]: () => count += 1 });",
    texts: ["{given.name}{count}"]
  });
  const childComponent = await hot.load({
    name: "Child.svelte",
    source: child
  });
  const [before, next] = [["", "[\"a\", \"b\"]"], ["<given.Child {expose} name=\"new\" />", "[\"b\", \"c\", \"a\"]"]].map(([inserted, items]) => component({
    script: `const items = ${items};`,
    texts: [],
    markup: `${inserted}<given.Child {expose} name="own" />{#each items as name (name)}<given.Child {expose} {name} />{/each}`
  }));
  const { first, rest: [second] } = await versions({
    name: "Parent.svelte",
    sources: [before ?? "", next ?? ""]
  });
  assert.ok(second !== undefined);
  const shown = show({
    component: first,
    props: {
       Child: childComponent 
    }
  });
  for (const name of ["own", "a", "a", "b"]) {
    shown.run(name);
  }

  devRegistry().keptOutcomes.length = 0;
  shown.save(second);
  assert.equal(shown.text(), "\"new0\" \"own1\" \"b1\" \"c0\" \"a2\"");
  // One outcome for the file, not one for each instance
  assert.deepEqual(devRegistry().keptOutcomes.map(({ name, how }) => [name, how]), [["Child.svelte", "3 states"]]);
});

test("a version that cannot mount leaves the state as it was, and the next good one has it", async () => {
  const reports: unknown[] = [];
  const hook = Symbol.for(HOT_UPDATE_FAILED);
  Object.assign(globalThis, { [hook]: (report: unknown) => reports.push(report) });
  const script = "let count = $state(0);\nexpose({ add: () => count += 1 });";
  const { first, rest: [broken, fixed] } = await versions({
    name: "Broken.svelte",
    sources: [
      component({
        script,
        texts: ["{count}"]
      }),
      component({
        script: `${script}\ncount = 50;`,
        texts: ["{missing.name}"]
      }),
      component({
        script,
        texts: ["fixed {count}"]
      })
    ]
  });
  assert.ok(broken !== undefined && fixed !== undefined);
  const shown = show({ component: first });
  shown.run("add");
  shown.save(broken);
  Object.assign(globalThis, { [hook]: undefined });
  assert.equal(reports.length, 1);
  assert.equal(shown.text(), "\"1\"");
  shown.save(fixed);
  assert.equal(shown.text(), "\"fixed 1\"");
});

function garbageCollector() {
  if (isBun()) {
    const { gc } = z.looseObject({ gc: z.custom<(isSynchronous: boolean) => void>(value => typeof value === "function") }).parse({ ...Bun });
    return () => gc(true);
  }

  setFlagsFromString("--expose-gc");
  return z.custom<() => void>(value => typeof value === "function").parse(runInNewContext("gc"));
}

test("a hundred saves keep a constant number of old versions in memory", async () => {
  const collect = garbageCollector();
  const made: WeakRef<object>[] = [];
  const script = "let count = $state(0);\nconst mark = {};\ngiven.note(mark);\nexpose({ add: () => { count += 1; return mark; } });";
  const { first, rest: [second] } = await versions({
    name: "Memory.svelte",
    sources: ["{count}", "now {count}"].map(text => component({
      script,
      texts: [text]
    }))
  });
  assert.ok(second !== undefined);
  const shown = show({
    component: first,
    props: {
       note: (mark: object) => made.push(new WeakRef(mark)) 
    }
  });

  // Swaps, and counts the versions still in memory.
  async function aliveAfter(saves: number) {
    for (let i = 0; i < saves; i++) {
      shown.run("add");
      const source = component({
        script,
        texts: [`${made.length} {count}`]
      });
      shown.save(
        await hot.load({
        name: "Memory.svelte",
        source
      })
      );
    }

    await new Promise(resolve => setImmediate(resolve));
    collect();
    return made.filter(mark => mark.deref() !== undefined).length;
  }

  const early = await aliveAfter(SAVES_PER_COUNT);
  const late = await aliveAfter(SAVES_PER_COUNT);
  assert.ok(late <= early, `${late} of ${made.length} versions are alive, ${early} after the first ${SAVES_PER_COUNT}`);
  assert.equal(shown.text(), `"${SAVES_PER_COUNT * 2} ${SAVES_PER_COUNT * 2}"`);
});
