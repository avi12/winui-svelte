import { resolveRelationalSelectors } from "#src/css/relational/relational.js";
import { translateStyleSheet } from "#src/css/translate/translate.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const resources = loadWinuiCatalogue();

function resolved({ markup, css }: {
  markup: string;
  css: string;
}) {
  return resolveRelationalSelectors({
    source: `${markup}\n<style>\n${css}\n</style>`,
    file: "t.svelte"
  });
}

function messagesOf(input: {
  markup: string;
  css: string;
}) {
  return resolved(input).diagnostics.map(({ message }) => message).join("\n");
}

// The declarations the rules give each element of the markup, by the generated classes it was given.
function stylesOf(input: {
  markup: string;
  css: string;
}) {
  const { source, diagnostics } = resolved(input);
  assert.deepEqual(diagnostics, []);
  const [markup = "", style = ""] = source.split("<style>");
  const translation = translateStyleSheet({
    file: "t.svelte",
    css: style.replace("</style>", ""),
    resources
  });
  assert.deepEqual(translation.diagnostics.filter(({ severity }) => severity === "error"), []);
  return [...markup.matchAll(/<(?<tag>[\w-]+)(?:\s[^>]*?class="(?<classes>[^"]*)")?/gu)].map(({ groups }) => {
    const classes = (groups?.["classes"] ?? "").split(" ");
    const values = new Map<string, string>();
    const rules = translation.sheet.rules.toSorted((first, second) => first.specificity - second.specificity || first.order - second.order);
    for (const rule of rules) {
      const isTyped = rule.elementType === null || rule.elementType === groups?.["tag"];
      const isMatched = isTyped && rule.media === undefined && rule.classes.every(name => classes.includes(name));
      for (const { property, value } of isMatched ? rule.declarations : []) {
        values.set(property, value);
      }
    }

    return [...values].map(([property, value]) => `${property}: ${value}`).join("; ");
  });
}

const THREE = "<stack-panel><border class=\"x\"></border><border class=\"x\"></border><border class=\"x\"></border></stack-panel>";

test("sibling-index() and sibling-count() are each element's own", () => {
  assert.deepEqual(
    stylesOf({
    markup: THREE,
    css: ".x { width: calc(10px * sibling-index()); height: calc(30px / sibling-count()) }"
  }), ["", "width: 10px; height: 10px", "width: 20px; height: 10px", "width: 30px; height: 10px"]
  );
});

test("a custom property holds them for the rest of the rule", () => {
  assert.deepEqual(
    stylesOf({
    markup: THREE,
    css: ".x { --i: sibling-index(); width: calc(var(--i) * 2px) }"
  }), ["", "width: 2px", "width: 4px", "width: 6px"]
  );
});

test("a custom function may ask for them", () => {
  assert.deepEqual(
    stylesOf({
    markup: THREE,
    css: "@function --step(--by) { result: calc(sibling-index() * var(--by)) } .x { width: --step(3px) }"
  }), ["", "width: 3px", "width: 6px", "width: 9px"]
  );
});

test("the selector keeps its strength, so a later rule still wins", () => {
  assert.deepEqual(
    stylesOf({
    markup: THREE,
    css: ".x { width: calc(sibling-index() * 1px) } .x { width: 9px }"
  }), ["", "width: 9px", "width: 9px", "width: 9px"]
  );
});

test("a state and an at-rule stay around the value", () => {
  const { source } = resolved({
    markup: THREE,
    css: ".x:hover { width: calc(sibling-index() * 1px) } @media (hover) { .x { height: calc(sibling-index() * 1px) } }"
  });
  assert.match(source, /\.x:hover:where\(\.wsc-1\) \{ width: calc\(1 \* 1px\); \}/u);
  assert.match(source, /@media \(hover\) \{ \.x \{ \} +\.x:where\(\.wsc-\d+\) \{ height:/u);
});

test("siblings the markup does not fix are an error that says what to write", () => {
  assert.match(
    messagesOf({
    markup: "<stack-panel>{#each items as item}<border class=\"x\"></border>{/each}</stack-panel>",
    css: ".x { width: calc(sibling-index() * 1px) }"
  }), /width: <border> has siblings that depend on an \{#if\}, an \{#each\}.*sibling-index\(\) has no fixed place to give: in an \{#each items as item, i\}, write the value on the element/u
  );
});

test("attr() reads the text of an attribute in its unit or type, or takes the fallback", () => {
  assert.deepEqual(
    stylesOf({
    markup: "<stack-panel><border class=\"x\" data-w=\"12\" data-o={0.5}></border><border class=\"x\" data-w=\"wide\"></border></stack-panel>",
    css: ".x { width: attr(data-w px, 3px); opacity: attr(data-o type(<number>), 1); height: attr(data-h px) }"
  }), ["", "width: 12px; opacity: 0.5; height: unset", "width: 3px; opacity: 1; height: unset"]
  );
  assert.deepEqual(
    stylesOf({
    markup: "<stack-panel><text-block class=\"x\" data-font=\"Segoe UI\"></text-block></stack-panel>",
    css: ".x { font-family: attr(data-font) }"
  }), ["", "font-family: \"Segoe UI\""]
  );
});

test("attr() of an expression is an error", () => {
  assert.match(
    messagesOf({
    markup: "<border class=\"x\" data-w={width}></border>",
    css: ".x { width: attr(data-w px) }"
  }), /<border> sets data-w with an expression or a spread/u
  );
});

test("an element takes a custom property from the element around it", () => {
  assert.deepEqual(
    stylesOf({
    markup: "<stack-panel class=\"card\"><border class=\"x\"></border></stack-panel><border class=\"x\"></border>",
    css: ".card { --pad: 8px } .x { width: var(--pad); height: calc(var(--pad, 1px) * 2) }"
  }), ["", "width: 8px; height: 16px", "width: unset; height: 2px"]
  );
});

test("the nearest element around wins, and the element's own value over both", () => {
  assert.deepEqual(
    stylesOf({
    markup: "<stack-panel class=\"a\"><stack-panel class=\"b\"><border class=\"x\"></border><border class=\"x own\"></border></stack-panel></stack-panel>",
    css: ".b { --pad: 2px } .a { --pad: 1px } .own { --pad: 3px } .x { width: var(--pad) }"
  }), ["", "", "width: 2px", "width: 3px"]
  );
});

test("a value is worked out on the element that declares it", () => {
  assert.deepEqual(
    stylesOf({
    markup: "<stack-panel class=\"card\"><border class=\"x\"></border></stack-panel>",
    css: ".card { --gap: 8px; --big: calc(var(--gap) * 2) } .x { --gap: 100px; width: var(--big) }"
  }), ["", "width: 16px"]
  );
});

test("a property registered with inherits: false stays the element's own", () => {
  assert.deepEqual(
    stylesOf({
    markup: "<stack-panel class=\"card\"><border class=\"x\"></border></stack-panel>",
    css: "@property --pad { syntax: '<length>'; inherits: false; initial-value: 1px } .card { --pad: 8px } .x { width: var(--pad) }"
  }), ["", "width: 1px"]
  );
});

test("a value an at-rule gives the element around is given under it", () => {
  const { source } = resolved({
    markup: "<stack-panel class=\"card\"><border class=\"x\"></border></stack-panel>",
    css: ".card { --pad: 1px } @media (hover) { .card { --pad: 2px } } .x { width: var(--pad) }"
  });
  assert.match(source, /:where\(\.wsc-1\) \{ --winui-inherited--pad: 1px; \} @media \(hover\) \{ :where\(\.wsc-1\) \{ --winui-inherited--pad: 2px; \} \}/u);
});

test("a value that a class toggled around the element changes is an error where it is read", () => {
  const { source } = resolved({
    markup: "<stack-panel class=\"card\" class:open={isOpen}><border class=\"x\"></border></stack-panel>",
    css: ".card { --pad: 1px } .open { --pad: 2px } .x { width: var(--pad) }"
  });
  const { diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: source.split("<style>")[1]?.replace("</style>", "") ?? "",
    resources
  });
  assert.match(diagnostics.map(({ message }) => message).join(), /width: a custom property it reads is set on an element around this one by a class or a state that changes/u);
});

test("inherit on a control the rule reaches by a class is an error", () => {
  assert.match(
    messagesOf({
    markup: "<button class=\"x\"></button>",
    css: ".x { color: inherit }"
  }), /color: inherit has no WinUI meaning \(WinUI's own style of a <button> sets it/u
  );
  assert.equal(
    messagesOf({
    markup: "<text-block class=\"x\"></text-block>",
    css: ".x { color: inherit }"
  }), ""
  );
});
