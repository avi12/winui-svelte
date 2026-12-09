import { withAttribute } from "./source-edit.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const FILE = "<script>\n  let on = true;\n</script>\n\n<button name=\"save\" isEnabled={on} />\n<border>\n</border>\n";

const CASES = [
  {
    line: 5,
    name: "isEnabled",
    value: false,
    expected: "<button name=\"save\" isEnabled={false} />"
  },
  {
    line: 5,
    name: "name",
    value: "send",
    expected: "<button name=\"send\" isEnabled={on} />"
  },
  {
    line: 5,
    name: "width",
    value: 80,
    expected: "<button name=\"save\" isEnabled={on} width={80} />"
  },
  {
    line: 6,
    name: "padding",
    value: "4",
    expected: "<border padding=\"4\">"
  }
];

test("an attribute is replaced, added, and written as an expression for a number or boolean", () => {
  for (const { line, name, value, expected } of CASES) {
    const changed = withAttribute({
      text: FILE,
      line,
      column: 0,
      name,
      value
    });
    assert.equal(changed?.split("\n")[line - 1], expected);
  }
});

test("nothing is written where no start tag is", () => {
  const result = withAttribute({
    text: FILE,
    line: 1,
    column: 3,
    name: "a",
    value: "b"
  });
  assert.equal(result, null);
});
