import { emptyVariantBytes, numberVariantBytes, propertyKeyBytes, textAddressOf, textVariantBytes } from "./property-bytes.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a PROPERTYKEY is the GUID with its first three fields little-endian, then the number", () => {
  const bytes = propertyKeyBytes({
    formatId: "38652BCA-4329-4E74-86F9-39CF29345EEA",
    propertyId: 2
  });
  assert.equal(bytes.toString("hex"), "ca2b65382943744e86f939cf29345eea" + "02000000");
});

test("a number is VT_UINT at offset 0 and the value at offset 8 of 24 bytes", () => {
  assert.equal(numberVariantBytes(0x80_01).toString("hex"), "1700000000000000" + "0180000000000000" + "0000000000000000");
});

test("a text is VT_LPWSTR and its address", () => {
  const bytes = textVariantBytes(0x12_34_56_78_9An);
  assert.equal(bytes.toString("hex"), "1f00000000000000" + "9a78563412000000" + "0000000000000000");
  assert.equal(textAddressOf(bytes), 0x12_34_56_78_9An);
});

test("a value that is not text has no text address", () => {
  assert.equal(textAddressOf(emptyVariantBytes()), undefined);
  assert.equal(textAddressOf(numberVariantBytes(1)), undefined);
});
