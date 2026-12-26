import { registerControls } from "#src/renderer/host/host.js";
import { FakeBorder, FakeButton, fakeControls, FakePanel } from "#src/renderer/testing/fake-controls.js";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Snippet } from "svelte";

// A row whose root control changes (a hot update of a row component, an {#if}
// in the snippet) reaches the container's slot: the slot's content is the new
// root, not the control the container's presenter held.

registerControls(fakeControls);
registerSvelte();
const { mountSnippetRow } = await import("./keyed-rows.svelte.ts");
// The typings of a .svelte module name only its default export.
const { heldSnippet, otherRowOf, rowOf } = await import("#src/components/hand-written/items/RootSwap.fixture.svelte") as unknown as {
  heldSnippet: (snippet: Snippet<[boolean]> | undefined) => { snippet: Snippet<[boolean]> | undefined };
  otherRowOf: Snippet<[boolean]>;
  rowOf: Snippet<[boolean]>;
};

// Svelte applies a change on the next microtask.
function settled() {
  return new Promise(resolve => setTimeout(resolve));
}

test("a realized row puts its new root in the container's slot", async () => {
  const slot = new FakeButton();
  const row = mountSnippetRow({
    // The fake stands for the ContentControl the container made.
    slot: slot as never,
    snippetNow: () => rowOf,
    value: false
  });
  assert.ok(slot.content instanceof FakePanel);

  row.update(true);
  await settled();
  assert.ok(slot.content instanceof FakeBorder);

  row.update(false);
  await settled();
  assert.ok(slot.content instanceof FakePanel);
  row.unmount();
  assert.equal(slot.content, null);
});

test("a realized row shows the snippet its list has now", async () => {
  const slot = new FakeButton();
  const list = heldSnippet(rowOf);
  const row = mountSnippetRow({
    slot: slot as never,
    snippetNow: () => list.snippet,
    value: false
  });
  assert.ok(slot.content instanceof FakePanel);

  list.snippet = otherRowOf;
  await settled();
  assert.ok(slot.content instanceof FakeBorder);

  // A list that has none any more keeps the rows it shows
  list.snippet = undefined;
  await settled();
  assert.ok(slot.content instanceof FakePanel);
  row.unmount();
});
