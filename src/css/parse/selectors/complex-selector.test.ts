import { Combinator, parseComplexSelector, splitSelectorList } from "./complex-selector.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

function compoundsOf(selector: string) {
  const parsed = parseComplexSelector(selector);
  assert.ok(parsed.isValid, selector);
  return parsed.compounds;
}

test("compounds and the combinators between them", () => {
  const compounds = compoundsOf("stack-panel.list > .item:nth-child(2n+1) + .b ~ .c .d");
  assert.deepEqual(compounds.map(compound => compound.combinator), [
    null,
    Combinator.CHILD,
    Combinator.NEXT_SIBLING,
    Combinator.LATER_SIBLING,
    Combinator.DESCENDANT
  ]);
  assert.equal(compounds[0]?.elementType, "stack-panel");
  assert.deepEqual(compounds[1]?.pseudoClasses, [{
    name: "nth-child",
    argument: "2n+1"
  }]);
});

test("ids, attributes in every form, and a part of the element", () => {
  const [compound] = compoundsOf("text-box#one[header][a~=\"x y\"][data-b|='c' I][d=e s]::placeholder");
  assert.deepEqual(compound?.ids, ["one"]);
  assert.deepEqual(compound.attributes.map(({ name, operator, value, isCaseInsensitive }) => [name, operator, value, isCaseInsensitive]), [
    ["header", "", "", false],
    ["a", "~=", "x y", false],
    ["data-b", "|=", "c", true],
    ["d", "=", "e", false]
  ]);
  assert.equal(compound.pseudoElement?.name, "placeholder");
  assert.equal(compoundsOf(".a:before")[0]?.pseudoElement?.name, "before", "CSS 2 wrote it with one colon");
});

test("escapes and letters beyond ASCII are part of a name", () => {
  assert.deepEqual(compoundsOf(String.raw`.md\:flex.\31 0.grün`)[0]?.classes, ["md:flex", "10", "grün"]);
});

test("any namespace is no namespace, and one of its own has none", () => {
  assert.equal(compoundsOf("*|border")[0]?.elementType, "border");
  assert.equal(compoundsOf("*|*")[0]?.elementType, null);
  assert.equal(parseComplexSelector("svg|a").isValid, false);
});

test("what is no selector cannot be read", () => {
  for (const selector of ["", ".a >", ".a > > .b", ".", "[a", "[=b]", ".a%", "50%"]) {
    assert.equal(parseComplexSelector(selector).isValid, false, selector);
  }
});

test("a list is split outside brackets and strings", () => {
  assert.deepEqual(splitSelectorList(".a, :is(.b, .c), [d=\",\"]"), [".a", ":is(.b, .c)", "[d=\",\"]"]);
});
