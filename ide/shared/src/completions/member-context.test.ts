import assert from "node:assert/strict";
import { test } from "node:test";
import { memberEnumOf } from "./member-context.ts";

test("names the enum whose member is being typed", () => {
  assert.equal(memberEnumOf("glyph={FluentGlyph.Sa"), "FluentGlyph");
  assert.equal(memberEnumOf("font={SystemFont."), "SystemFont");
  assert.equal(memberEnumOf("glyph={FluentGlyph[\"Sa"), "FluentGlyph");
});

test("names nothing for another object or a finished expression", () => {
  assert.equal(memberEnumOf("glyph={Other.Sa"), undefined);
  assert.equal(memberEnumOf("glyph={FluentGlyph.Save} x"), undefined);
});
