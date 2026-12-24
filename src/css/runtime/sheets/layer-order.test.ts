import { layeredRules } from "./layer-order.ts";
import { sheet } from "#src/css/runtime/runtime/test-support/fixtures.js";
import { computeDeclarations, matchingRules } from "#src/css/translate/engine/cascade.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Each stylesheet of a window with its own idea of the layers, in one order.

function valueOf(...sheets: string[]) {
  const rules = layeredRules(
                  sheets.map((css, i) => sheet({
    id: `${i}.svelte`,
    css
  }))
                ).flat();
  const matched = matchingRules({
    rules: rules.map((rule, rank) => ({
      rule,
      id: String(rank),
      rank
    })),
    facts: {
      elementType: "border",
      classes: new Set(["a"]),
      states: new Set()
    }
  });
  return computeDeclarations({
    matched,
    inline: []
  }).get("opacity")?.value;
}

test("a layer keeps the place the first sheet gives its name, in every sheet", () => {
  assert.equal(valueOf("@layer reset, base, cards;", "@layer cards { .a { opacity: 0.1 } }", "@layer base { .a { opacity: 0.2 } }"), "0.1");
  assert.equal(valueOf("@layer cards { .a { opacity: 0.1 } }", "@layer base { .a { opacity: 0.2 } }"), "0.2");
});

test("a rule in no layer beats the layers of every sheet", () => {
  assert.equal(valueOf(".a { opacity: 0.3 }", "@layer base { .a { opacity: 0.2 } }"), "0.3");
});

test("!important turns the one order around", () => {
  const order = "@layer base, cards;";
  assert.equal(valueOf(order, "@layer cards { .a { opacity: 0.1 !important } }", "@layer base { .a { opacity: 0.2 !important } }"), "0.2");
  assert.equal(valueOf(order, "@layer cards { .a { opacity: 0.1 !important } } .a { opacity: 0.3 !important }"), "0.1");
});
