import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { validateComponent } from "#src/css/validate/validate.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const resources = loadWinuiCatalogue();

function messagesOf({ markup, css }: {
  markup: string;
  css: string;
}) {
  return validateComponent({
    source: `${markup}\n<style>\n  ${css}\n</style>`,
    filename: "States.svelte",
    resources
  }).map(({ code, message }) => `${code}: ${message}`);
}

test("a state none of the styled elements is ever in is an error", () => {
  for (const [markup, css, message] of [
    ["<border class=\"a\"/>", ".a:checked { opacity: 0.5 }", /unsupported-on-element: :checked has no WinUI meaning on <border>/u],
    ["<stack-panel class=\"a\"/>", ".a:hover:disabled { opacity: 0.5 }", /only a control can be disabled/u],
    ["<radio-button class=\"a\"/>", ".a:indeterminate { opacity: 0.5 }", /:not\(:has\(:checked\)\)/u],
    ["<date-picker class=\"a\"/>", ".a:open { opacity: 0.5 }", /CalendarDatePicker/u]
  ] as const) {
    assert.match(
      messagesOf({
      markup,
      css
    }).join(), message, css
    );
  }
});

test("a state one of the styled elements can be in, or may be, is taken", () => {
  for (const [markup, css] of [
    ["<border class=\"a\"/><check-box class=\"a\"/>", ".a:checked { opacity: 0.5 }"],
    ["<border class=\"a\"/>", ".a:not(:checked):read-only { opacity: 0.5 }"],
    ["<border class={x}/><Card class=\"a\"/>", ".a:checked { opacity: 0.5 }"],
    ["<expander class=\"a\"/>", ".a:open { opacity: 0.5 }"]
  ] as const) {
    assert.deepEqual(
      messagesOf({
      markup,
      css
    }), [], css
    );
  }
});
