import { savedComponents } from "#src/renderer/testing/hmr/saved-components.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { HOT_UPDATE_FAILED } from "#src/vite/runtime/runtime-patch.js";
import { FakeButton, fakeControls } from "#src/renderer/testing/fake-controls.js";
import { roInitialize } from "@microsoft/dynwinrt";
import assert from "node:assert/strict";
import { after, test } from "node:test";

// The components in the rows of a list, which are mounted one by one in trees
// of their own: they go on while the component that writes the row is saved.

const { hot, swap, versions } = await savedComponents();
const { flushSync } = await import("svelte");
const { registerControls } = await import("#src/renderer/host/host.js");
const { mountControl } = await import("#src/renderer/host/mount.svelte.js");
after(() => hot.remove());
registerControls(fakeControls);
// A container is known by a WinRT value it holds
roInitialize();

const PACKAGE_SOURCE = new URL("../../../", import.meta.url).href;
const EXTENSION = import.meta.filename.endsWith(".ts") ? "ts" : "js";
const KEYS = ["a", "b"];

// A list as its host makes one: a row for each container, by the key it shows
await hot.load({
  name: "List.svelte",
  source: `<script>
import { untrack } from "svelte";
import { KeyedRows, mountSnippetRow } from "${PACKAGE_SOURCE}components/hand-written/items/rows/keyed-rows.svelte.${EXTENSION}";
import { control, linkedAttributes } from "${PACKAGE_SOURCE}renderer/host/control.${EXTENSION}";
let { ...rest } = $props();
const link = control(() => untrack(() => {
  const rows = new KeyedRows(({ slot, entry }) => mountSnippetRow({ slot, snippetNow: () => rest.item, value: entry }));
  rows.setEntries(new Map(rest.keys.map(key => [key, key])));
  rest.onlist(rows);
  return () => rows.clear();
}));
</script>
<fake-panel {...linkedAttributes({ props: rest, link })}></fake-panel>`
});
await hot.load({
  name: "Cell.svelte",
  source: `<script>
let { name, note, cells } = $props();
let count = $state(0);
note("made " + name);
$effect(() => { cells[name] = () => { count += 1; }; return () => note("gone " + name); });
</script>
<fake-button content={name + count}></fake-button>`
});

interface Rows {
  show: (row: { container: object; slot: object; key: string }) => unknown;
}

function page(row: string) {
  return `<script>
import Cell from "./Cell.svelte";
import List from "./List.svelte";
let { keys, note, cells, onlist } = $props();
</script>
<List {keys} {onlist}>{#snippet item(name)}${row}{/snippet}</List>`;
}

async function shownList({ name, rows: markups }: { readonly name: string; readonly rows: readonly string[] }) {
  const { first, rest } = await versions({
    name,
    sources: markups.map(page)
  });
  const log: string[] = [];
  const cells: Record<string, () => void> = {};
  const lists: Rows[] = [];
  mountControl({
    component: first,
    props: {
      keys: KEYS,
      cells: () => cells,
      note: (text: string) => log.push(text),
      onlist: (rows: Rows) => lists.push(rows)
    }
  });
  flushSync();
  const slots = new Map(KEYS.map(key => [key, new FakeButton()]));
  // As the control asks for them: in an event, outside of what Svelte runs
  for (const [key, slot] of slots) {
    lists[0]?.show({
      container: {
         tag: null 
      },
      slot,
      key
    });
  }

  flushSync();
  return {
    log,
    cells,
    lists,
    contents: () => [...slots.values()].map(({ content }) => content),
    save() {
      log.length = 0;
      const next = rest.shift();
      assert.ok(next !== undefined);
      swap({
        mounted: first,
        next
      });
      return log.splice(0);
    }
  };
}

const CELL = "<Cell {name} {note} cells={cells()} />";

function textOf(control: object | string | null) {
  return read(control, "content");
}

test("a component in a row goes on, with its state and its control, when the row's snippet is saved", async () => {
  const { cells, contents, lists, log, save } = await shownList({
    name: "Rows.svelte",
    rows: [CELL, `${CELL}<fake-text-block>new</fake-text-block>`]
  });
  assert.deepEqual(log, ["made a", "made b"]);
  cells["a"]?.();
  flushSync();
  const before = contents();
  assert.deepEqual(before.map(textOf), ["a1", "b0"]);
  assert.deepEqual(save(), []);
  assert.deepEqual(contents(), before);
  cells["a"]?.();
  flushSync();
  assert.deepEqual(contents().map(textOf), ["a2", "b0"]);
  assert.equal(lists.length, 1);
});

test("a row that cannot render takes every row back to the version on screen", async () => {
  const { cells, contents, save } = await shownList({
    name: "BrokenRows.svelte",
    rows: [
      CELL,
      `${CELL}{#if name === "b"}<fake-text-block>{missing.name}</fake-text-block>{/if}`,
      `${CELL}<fake-text-block>good</fake-text-block>`
    ]
  });
  cells["b"]?.();
  flushSync();
  const before = contents();
  const reports: string[] = [];
  const hook = Symbol.for(HOT_UPDATE_FAILED);
  Object.assign(globalThis, { [hook]: (report: unknown) => reports.push(String(report)) });
  try {
    assert.deepEqual(save(), []);
  } finally {
    Object.assign(globalThis, { [hook]: undefined });
  }

  assert.equal(reports.length, 1);
  assert.deepEqual(contents(), before);
  assert.deepEqual(contents().map(textOf), ["a0", "b1"]);
  assert.deepEqual(save(), []);
  assert.deepEqual(contents().map(textOf), ["a0", "b1"]);
});
