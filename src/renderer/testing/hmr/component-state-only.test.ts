import { componentSwap } from "#src/dev/component-swap/state-only.js";
import { savedComponents } from "#src/renderer/testing/hmr/saved-components.js";
import assert from "node:assert/strict";
import { after, mock, test } from "node:test";

// `dev.componentMoves: false`: a save makes the components in the saved one
// again, and each has its state.

const { hot, show, versions } = await savedComponents({ isMoving: false });
after(() => hot.remove());

test("without the moving of components, the ones in a saved one are made again with their state", async () => {
  await hot.load({
    name: "Inside.svelte",
    source: "<script>let { log, expose } = $props(); let count = $state(0); log.push(\"made\"); $effect(() => { expose({ add: () => { count += 1; } }); });</script><fake-text-block>{count}</fake-text-block>"
  });
  const { first, rest: [next] } = await versions({
    name: "Around.svelte",
    sources: ["one", "two"].map(text => `<script>import Inside from "./Inside.svelte"; let { log, expose } = $props();</script><Inside {log} {expose} /><fake-text-block>${text}</fake-text-block>`)
  });
  assert.ok(next !== undefined);
  const log: string[] = [];
  const shown = show({
    component: first,
    props: {
       log 
    }
  });
  shown.run("add");
  shown.save(next);
  assert.deepEqual(log, ["made", "made"]);
  assert.equal(shown.text(), "\"1\" \"two\"");
});

test("a Svelte runtime of a shape the package does not know is told of here too", () => {
  const emitWarning = mock.method(process, "emitWarning", () => {});
  assert.equal(componentSwap({ push() {} }), undefined);
  assert.equal(emitWarning.mock.callCount(), 1);
  emitWarning.mock.restore();
});
