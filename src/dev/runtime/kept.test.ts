import assert from "node:assert/strict";
import { test } from "node:test";
import { keepIn } from "./kept.ts";
import { devRegistry } from "./dev-registry.ts";

interface Counter {
  count: number;
}

function isCounter(value: unknown): value is Counter {
  return typeof value === "object" && value !== null && "count" in value && typeof value.count === "number";
}

test("a kept value is the same object while it is valid", () => {
  const kept = new Map<string, { readonly value: unknown }>();
  let made = 0;
  const create = () => {
    made += 1;
    return { count: made };
  };
  const first = keepIn({
     kept,
     name: "counter",
     create,
     isValid: isCounter 
  });
  const second = keepIn({
     kept,
     name: "counter",
     create,
     isValid: isCounter 
  });
  assert.equal(first, second);
  assert.equal(made, 1);
});

test("a value that fails its guard is made again", () => {
  const kept = new Map<string, { readonly value: unknown }>();
  keepIn({
     kept,
     name: "counter",
     create: () => ({ total: 1 }) 
  });
  const next = keepIn({
     kept,
     name: "counter",
     create: () => ({ count: 2 }),
     isValid: isCounter 
  });
  assert.equal(next.count, 2);
  assert.equal(
    keepIn({
     kept,
     name: "counter",
     create: () => ({ count: 3 }),
     isValid: isCounter 
  }), next
  );
});

test("each name keeps its own object", () => {
  const kept = new Map<string, { readonly value: unknown }>();
  const first = keepIn({
     kept,
     name: "a",
     create: () => ({}) 
  });
  const second = keepIn({
     kept,
     name: "b",
     create: () => ({}) 
  });
  assert.notEqual(first, second);
});

test("the registry is one object across reads", () => {
  assert.equal(devRegistry(), devRegistry());
});
