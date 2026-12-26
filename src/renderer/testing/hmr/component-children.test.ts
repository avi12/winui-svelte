import { garbageCollector, IS_FORGETTING, savedComponents } from "#src/renderer/testing/hmr/saved-components.js";
import { HOT_UPDATE_FAILED } from "#src/vite/runtime/runtime-patch.js";
import assert from "node:assert/strict";
import { after, test } from "node:test";

// The components written in a saved one: the live instances go on under the
// new version, with their state, their effects and what is shown in them, as
// an open flyout must. `component-swap/moves.ts` does it.

const { hot, show, swap, versions } = await savedComponents();
after(() => hot.remove());

const SAVES_PER_COUNT = 50;

// Tells when it is made, and when its effect starts and ends.
const CHILD = `<script>
let { log, name, onpress, note } = $props();
let count = $state(0);
log.push("made " + name);
$effect(() => { log.push("on " + note); return () => log.push("off " + note); });
export const add = () => { count += 1; onpress?.(count); };
</script>
<fake-text-block>{name}{count}</fake-text-block>`;

// Shows what is written in it, as a flyout does.
const BOX = `<script>
let { log, children, open = $bindable(false) } = $props();
log.push("box made");
$effect(() => () => log.push("box gone"));
export const toggle = () => { open = !open; };
</script>
<fake-grid><fake-text-block>{open ? "open" : "shut"}</fake-text-block>{@render children()}</fake-grid>`;

await hot.load({
  name: "Child.svelte",
  source: CHILD
});
await hot.load({
  name: "Box.svelte",
  source: BOX
});

function parent({ script = "", markup }: { readonly script?: string; readonly markup: string }) {
  return `<script>
import Child from "./Child.svelte";
import Box from "./Box.svelte";
let { expose, log, ...given } = $props();
let child, box;
const rows = $state({});
${script}
$effect(() => { expose({ add: () => child.add(), toggle: () => box.toggle(), addTo: () => rows.a.add() }); });
</script>
${markup}`;
}

async function shownParent({ name, sources, props = {} }: {
  readonly name: string;
  readonly sources: readonly string[];
  readonly props?: Record<string, unknown>;
}) {
  const { first, rest } = await versions({
    name,
    sources
  });
  const log: string[] = [];
  const shown = show({
    component: first,
    props: {
      ...props,
      log
    }
  });
  return {
    ...shown,
    log,
    rest,
    /** Saves the next version, and gives what the components logged since. */
    next() {
      log.length = 0;
      const version = rest.shift();
      assert.ok(version !== undefined);
      shown.save(version);
      return log.splice(0);
    }
  };
}

async function failuresOf(run: () => void) {
  const hook = Symbol.for(HOT_UPDATE_FAILED);
  const reports: unknown[] = [];
  Object.assign(globalThis, { [hook]: (report: unknown) => reports.push(report) });
  try {
    run();
    await Promise.resolve();
  } finally {
    Object.assign(globalThis, { [hook]: undefined });
  }

  return reports.map(String);
}

test("a component of a saved one is not made again: its state and its effect go on", async () => {
  const shown = await shownParent({
    name: "Kept.svelte",
    sources: [
      parent({ markup: "<Child bind:this={child} {log} name=\"a\" note={1} />" }),
      parent({
        script: "const added = 1;",
        markup: "<fake-text-block>new</fake-text-block>\n<Child bind:this={child} {log} name=\"b\" note={1} />"
      })
    ]
  });
  shown.run("add");
  assert.deepEqual(shown.next(), []);
  assert.equal(shown.text(), "\"new\" \"b1\"");
  shown.run("add");
  assert.equal(shown.text(), "\"new\" \"b2\"");
});

test("only the effect whose prop changed runs again, and a handler is the new version's", async () => {
  const shown = await shownParent({
    name: "Props.svelte",
    sources: ["1", "2"].map(version => parent({
      markup: `<Child bind:this={child} {log} name="a" note={${version}} onpress={() => log.push("press ${version}")} />`
    }))
  });
  assert.deepEqual(shown.next(), ["off 1", "on 2"]);
  shown.run("add");
  assert.deepEqual(shown.log, ["press 2"]);
});

test("the items of a keyed list go on, whatever their new order", async () => {
  const shown = await shownParent({
    name: "Items.svelte",
    sources: ["[\"a\", \"b\"]", "[\"b\", \"c\", \"a\"]"].map(items => parent({
      script: `const items = ${items};`,
      markup: "{#each items as name (name)}<Child bind:this={rows[name]} {log} {name} note={name} />{/each}"
    }))
  });
  shown.run("addTo");
  assert.equal(shown.text(), "\"a1\" \"b0\"");
  assert.deepEqual(shown.next(), ["made c", "on c"]);
  assert.equal(shown.text(), "\"b0\" \"c0\" \"a1\"");
});

test("what is written in a component that stays is the new version's, and stays itself", async () => {
  const shown = await shownParent({
    name: "Content.svelte",
    sources: ["", "<fake-text-block>new</fake-text-block>"].map(added => parent({
      script: "let isOpen = $state(false);",
      markup: `<Box bind:this={box} bind:open={isOpen} {log}>${added}<Child bind:this={child} {log} name="a" note={1} /></Box><fake-text-block>{isOpen}</fake-text-block>`
    }))
  });
  shown.run("toggle");
  shown.run("add");
  assert.equal(shown.text(), "\"open\" \"a1\" \"true\"");
  assert.deepEqual(shown.next(), []);
  assert.equal(shown.text(), "\"open\" \"new\" \"a1\" \"true\"");
  shown.run("toggle");
  shown.run("add");
  assert.equal(shown.text(), "\"shut\" \"new\" \"a2\" \"false\"");
});

test("what another component wrote inside a saved one stays too", async () => {
  const { first: frame, rest: [nextFrame] } = await versions({
    name: "Frame.svelte",
    sources: ["old", "new"].map(text => `<script>let { children } = $props();</script><fake-text-block>${text}</fake-text-block>{@render children()}`)
  });
  const shown = await shownParent({
    name: "Around.svelte",
    sources: [
      parent({
        script: "const Frame = given.Frame;",
        markup: "<Frame><Child bind:this={child} {log} name=\"a\" note={1} /></Frame>"
      })
    ],
    props: {
      Frame: frame
    }
  });
  shown.run("add");
  shown.log.length = 0;
  assert.ok(nextFrame !== undefined);
  swap({
    mounted: frame,
    next: nextFrame
  });
  assert.equal(shown.text(), "\"new\" \"a1\"");
  assert.deepEqual(shown.log, []);
  shown.run("add");
  assert.equal(shown.text(), "\"new\" \"a2\"");
});

test("what another component wrote inside one that moves with a saved one stays too", async () => {
  const { first: frame, rest: [broken, nextFrame] } = await versions({
    name: "Layout.svelte",
    sources: ["{@render children()}", "{@render children()}{undefined.missing}", "<fake-text-block>new</fake-text-block>{@render children()}"]
      .map(markup => `<script>import Box from "./Box.svelte"; let { children, log } = $props();</script><Box {log}>${markup}</Box>`)
  });
  const shown = await shownParent({
    name: "Within.svelte",
    sources: [
      parent({
        script: "const Layout = given.Layout;",
        markup: "<Layout {log}><Child bind:this={child} {log} name=\"a\" note={1} /></Layout>"
      })
    ],
    props: {
      Layout: frame
    }
  });
  shown.run("add");
  shown.log.length = 0;
  assert.ok(broken !== undefined && nextFrame !== undefined);
  const failures = await failuresOf(() => swap({
    mounted: frame,
    next: broken
  }));
  assert.equal(failures.length, 1);
  assert.equal(shown.text(), "\"shut\" \"a1\"");
  assert.deepEqual(shown.log, []);
  shown.run("add");
  swap({
    mounted: frame,
    next: nextFrame
  });
  assert.equal(shown.text(), "\"shut\" \"new\" \"a2\"");
  assert.deepEqual(shown.log, []);
  shown.run("add");
  assert.equal(shown.text(), "\"shut\" \"new\" \"a3\"");
});

test("a cleanup that throws as its version goes leaves the next saves as they are", { skip: IS_FORGETTING }, async () => {
  const shown = await shownParent({
    name: "Cleanup.svelte",
    sources: ["import { onDestroy } from \"svelte\"; onDestroy(() => { throw new Error(\"cleanup\"); });", "", "const last = 1;"].map(script => parent({
      script,
      markup: "<Child bind:this={child} {log} name=\"a\" note={1} />"
    }))
  });
  shown.run("add");
  shown.log.length = 0;
  assert.throws(() => shown.next(), /cleanup/u);
  shown.next();
  assert.equal(shown.text(), "\"a1\"");
  assert.deepEqual(shown.log, []);
  shown.run("add");
  assert.equal(shown.text(), "\"a2\"");
});

test("a component given other props goes on, and follows them", async () => {
  const shown = await shownParent({
    name: "Shape.svelte",
    sources: ["", "onpress={() => log.push(\"press\")}"].map(added => parent({
      markup: `<Child bind:this={child} {log} name="a" note={1} ${added} />`
    }))
  });
  shown.run("add");
  assert.deepEqual(shown.next(), []);
  shown.run("add");
  assert.equal(shown.text(), "\"a2\"");
  assert.deepEqual(shown.log, ["press"]);
});

test("a component that takes a legacy slot is made again, with its state", async () => {
  await hot.load({
    name: "Slotted.svelte",
    source: "<script>export let log; let count = 0; log.push(\"made\");</script><fake-text-block>{count}</fake-text-block><slot />"
  });
  const shown = await shownParent({
    name: "Slots.svelte",
    sources: ["one", "two"].map(text => parent({
      script: "import Slotted from \"./Slotted.svelte\";",
      markup: `<Slotted {log}><fake-text-block>${text}</fake-text-block></Slotted>`
    }))
  });
  shown.next();
  assert.equal(shown.text(), "\"0\" \"two\"");
});

test("a component that is bound by a save writes to its parent, and to itself once it is no more", async () => {
  const shown = await shownParent({
    name: "Binds.svelte",
    sources: ["open={isOpen}", "bind:open={isOpen}", "", "bind:open={isOpen}"].map(open => parent({
      script: "let isOpen = $state(false); function force() { isOpen = true; }",
      markup: `<Box bind:this={box} ${open} {log}><Child {log} name="a" note={1} /></Box><fake-text-block>{isOpen}</fake-text-block>`
    }))
  });
  shown.run("toggle");
  assert.equal(shown.text(), "\"open\" \"a0\" \"false\"");
  assert.deepEqual(shown.next(), []);
  assert.equal(shown.text(), "\"shut\" \"a0\" \"false\"");
  shown.run("toggle");
  assert.equal(shown.text(), "\"open\" \"a0\" \"true\"");
  assert.deepEqual(shown.next(), []);
  assert.equal(shown.text(), "\"shut\" \"a0\" \"true\"");
  shown.run("toggle");
  shown.run("toggle");
  assert.deepEqual(shown.next(), []);
  assert.equal(shown.text(), "\"open\" \"a0\" \"true\"");
});

test("a component in a boundary goes on, inside the boundary the new version made", async () => {
  const thrower = await hot.load({
    name: "Thrower.svelte",
    source: "<script>let { isBroken } = $props();</script>{#if isBroken()}<fake-text-block>{missing.name}</fake-text-block>{/if}<fake-text-block>fine</fake-text-block>"
  });
  assert.ok(typeof thrower === "function");
  const shown = await shownParent({
    name: "Boundary.svelte",
    sources: ["old", "new"].map(text => parent({
      script: "import Thrower from \"./Thrower.svelte\"; let isBroken = $state(false); $effect(() => { expose({ breakIt: () => { isBroken = true; } }); });",
      markup: `<svelte:boundary><Child bind:this={child} {log} name="a" note={1} /><Thrower isBroken={() => isBroken} />{#snippet failed()}<fake-text-block>${text}</fake-text-block>{/snippet}</svelte:boundary>`
    }))
  });
  shown.run("add");
  assert.deepEqual(shown.next(), []);
  assert.equal(shown.text(), "\"a1\" \"fine\"");
  shown.run("breakIt");
  assert.equal(shown.text(), "\"new\"");
});

test("what is made later in a component that goes on reads the contexts of the new version", async () => {
  await hot.load({
    name: "Late.svelte",
    source: "<script>import { getContext } from \"svelte\";</script><fake-text-block>{getContext(\"theme\")}</fake-text-block>"
  });
  await hot.load({
    name: "Panel.svelte",
    source: "<script>import { getContext, setContext } from \"svelte\"; let { children, log, isShown } = $props(); getContext(\"other\"); setContext(\"own\", 1); log.push(\"panel\");</script>{#if isShown}{@render children()}{/if}"
  });
  const shown = await shownParent({
    name: "Themes.svelte",
    sources: ["dark", "light"].map(theme => parent({
      script: `import { setContext } from "svelte"; import Late from "./Late.svelte"; import Panel from "./Panel.svelte"; setContext("theme", "${theme}"); setContext("other", 1); let isShown = $state(false); $effect(() => { expose({ open: () => { isShown = true; } }); });`,
      markup: "<Panel {isShown} {log}><Late /></Panel>"
    }))
  });
  assert.deepEqual(shown.next(), []);
  shown.run("open");
  assert.equal(shown.text(), "\"light\"");
});

test("a changed context reaches a deep reader, and what is around it goes on", async () => {
  await hot.load({
    name: "Deep.svelte",
    source: "<script>import { getContext } from \"svelte\"; let { log } = $props(); const theme = getContext(\"theme\"); let count = $state(0); function add() { count += 1; } log.push(\"deep \" + theme);</script><fake-text-block>{theme}{count}</fake-text-block>"
  });
  await hot.load({
    name: "Middle.svelte",
    source: "<script>import Box from \"./Box.svelte\"; import Deep from \"./Deep.svelte\"; let { log } = $props();</script><Box {log}><Deep {log} /></Box>"
  });
  const shown = await shownParent({
    name: "Outer.svelte",
    sources: ["dark", "light"].map(theme => parent({
      script: `import { setContext } from "svelte"; import Middle from "./Middle.svelte"; setContext("theme", "${theme}");`,
      markup: "<Middle {log} />"
    }))
  });
  // The box, which only shows the reader, is neither made again nor taken down
  assert.deepEqual(shown.next(), ["deep light"]);
  assert.equal(shown.text(), "\"shut\" \"light0\"");
});

test("a component that read a context goes on while the context is the same, and is made again when it is not", async () => {
  const reader = await hot.load({
    name: "Reader.svelte",
    source: "<script>import { getContext } from \"svelte\"; let { log } = $props(); const theme = getContext(\"theme\"); log.push(\"made \" + theme);</script><fake-text-block>{theme}</fake-text-block>"
  });
  assert.ok(typeof reader === "function");
  const shown = await shownParent({
    name: "Context.svelte",
    sources: ["dark", "dark", "light"].map((theme, i) => parent({
      script: `import { setContext } from "svelte"; import Reader from "./Reader.svelte"; setContext("theme", "${theme}");`,
      markup: `<Box {log}><Reader {log} /></Box><fake-text-block>${i}</fake-text-block>`
    }))
  });
  assert.deepEqual(shown.next(), []);
  assert.equal(shown.text(), "\"shut\" \"dark\" \"1\"");
  assert.deepEqual(shown.next(), ["made light"]);
  assert.equal(shown.text(), "\"shut\" \"light\" \"2\"");
});

test("a component that is no longer written goes, with what its effect cleans up", async () => {
  const shown = await shownParent({
    name: "Gone.svelte",
    sources: ["<Child {log} name=\"b\" note={2} />", ""].map(last => parent({
      markup: `<Child {log} name="a" note={1} />${last}`
    }))
  });
  assert.deepEqual(shown.next(), ["off 2"]);
  assert.equal(shown.text(), "\"a0\"");
});

test("a version that throws leaves every component where it was, and the next good one takes them", async () => {
  const content = "<Child bind:this={child} {log} name=\"a\" note={1} />";
  const box = (inside: string) => `<Box bind:this={box} {log}>${inside}</Box>`;
  const shown = await shownParent({
    name: "Broken.svelte",
    sources: [
      box(content),
      // At the root, then in what a component that moved shows, after its own content moved
      `${box(content)}<fake-text-block>{missing.name}</fake-text-block>`,
      box(`<fake-text-block>broken</fake-text-block>${content}<fake-text-block>{missing.name}</fake-text-block>`),
      box(`${content}${box("<fake-text-block>{missing.name}</fake-text-block>")}`),
      box(`<fake-text-block>good</fake-text-block>${content}`)
    ].map(markup => parent({ markup }))
  });
  shown.run("toggle");
  shown.run("add");
  for (const count of [1, 2, 3]) {
    const failures = await failuresOf(() => {
      // The second box of the last one is made, and gone before it had an effect
      assert.deepEqual(shown.next().filter(line => line !== "box made"), []);
    });
    assert.match(failures.join("\n"), /missing is not defined/u);
    assert.equal(shown.text(), `"open" "a${count}"`);
    shown.run("add");
  }

  assert.deepEqual(shown.next(), []);
  assert.equal(shown.text(), "\"open\" \"good\" \"a4\"");
  shown.run("add");
  shown.run("toggle");
  assert.equal(shown.text(), "\"shut\" \"good\" \"a5\"");
});

test("hundreds of saves around components that stay keep a constant number of old versions in memory", async context => {
  const collect = garbageCollector();
  const made: WeakRef<object>[] = [];
  function source(text: string) {
    return parent({
      script: "let isOpen = $state(false); const mark = {}; given.note(mark);",
      markup: `<Box bind:this={box} bind:open={isOpen} {log}><Child bind:this={child} {log} name="${text}" note={1} onpress={() => mark} /></Box>`
    });
  }

  const shown = await shownParent({
    name: "Memory.svelte",
    sources: [source("start")],
    props: {
      note: (mark: object) => made.push(new WeakRef(mark))
    }
  });
  async function aliveAfter(saves: number) {
    for (let i = 0; i < saves; i++) {
      shown.run("add");
      shown.save(
        await hot.load({
          name: "Memory.svelte",
          source: source(`n${made.length}-`)
        })
      );
    }

    await new Promise(resolve => setImmediate(resolve));
    collect();
    return made.filter(mark => mark.deref() !== undefined).length;
  }

  // The engine keeps the frames of the last stack trace taken at each place, and a version with them
  const { stackTraceLimit } = Error;
  Error.stackTraceLimit = 0;
  context.after(() => {
    Error.stackTraceLimit = stackTraceLimit;
  });
  const early = await aliveAfter(SAVES_PER_COUNT);
  const late = await aliveAfter(SAVES_PER_COUNT);
  assert.ok(late <= early, `${late} of ${made.length} versions are alive, ${early} before the last ${SAVES_PER_COUNT}`);
  assert.equal(shown.text(), `"shut" "n${made.length - 1}-${made.length - 1}"`);
  assert.equal(shown.log.filter(line => line.startsWith("made")).length, 1);
});
