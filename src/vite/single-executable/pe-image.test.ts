import { setGuiSubsystem, Subsystem, subsystemOf, withoutSignature } from "./pe-image.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// The headers of a signed 64-bit console program, and nothing of its code.
const PE_HEADER = 0x80;
const OPTIONAL_HEADER = PE_HEADER + 24;
const CHECKSUM = OPTIONAL_HEADER + 64;
const SUBSYSTEM = OPTIONAL_HEADER + 68;
const SIGNATURE_DIRECTORY = OPTIONAL_HEADER + 144;
const UNSIGNED_BYTES = 0x2_00;
const SIGNATURE_BYTES = 0x40;

function consoleProgram() {
  const image = Buffer.alloc(UNSIGNED_BYTES + SIGNATURE_BYTES, 0xAA);
  image.write("MZ", 0, "latin1");
  image.writeUInt32LE(PE_HEADER, 0x3C);
  image.write("PE\0\0", PE_HEADER, "latin1");
  image.writeUInt16LE(0x2_0B, OPTIONAL_HEADER);
  image.writeUInt32LE(0x12_34, CHECKSUM);
  image.writeUInt16LE(Subsystem.CONSOLE, SUBSYSTEM);
  image.writeUInt32LE(UNSIGNED_BYTES, SIGNATURE_DIRECTORY);
  image.writeUInt32LE(SIGNATURE_BYTES, SIGNATURE_DIRECTORY + 4);
  return image;
}

test("the subsystem becomes GUI and no other byte changes", () => {
  const image = consoleProgram();
  const before = Buffer.from(image);
  setGuiSubsystem(image);
  assert.equal(subsystemOf(image), Subsystem.GUI);
  before.writeUInt16LE(Subsystem.GUI, SUBSYSTEM);
  assert.deepEqual(image, before);
});

test("the signature, its directory entry and the checksum go", () => {
  const image = withoutSignature(consoleProgram());
  assert.equal(image.length, UNSIGNED_BYTES);
  assert.equal(image.readBigUInt64LE(SIGNATURE_DIRECTORY), 0n);
  assert.equal(image.readUInt32LE(CHECKSUM), 0);
});

test("a program with no signature keeps its length", () => {
  const image = withoutSignature(consoleProgram());
  assert.equal(withoutSignature(image).length, UNSIGNED_BYTES);
});

for (const [name, image] of [
  ["an empty file", Buffer.alloc(0)],
  ["a text file", Buffer.from("MZ is how this text starts, and it is long enough to hold a header pointer, or so it seems")],
  ["a file cut inside its headers", consoleProgram().subarray(0, SUBSYSTEM)]
] as const) {
  test(`${name} is refused, unchanged`, () => {
    const before = Buffer.from(image);
    assert.throws(() => setGuiSubsystem(image), /not a 64-bit Windows executable/u);
    assert.deepEqual(image, before);
  });
}

test("a 32-bit program is refused", () => {
  const image = consoleProgram();
  image.writeUInt16LE(0x1_0B, OPTIONAL_HEADER);
  assert.throws(() => withoutSignature(image), /not a 64-bit Windows executable/u);
});
