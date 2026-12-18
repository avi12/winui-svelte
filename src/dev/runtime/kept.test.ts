import assert from "node:assert/strict";
import { test } from "node:test";
import type { KeptOutcome } from "./dev-registry.ts";
import { devRegistry } from "./dev-registry.ts";
import { keepIn } from "./kept.ts";

interface Counter {
  count: number;
}

function isCounter(value: unknown): value is Counter {
  return typeof value === "object" && value !== null && "count" in value && typeof value.count === "number";
}

function fixture() {
  const kept = new Map<string, { readonly value: unknown }>();
  const outcomes: KeptOutcome[] = [];
  return {
    kept,
    outcomes
  };
}

test("a kept value is the same object while it is valid", () => {
  const { kept, outcomes } = fixture();
  let made = 0;
  const create = () => {
    made += 1;
    return { count: made };
  };
  const first = keepIn({
    kept,
    outcomes,
    name: "counter",
    create,
    isValid: isCounter
  });
  const second = keepIn({
    kept,
    outcomes,
    name: "counter",
    create,
    isValid: isCounter
  });
  assert.equal(first, second);
  assert.equal(made, 1);
  assert.deepEqual(outcomes, [{
    name: "counter",
    isRecreated: false
  }]);
});

test("a value that fails its guard is made again", () => {
  const { kept, outcomes } = fixture();
  keepIn({
    kept,
    outcomes,
    name: "counter",
    create: () => ({ total: 1 })
  });
  const next = keepIn({
    kept,
    outcomes,
    name: "counter",
    create: () => ({ count: 2 }),
    isValid: isCounter
  });
  assert.equal(next.count, 2);
  assert.deepEqual(outcomes, [{
    name: "counter",
    isRecreated: true
  }]);
});

test("each name keeps its own object", () => {
  const { kept, outcomes } = fixture();
  const first = keepIn({
    kept,
    outcomes,
    name: "a",
    create: () => ({})
  });
  const second = keepIn({
    kept,
    outcomes,
    name: "b",
    create: () => ({})
  });
  assert.notEqual(first, second);
});

test("the registry is one object across reads", () => {
  assert.equal(devRegistry(), devRegistry());
});
