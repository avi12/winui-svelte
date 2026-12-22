import { signatureStatus } from "./native.ts";
import { checkNodeExecutable, nodeAbilities } from "./node-executable.ts";
import { isBun } from "#src/runtime/runtime-engine.js";
import assert from "node:assert/strict";
import { test } from "node:test";

for (const [version, canBuildExecutable] of [
  ["v24.0.0\n", false],
  ["v25.4.9\n", false],
  ["v25.5.0\n", true],
  ["v26.0.1\n", true]
] as const) {
  test(`${version.trim()} ${canBuildExecutable ? "builds the executable itself" : "makes the blob only"}`, () => {
    assert.deepEqual(nodeAbilities(version), { canBuildExecutable });
  });
}

for (const version of ["v22.21.0\n", "1.4.5\n", ""]) {
  test(`"${version.trim()}" is refused`, () => {
    assert.throws(() => nodeAbilities(version), /is not Node 24 or later/u);
  });
}

test("a signed Node passes the check", { skip: isBun() }, async () => {
  assert.equal(signatureStatus(process.execPath), 0);
  await checkNodeExecutable(process.execPath);
});

test("a file with no signature is refused before it runs", async () => {
  await assert.rejects(checkNodeExecutable(import.meta.filename), /has no valid Authenticode signature \(0x800B/u);
});
