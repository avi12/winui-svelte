import { rulesOf } from "#src/css/translate/functions/test-support/described.js";
import { errors } from "#src/css/translate/translate/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("@function: a call is its result, with its parameters and local custom properties written in", () => {
  assert.deepEqual(rulesOf("@function --twice(--a) { result: calc(var(--a) * 2) } .x { width: --twice(3px) }"), [".x { width: 6px }"]);
  assert.deepEqual(rulesOf("@function --f(--a) { result: calc(var(--a) + var(--gap)); --gap: calc(var(--a) * 2) } .x { width: --f(1px) }"), [".x { width: 3px }"]);
});

test("@function: a missing argument is the default, which may read the ones before it", () => {
  const css = "@function --f(--a: 1px, --b: calc(var(--a) * 3)) { result: calc(var(--a) + var(--b)) }";
  assert.deepEqual(rulesOf(`${css} .x { width: --f(); height: --f(2px); min-width: --f(,5px) }`), [".x { width: 4px; height: 8px; min-width: 6px }"]);
});

test("@function: one calls another, and an argument may be a call", () => {
  const css = "@function --add(--a) { result: calc(var(--a) + 1px) } @function --both(--a) { result: --add(--add(var(--a))) }";
  assert.deepEqual(rulesOf(`${css} .x { width: --both(--add(1px)) }`), [".x { width: 4px }"]);
});

test("@function: braces keep the commas of an argument together", () => {
  assert.deepEqual(
    rulesOf("@function --font(--family) { result: var(--family) } .x { font-family: --font({Segoe UI, Arial}) }"),
    [".x { font-family: Segoe UI, Arial }"]
  );
});

test("@function: @media inside gives another result there, and the last that applies wins", () => {
  assert.deepEqual(
    rulesOf("@function --pad() { result: 4px; @media (hover) { result: 8px } } .x { width: --pad() }"),
    [".x { width: 4px }", ".x @ (hover) { width: 8px }"]
  );
});

test("@function: a custom property of the element stays the element's, and a parameter hides it", () => {
  const css = "@function --f(--a) { result: calc(var(--a) + var(--gap) + var(--none, var(--a))) }";
  assert.deepEqual(rulesOf(`${css} :root { --a: 100px; --gap: 10px } .x { width: --f(1px) }`), [".x { width: 12px }"]);
});

test("@function: types are checked, in and out", () => {
  const css = "@function --f(--a <length>) returns <length> { result: var(--a) } @function --g(--a) returns <length> { result: var(--a) }";
  assert.match(errors(`${css} .x { width: --f(red) }`).join(), /width: --a of --f\(\) is a <length>, found "red"/u);
  assert.match(errors(`${css} .x { width: --g(red) }`).join(), /width: the result of --g\(\) is a <length>, found "red"/u);
  assert.deepEqual(rulesOf(`${css} .x { width: --f(calc(1px * 2)) }`), [".x { width: 2px }"]);
  assert.deepEqual(rulesOf("@function --f(--a type(<length> | auto)) { result: var(--a) } .x { width: --f(auto) }"), [".x { width: auto }"]);
});

test("@function: what is wrong with one says what to write", () => {
  assert.match(errors("@function --f() { --a: 1px } .x { opacity: 1 }").join(), /@function --f\(\) has no result/u);
  assert.match(errors("@function f() { result: 1px } .x { opacity: 1 }").join(), /@function takes a name with parentheses/u);
  assert.match(errors("@function --f(--a) { result: 1px } .x { width: --f() }").join(), /--f\(\) needs a value for --a, which has no default/u);
  assert.match(errors("@function --f() { result: 1px } .x { width: --f(1px) }").join(), /--f\(\) takes 0 arguments, found 1/u);
  assert.match(errors("@function --f() { result: --f() } .x { width: --f() }").join(), /@function --f\(\) calls itself/u);
  assert.match(errors("@function --f() { result: var(--a); --a: var(--b); --b: var(--a) } .x { width: --f() }").join(), /--a in @function --f\(\) is defined by itself/u);
  assert.match(errors(".x { width: --none(1px) }").join(), /--none\(\) is not a @function this stylesheet declares/u);
});

test("if(media()) is the other value in the rule, and its own under the query", () => {
  assert.deepEqual(
    rulesOf(".x { width: if(media(width > 600px): 10px; else: 20px) }"),
    [".x { width: 20px }", ".x @ width > 600 { width: 10px }"]
  );
});

test("if(): the first branch that holds wins, so a later rule is an earlier branch", () => {
  assert.deepEqual(
    rulesOf(".x { width: if(media(hover): 1px; media(pointer: fine): 2px; else: 3px) }"),
    [".x { width: 3px }", ".x @ (pointer: fine) { width: 2px }", ".x @ (hover) { width: 1px }"]
  );
});

test("if(supports()) is answered in the build, and takes and, or and not", () => {
  assert.deepEqual(rulesOf(".x { width: if(supports(color: red): 1px; else: 2px) }"), [".x { width: 1px }"]);
  assert.deepEqual(rulesOf(".x { width: if(supports(nonsense: 1): 1px; else: 2px) }"), [".x { width: 2px }"]);
  assert.deepEqual(rulesOf(".x { width: if((not supports(color: red)) or supports(opacity: 1): 1px; else: 2px) }"), [".x { width: 1px }"]);
  assert.deepEqual(
    rulesOf(".x { width: if(supports(color: red) and media(hover): 1px; else: 2px) }"),
    [".x { width: 2px }", ".x @ (hover) { width: 1px }"]
  );
});

test("if() may be a part of a value, and one of another", () => {
  assert.deepEqual(
    rulesOf(".x { width: calc(1px + if(media(hover): 2px; else: if(supports(color: red): 4px; else: 8px))) }"),
    [".x { width: 5px }", ".x @ (hover) { width: 3px }"]
  );
});

test("if() with no branch that holds leaves the property unset", () => {
  assert.deepEqual(rulesOf(".x { width: if(media(hover): 1px) }"), [".x { width: unset }", ".x @ (hover) { width: 1px }"]);
});

test("a declaration after an if() still wins over its branch", () => {
  assert.deepEqual(
    rulesOf(".x { margin: if(media(hover): 1px; else: 2px); margin-left: 9px; color: red }").at(1),
    ".x @ (hover) { margin-top: 1px; margin-right: 1px; margin-bottom: 1px; margin-left: 1px; margin-left: 9px }"
  );
});

test("if() of a color scheme on :root follows the theme", () => {
  assert.deepEqual(
    rulesOf(":root { --c: if(media(prefers-color-scheme: dark): red; else: blue) } .x { color: var(--c) }"),
    [".x { color: blue }", ".x @ (prefers-color-scheme: dark) { color: red }"]
  );
});

test("if(): what cannot be read says what to write", () => {
  assert.match(errors(".x { width: if(3px) }").join(), /if\(3px\) is not an if\(\)/u);
  assert.match(errors(".x { width: if(screen(1px): 3px; else: 1px) }").join(), /screen is not a test of an if\(\)/u);
  assert.match(errors(".x { width: if(media(hover) media(print): 3px) }").join(), /is not a condition of an if\(\)/u);
  assert.match(errors("@keyframes k { to { opacity: if(media(hover): 1; else: 0) } } .x { opacity: 1 }").join(), /if\(media\(\)\) in @keyframes has no WinUI meaning/u);
});
