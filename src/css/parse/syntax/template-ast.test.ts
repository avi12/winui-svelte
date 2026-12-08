import { templateAst } from "./template-ast.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a source is parsed once while it is among the last few", () => {
  const source = "<div>a</div>";
  const first = templateAst(source);
  assert.equal(templateAst(source), first);
  for (const text of ["b", "c", "d", "e"]) {
    templateAst(`<div>${text}</div>`);
  }

  assert.notEqual(templateAst(source), first);
});

test("a source that does not parse throws each time", () => {
  assert.throws(() => templateAst("<div"));
  assert.throws(() => templateAst("<div"));
});
