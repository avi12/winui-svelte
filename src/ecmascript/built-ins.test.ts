import { install, isPresent } from "./built-in.ts";
import type { BuiltIn } from "./built-in.ts";
import { builtIns } from "./catalogue.ts";
import { installBuiltIns } from "./index.ts";
import { outcomeOf } from "./test-support/case.ts";
import { bytesCases } from "./test-support/cases/bytes-cases.ts";
import { collectionCases } from "./test-support/cases/collection-cases.ts";
import { consumingCases } from "./test-support/cases/consuming-cases.ts";
import { groupingCases } from "./test-support/cases/grouping-cases.ts";
import { sequencingCases } from "./test-support/cases/sequencing-cases.ts";
import { sumCases } from "./test-support/cases/sum-cases.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// Each case runs twice: with what the engine has once `installBuiltIns` has filled it in, and with this package's own
// built-in in the place of every one. An engine that has them all (Bun) so proves the table, and this package against it.

const native = builtIns().filter(isPresent).map(builtIn => ({
  builtIn,
  descriptor: Object.getOwnPropertyDescriptor(builtIn.target, builtIn.name)
}));
const installed = installBuiltIns();
const cases = [...collectionCases, ...groupingCases, ...consumingCases, ...sequencingCases, ...sumCases, ...bytesCases];

function withOwn<TResult>(run: () => TResult) {
  for (const { builtIn } of native) {
    install(builtIn);
  }

  try {
    return run();
  } finally {
    for (const { builtIn, descriptor } of native) {
      Object.defineProperty(builtIn.target, builtIn.name, descriptor ?? {});
    }
  }
}

for (const { name, run, gives, throws, events = [], enginesDiffer } of cases) {
  const expected = {
    gives,
    throws,
    events
  };
  test(name, () => {
    if (enginesDiffer === undefined) {
      assert.deepEqual(outcomeOf(run), expected, "as the engine has it");
    }

    assert.deepEqual(withOwn(() => outcomeOf(run)), expected, "as this package has it");
  });
}

function shapeOf({ target, name }: BuiltIn) {
  const { value, ...flags } = Object.getOwnPropertyDescriptor(target, name) ?? {};
  assert.ok(typeof value === "function");
  return {
    ...flags,
    name: value.name,
    length: value.length,
    keys: new Set([...Object.getOwnPropertyNames(value), ...Object.getOwnPropertySymbols(value)]),
    canBeExtended: canExtend(value)
  };
}

// Only what `new` can call can be extended, and making the class calls nothing
function canExtend(value: ObjectConstructor) {
  try {
    const extended = class extends value {};
    return typeof extended === "function";
  } catch {
    return false;
  }
}

test("every built-in is there once, with the specification's name, length and flags", () => {
  const lengths = Object.fromEntries(builtIns().map(({ owner, name, length }) => [`${owner}.${name}`, length]));
  assert.deepEqual(lengths, {
    "Map.prototype.getOrInsert": 2,
    "Map.prototype.getOrInsertComputed": 2,
    "WeakMap.prototype.getOrInsert": 2,
    "WeakMap.prototype.getOrInsertComputed": 2,
    "Iterator.concat": 0,
    "Iterator.zip": 1,
    "Iterator.zipKeyed": 1,
    "Iterator.prototype.chunks": 1,
    "Iterator.prototype.windows": 1,
    "Iterator.prototype.join": 1,
    "Iterator.prototype.includes": 1,
    "Math.sumPrecise": 1,
    "Uint8Array.fromBase64": 1,
    "Uint8Array.fromHex": 1,
    "Uint8Array.prototype.toBase64": 0,
    "Uint8Array.prototype.toHex": 0,
    "Uint8Array.prototype.setFromBase64": 1,
    "Uint8Array.prototype.setFromHex": 1
  });
  for (const builtIn of builtIns()) {
    const expected = {
      writable: true,
      enumerable: false,
      configurable: true,
      name: builtIn.name,
      length: builtIn.length,
      keys: new Set(["length", "name"]),
      canBeExtended: false
    };
    assert.deepEqual(shapeOf(builtIn), expected, `${builtIn.owner}.${builtIn.name}, as the engine has it`);
    assert.deepEqual(withOwn(() => shapeOf(builtIn)), expected, `${builtIn.owner}.${builtIn.name}, as this package has it`);
  }
});

test("what was missing is installed once, and what the engine has stays the engine's", () => {
  const names = builtIns().map(({ owner, name }) => `${owner}.${name}`);
  assert.deepEqual([...installed, ...native.map(({ builtIn: { owner, name } }) => `${owner}.${name}`)].toSorted(), names.toSorted());
  assert.deepEqual(installBuiltIns(), []);
  for (const { builtIn: { target, name }, descriptor } of native) {
    assert.equal(Object.getOwnPropertyDescriptor(target, name)?.value, descriptor?.value);
  }
});
