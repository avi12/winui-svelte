import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { validateComponent } from "#src/css/validate/validate.js";
import { translateComponent } from "#src/css/runtime/sheets/sheet-module.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const resources = loadWinuiCatalogue();
const SCOPE = /^(?:svelte|wsc)-/u;

// The declarations each class of a component comes to, and what the validator says of it.
function component({ markup, css }: {
  markup: string;
  css: string;
}) {
  const source = `${markup}\n<style>\n${css}\n</style>\n`;
  const translation = translateComponent({
    filename: "T.svelte",
    source,
    sheetId: "T.svelte",
    resources
  });
  const rules = (translation?.sheet?.rules ?? []).map(({ classes, declarations }) => [
    classes.filter(name => !SCOPE.test(name)).join("."),
    declarations.map(({ property, value }) => `${property}: ${value}`).join("; ")
  ] as const);
  return {
    rules: Object.fromEntries(rules),
    problems: validateComponent({
      source,
      filename: "T.svelte",
      resources
    }).map(({ severity, message }) => `${severity}: ${message}`)
  };
}

const TWO = "<stack-panel><text-block class=\"big tight\" text=\"a\"></text-block><text-block class=\"small tight\" text=\"b\"></text-block></stack-panel>";
const INSIDE = "<button class=\"outer\"><text-block class=\"inner\" text=\"a\"></text-block></button>";

test("a line height as a number is multiplied in the window where each element has a size of its own", () => {
  const { rules, problems } = component({
    markup: TWO,
    css: ".big { font-size: 20px }\n.small { font-size: small }\n.tight { line-height: 1.5; letter-spacing: 1px }"
  });
  assert.deepEqual(problems, []);
  assert.equal(rules["tight"], "line-height: 1.5; letter-spacing: 1px");
});

test("the size of the control around, or a step of the type ramp, is worked out in the build", () => {
  const around = component({
    markup: INSIDE,
    css: ".outer { font-size: 20px }\n.inner { line-height: 1.5; letter-spacing: 1px }"
  });
  assert.deepEqual(around.problems, []);
  assert.equal(around.rules["inner"], "line-height: 30px; letter-spacing: 50");
  const ramp = component({
    markup: "<text-block class=\"title loose\" text=\"a\"></text-block>",
    css: ".title { font: var(--type-title) }\n@media (min-width: 400px) { .loose { line-height: 2 } }"
  });
  assert.deepEqual(ramp.problems, []);
  assert.equal(ramp.rules["loose"], "line-height: 56px");
});

test("a line height as a number with no size anywhere says where to write one", () => {
  const { problems } = component({
    markup: TWO,
    css: ".big { font-size: 20px }\n.tight { line-height: 1.5 }"
  });
  assert.equal(problems.length, 1);
  assert.match(problems.join(), /error: line-height 1\.5: a multiple of the font size .* write font-size in this rule too/u);
});

test("larger, bolder and match-parent step from what a rule gives the element around", () => {
  const { rules, problems } = component({
    markup: INSIDE,
    css: ".outer { font: bold 20px Arial }\n.inner { font-size: larger; font-weight: bolder }"
  });
  assert.deepEqual(problems, []);
  assert.equal(rules["inner"], "font-size: 24px; font-weight: 900");
  const lighter = component({
    markup: INSIDE,
    css: ".outer { font-size: 12px; font-weight: 600 }\n.inner { font-size: smaller; font-weight: lighter }"
  });
  assert.equal(lighter.rules["inner"], "font-size: 10px; font-weight: 400");
});

test("a relative value nothing decides is refused with what to write", () => {
  const { problems } = component({
    markup: INSIDE,
    css: ".inner { font-size: larger; font-weight: bolder; text-align: match-parent }"
  });
  assert.match(problems.join("\n"), /font-size: larger has no WinUI meaning \(it steps from the size around/u);
  assert.match(problems.join("\n"), /font-weight: bolder has no WinUI meaning \(it steps from the weight around/u);
  assert.match(problems.join("\n"), /text-align: match-parent has no WinUI meaning/u);
});

test("white-space: pre warns of text between tags, which is collapsed before WinUI sees it", () => {
  const css = ".log { white-space: pre-wrap }";
  assert.deepEqual(
    component({
    markup: "<text-block class=\"log\" text=\"a  b\"></text-block>",
    css
  }).problems, []
  );
  const { problems } = component({
    markup: "<text-block class=\"log\">a {1} b</text-block>",
    css
  });
  assert.match(problems.join(), /^warning: white-space: pre-wrap keeps the spaces .* <text-block> \(line 1\) are collapsed first; write text=\{\.\.\.\}$/u);
});

test("text-shadow is refused on an element that draws more than its letters", () => {
  const css = ".inner { text-shadow: 1px 1px 2px black }";
  assert.deepEqual(
    component({
    markup: INSIDE,
    css
  }).problems, []
  );
  assert.match(
    component({
    markup: "<button class=\"inner\">a</button>",
    css
  }).problems.join(), /text-shadow: <button> \(line 1\) draws more than letters/u
  );
});
