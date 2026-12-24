import { parseSelectorList } from "./selectors.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

function rulesOf(selector: string) {
  return parseSelectorList(selector).map(result => (result.isValid ? {
    classes: result.selector.classes,
    notClasses: result.selector.notClasses,
    states: [...result.selector.state === null ? [] : [result.selector.state], ...result.selector.moreStates],
    notStates: result.selector.notStates
  } : result.reason));
}

function reasonOf(selector: string) {
  const [result] = parseSelectorList(selector);
  return result?.isValid === false ? result.reason : "";
}

test("a compound may ask for several states, wanted and not wanted", () => {
  assert.deepEqual(rulesOf(".a:hover:focus:not(:disabled):not(.b)"), [{
    classes: ["a"],
    notClasses: ["b"],
    states: ["hover", "focus"],
    notStates: ["disabled"]
  }]);
});

test("a list inside a compound is a rule for each of its selectors", () => {
  assert.deepEqual(rulesOf(".a:is(.b, :hover)").map(rule => (typeof rule === "string" ? rule : [rule.classes, rule.states])), [
    [["a", "b"], []],
    [["a"], ["hover"]]
  ]);
  assert.deepEqual(rulesOf(".a:not(.b:hover)").map(rule => (typeof rule === "string" ? rule : [rule.notClasses, rule.notStates])), [
    [["b"], []],
    [[], ["hover"]]
  ]);
  assert.equal(rulesOf(".a:not(.b, .c)").length, 1);
});

test("what can never be is no rule", () => {
  assert.deepEqual(rulesOf(".a:hover:not(:hover)"), []);
  assert.deepEqual(rulesOf("border:is(button)"), []);
});

test("every selector of a list counts as the strongest of an :is()", () => {
  const weights = parseSelectorList(":is(.a, border):hover").map(result => result.isValid && result.selector.specificity);
  assert.deepEqual(weights, [200, 200]);
});

test("a language and a direction are states", () => {
  assert.deepEqual(rulesOf(".a:lang(en, \"*-CH\"):dir(rtl)").map(rule => (typeof rule === "string" ? rule : rule.states)), [["lang-en", "dir-rtl"], ["lang-*-ch", "dir-rtl"]]);
  assert.match(reasonOf(".a:lang()"), /takes language ranges/u);
  assert.match(reasonOf(".a:dir(up)"), /takes ltr or rtl/u);
});

test("each selector WinUI cannot answer says why", () => {
  for (const [selector, reason] of [
    [".a:visited", /Windows keeps no history/u],
    [".a::before", /write the element in the markup/u],
    [".a::-webkit-scrollbar", /--scroll-bar-thumb-fill/u],
    ["[a]", /a component's markup/u],
    ["#a", /a component's markup/u],
    [".a .b", /in the component's own <style>/u],
    [".a:foo", /has no WinUI meaning in a selector$/u],
    [":root.a", /cannot be combined/u]
  ] as const) {
    assert.match(reasonOf(selector), reason, selector);
  }
});

test("a list that forgives leaves out what nobody knows, and only that", () => {
  const [forgiven, ...rest] = parseSelectorList(":is(.a, :-moz-foo)");
  assert.equal(rest.length, 0);
  assert.match(forgiven?.isValid === true ? forgiven.warnings.join() : "", /":-moz-foo" is left out of :is\(\)/u);
  assert.match(reasonOf(":is(:-moz-foo)"), /has no WinUI meaning/u);
  assert.match(reasonOf(":is(.a, .b > .c)"), /descendant, child and sibling/u);
  assert.match(reasonOf(".a:not(:-moz-foo)"), /has no WinUI meaning/u);
});
