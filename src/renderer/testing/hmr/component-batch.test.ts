import { savedComponents } from "#src/renderer/testing/hmr/saved-components.js";
import { swapVersion } from "#src/renderer/testing/hmr/hot-components.js";
import { HOT_UPDATE_FAILED } from "#src/vite/runtime/runtime-patch.js";
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import type { Component } from "svelte";
import { z } from "zod";

// What arrives with a save besides the saved component: components saved in
// the same go, ones that evaluated again with nothing changed, and a save
// that comes while Svelte applies changes.

const { hot, show, swap, versions } = await savedComponents();
const { flushSync } = await import("svelte");
const SVELTE_INTERNALS = "svelte/internal/client";
const { HMR: hmrSymbol } = z.object({ HMR: z.symbol() }).parse(await import(SVELTE_INTERNALS));
after(() => hot.remove());

const log: string[] = [];
beforeEach(() => {
  log.length = 0;
});

function inner({ version, body = "{given.name}" }: { readonly version: string; readonly body?: string }) {
  return `<script>
import Leaf from "./Leaf.svelte";
let { log, ...given } = $props();
let count = $state(0);
function add() { count += 1; }
log.push("inner ${version}");
</script>
<fake-text-block>${version} ${body}</fake-text-block><Leaf {log} />`;
}

function outer({ version, props }: { readonly version: string; readonly props: string }) {
  return `<script>
import Inner from "./Inner.svelte";
let { log } = $props();
log.push("outer ${version}");
</script>
<Inner {log} ${props} />`;
}

await hot.load({
  name: "Leaf.svelte",
  source: "<script>let { log } = $props(); log.push(\"leaf\"); $effect(() => () => log.push(\"leaf gone\"));</script><fake-text-block>leaf</fake-text-block>"
});

async function firstOf({ name, source }: { readonly name: string; readonly source: string }) {
  const { first } = await versions({
    name,
    sources: [source]
  });
  return first;
}

function swapTogether(saved: readonly {
   readonly mounted: Component<Record<string, unknown>>;
   readonly next: object 
}[]) {
  for (const { mounted, next } of saved) {
    swapVersion({
      mounted,
      next,
      hmrSymbol
    });
  }

  flushSync();
}

test("a parent and a child saved together go over as one: what is in the child goes on", async () => {
  const innerFirst = await firstOf({
    name: "Inner.svelte",
    source: inner({
      version: "one",
      body: "{given.person.name}"
    })
  });
  const outerFirst = await firstOf({
    name: "Outer.svelte",
    source: outer({
      version: "one",
      props: "person={{ name: \"a\" }}"
    })
  });
  const shown = show({
    component: outerFirst,
    props: {
       log 
    }
  });
  assert.deepEqual(log.splice(0), ["outer one", "inner one", "leaf"]);

  const innerNext = await hot.load({
    name: "Inner.svelte",
    source: inner({ version: "two" })
  });
  // It passes nothing the old child could show
  const outerNext = await hot.load({
    name: "Outer.svelte",
    source: outer({
      version: "two",
      props: "name=\"b\""
    }),
    isImportingLast: true
  });
  swapTogether([
    {
      mounted: innerFirst,
      next: innerNext
    },
    {
      mounted: outerFirst,
      next: outerNext
    }
  ]);
  assert.deepEqual(log.splice(0), ["outer two", "inner two"]);
  assert.equal(shown.text(), "\"two b\" \"leaf\"");

  // The child as the new parent imports it takes the next save too
  const innerLast = await hot.load({
    name: "Inner.svelte",
    source: inner({ version: "three" })
  });
  swap({
    mounted: innerNext,
    next: innerLast
  });
  assert.deepEqual(log.splice(0), ["inner three"]);
  assert.equal(shown.text(), "\"three b\" \"leaf\"");
});

test("a child that cannot mount takes a parent it does not fit back with it", async () => {
  const innerFirst = await firstOf({
    name: "Inner.svelte",
    source: inner({
      version: "one",
      body: "{given.person.name}"
    })
  });
  const outerFirst = await hot.load({
    name: "Pair.svelte",
    source: outer({
      version: "one",
      props: "person={{ name: \"a\" }}"
    }),
    isImportingLast: true
  });
  const shown = show({
    component: outerFirst,
    props: {
       log 
    }
  });
  log.length = 0;
  const reports: string[] = [];
  const hook = Symbol.for(HOT_UPDATE_FAILED);
  Object.assign(globalThis, { [hook]: (report: unknown) => reports.push(String(report)) });
  try {
    swapTogether([
      {
        mounted: innerFirst,
        next: await hot.load({
          name: "Inner.svelte",
          source: inner({
            version: "two",
            body: "{missing.name}"
          })
        })
      },
      {
        mounted: outerFirst,
        next: await hot.load({
          name: "Pair.svelte",
          source: outer({
            version: "two",
            props: "name=\"b\""
          }),
          isImportingLast: true
        })
      }
    ]);
  } finally {
    Object.assign(globalThis, { [hook]: undefined });
  }

  assert.equal(shown.text(), "\"one a\" \"leaf\"");
  assert.equal(reports.length, 2);
  assert.ok(!log.includes("leaf gone"));
});

test("a child that could not mount without a prop does once its parent is saved with it", async () => {
  const { first: innerFirst, rest: [innerNext] } = await versions({
    name: "Needing.svelte",
    sources: [
      inner({
        version: "one",
        body: ""
      }),
      inner({
        version: "two",
        body: "{given.person.name}"
      })
    ]
  });
  assert.ok(innerNext !== undefined);
  const outerFirst = await hot.load({
    name: "Needs.svelte",
    source: outer({
      version: "one",
      props: ""
    }).replace("./Inner", "./Needing")
  });
  const shown = show({
    component: outerFirst,
    props: {
       log 
    }
  });
  const hook = Symbol.for(HOT_UPDATE_FAILED);
  Object.assign(globalThis, { [hook]() {} });
  try {
    swapTogether([
      {
        mounted: innerFirst,
        next: innerNext
      }
    ]);
    assert.equal(shown.text(), "\"one\" \"leaf\"");
    swap({
      mounted: outerFirst,
      next: await hot.load({
        name: "Needs.svelte",
        source: outer({
          version: "two",
          props: "person={{ name: \"a\" }}"
        }).replace("./Inner", "./Needing")
      })
    });
  } finally {
    Object.assign(globalThis, { [hook]: undefined });
  }

  assert.equal(shown.text(), "\"two a\" \"leaf\"");
  assert.ok(!log.includes("leaf gone"));
});

test("a component that evaluated again and is the same is left alone", async () => {
  const source = "<script>let { log } = $props(); log.push(\"made\");</script><fake-text-block>same</fake-text-block>";
  const { first, rest: [same, other] } = await versions({
    name: "Same.svelte",
    sources: [source, source, source.replace("same", "other")]
  });
  const shown = show({
    component: first,
    props: {
       log 
    }
  });
  assert.deepEqual(log.splice(0), ["made"]);
  assert.ok(same !== undefined && other !== undefined);
  shown.save(same);
  assert.deepEqual(log.splice(0), []);
  shown.save(other);
  assert.deepEqual(log.splice(0), ["made"]);
  assert.equal(shown.text(), "\"other\"");
});

test("a parent that did not change is mounted again while a child of it could not mount", async () => {
  const { first: childFirst, rest: [childNext] } = await versions({
    name: "Outside.svelte",
    sources: ["\"none\"", "globalThis.outside.name"].map(text => `<fake-text-block>{${text}}</fake-text-block>`)
  });
  const { first, rest: [same] } = await versions({
    name: "Around.svelte",
    sources: Array.from({ length: 2 }, () => "<script>import Outside from \"./Outside.svelte\";</script><Outside />")
  });
  assert.ok(childNext !== undefined && same !== undefined);
  const shown = show({ component: first });
  const hook = Symbol.for(HOT_UPDATE_FAILED);
  Object.assign(globalThis, { [hook]() {} });
  try {
    swap({
      mounted: childFirst,
      next: childNext
    });
    assert.equal(shown.text(), "\"none\"");
    Object.assign(globalThis, {
       outside: {
       name: "there" 
    } 
    });
    shown.save(same);
    assert.equal(shown.text(), "\"there\"");
  } finally {
    Object.assign(globalThis, {
      [hook]: undefined,
      outside: undefined
    });
  }
});

test("a save that comes while Svelte applies changes waits until those are on screen", async () => {
  const { first, rest: [next] } = await versions({
    name: "Busy.svelte",
    sources: ["one", "two"].map(text => `<script>let { log, expose, during } = $props(); let count = $state(0); $effect(() => { if (count === 1) { log.push("done ${text}"); } }); $effect(() => { expose({ add: () => { count += 1; } }); });</script>{#if count === 1 && during()}<fake-text-block>${text}</fake-text-block>{/if}<fake-text-block>${text}{count}</fake-text-block>`)
  });
  assert.ok(next !== undefined);
  const shown = show({
    component: first,
    props: {
      log,
      during() {
        swapVersion({
          mounted: first,
          next,
          hmrSymbol
        });
        log.push("told");
        return false;
      }
    }
  });
  shown.run("add");
  // Svelte refuses a change made while it works out what to show
  assert.deepEqual(log.splice(0), ["told", "done one"]);
  assert.equal(shown.text(), "\"one1\"");
  await nextTurn();
  await nextTurn();
  flushSync();
  assert.equal(shown.text(), "\"two1\"");
});
