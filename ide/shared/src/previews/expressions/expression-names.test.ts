import assert from "node:assert/strict";
import { test } from "node:test";

import { enumMembersOf, identifiersOf } from "./expression-names.ts";
import { literalsOf } from "./string-literals.ts";

test("names are the variables of an expression, not strings, properties or keys", () => {
  assert.deepEqual(
    identifiersOf("on ? icon : 'text'").map(spot => spot.name),
    ["on", "icon"]
  );
  assert.deepEqual(
    identifiersOf("a.icon + b[c]").map(spot => spot.name),
    ["a", "b", "c"]
  );
  assert.deepEqual(
    identifiersOf("{ icon: x, y }").map(spot => spot.name),
    ["x", "y"]
  );
});

test("an enum member is found by dot and by string, with the span of its name", () => {
  const expression = 'on ? FluentGlyph.Save : FluentGlyph["Play"]';
  const found = enumMembersOf({
     expression,
     enumName: "FluentGlyph",
     isIndexed: true 
  });
  assert.deepEqual(
    found.map(member => expression.slice(member.start, member.end)),
    ["Save", "Play"]
  );
  assert.deepEqual(
    enumMembersOf({
       expression,
       enumName: "FluentGlyph",
       isIndexed: false 
    }).map(member => member.name),
    ["Save"]
  );
  assert.deepEqual(
    enumMembersOf({
     expression: "Other.Save",
     enumName: "FluentGlyph",
     isIndexed: true 
  }), []
  );
});

test("an expression that does not parse has no names, members or literals", () => {
  assert.deepEqual(identifiersOf("a ? ("), []);
  assert.deepEqual(literalsOf({ expression: "'open" }), []);
});
