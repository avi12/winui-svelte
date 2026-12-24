import { InstanceUsingError, refuseInstanceUsing } from "./instance-using.ts";
import { compileSvelte } from "#src/vite/compile/compile.js";
import { winuiPreprocess } from "#src/css/validate/preprocess.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const REFUSED = `<script lang="ts">
  let count = $state(0);
  await using file = open();
</script>
<text-block text={count}></text-block>`;

function thrownBy(run: () => void) {
  try {
    run();
  } catch (error) {
    return error;
  }

  return undefined;
}

test("a using at the top level of an instance script is an error at its position", () => {
  const error = thrownBy(() => refuseInstanceUsing({
    source: REFUSED,
    filename: "C:/app/Card.svelte"
  }));
  assert.ok(error instanceof InstanceUsingError);
  assert.equal(error.start.line, 3);
  assert.equal(error.start.column, 2);
  assert.equal(REFUSED.slice(error.start.character, error.end.character), "await using file = open();");
  assert.match(error.message, /\$effect that returns its cleanup/u);
  assert.match(error.frame, /3: +await using file = open\(\);\n +\^+/u);
});

test("the build names the file, the line and the column", () => {
  assert.throws(() => compileSvelte({
    filename: "C:/app/Card.svelte",
    source: REFUSED
  }), /C:\/app\/Card\.svelte:3:3: `await using` at the top level of a component is disposed as soon as/u);
});

test("the editor's preprocessor refuses it in its script hook", () => {
  const { markup, script } = winuiPreprocess();
  const filename = "C:/app/Card.svelte";
  markup({
    content: REFUSED,
    filename
  });
  assert.throws(() => script({
    content: "",
    attributes: {},
    markup: REFUSED,
    filename
  }), InstanceUsingError);
});

const ACCEPTED = {
  "a block": "<script>{ using file = open(); }</script>",
  "a loop head": "<script>for (using file of files) {}</script>",
  "a function": "<script>function read() { using file = open(); }</script>",
  "the module script": "<script module>using file = open();</script>",
  "a name": "<script>const using = 1; using;</script>",
  "no script": "<text-block text=\"using\"></text-block>"
};
for (const [place, source] of Object.entries(ACCEPTED)) {
  test(`a using in ${place} is JavaScript's own`, () => {
    refuseInstanceUsing({ source });
    assert.ok(
      compileSvelte({
      filename: "C:/app/Card.svelte",
      source
    }).length > 0
    );
  });
}
