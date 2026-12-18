import { carryStatics, migrateKept, MigrationKind } from "./migrate-state.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a Set keeps its identity, its members and takes the new seed", () => {
  const old = new Set([1]);
  const migration = migrateKept({
    old,
    fresh: new Set([2])
  });
  migration.apply();

  assert.equal(migration.value, old);
  assert.deepEqual([...old].sort((first, second) => first - second), [1, 2]);
});

test("a changed type or a primitive is re-initialised", () => {
  assert.equal(
    migrateKept({
    old: new Map(),
    fresh: new Set()
  }).kind, MigrationKind.REINITIALISED
  );
  assert.equal(
    migrateKept({
    old: 1,
    fresh: 2
  }).value, 2
  );
});

test("a weak collection keeps the old object", () => {
  const old = new WeakSet();
  assert.equal(
    migrateKept({
    old,
    fresh: new WeakSet()
  }).value, old
  );
});

test("a static the old class had keeps its value; a method stays the new one", () => {
  class Old {
    static members = new Set([1]);
    static run() {
      return "old";
    }
  }
  class Next {
    static members = new Set();
    static extra = 1;
    static run() {
      return "new";
    }
  }
  carryStatics({
    previous: Old,
    next: Next
  });

  assert.equal(Next.members, Old.members);
  assert.equal(Next.extra, 1);
  assert.equal(Next.run(), "new");
});
