import assert from "node:assert/strict";
import { test } from "node:test";
import { definePageScript } from "./page.ts";
import { PAGE_SCRIPTS_KEY } from "./protocol.ts";

function resultOf(name: string) {
  const value: unknown = Object.getOwnPropertyDescriptor(globalThis, Symbol.for(PAGE_SCRIPTS_KEY))?.value;
  assert.ok(typeof value === "object" && value !== null && "results" in value && value.results instanceof Map);
  return value.results.get(name);
}

function isCounter(value: unknown): value is { count: number } {
  return typeof value === "object" && value !== null && "count" in value && typeof value.count === "number";
}

test("a swap hands the parts over, re-registers the listeners and reports it", () => {
  const listeners = new Set<string>();
  const make = (label: string) => () => definePageScript({
    name: "overlay",
    start({ part }) {
      const counter = part("counter", {
        isValid: isCounter,
        create: () => ({ count: 0 })
      });
      counter.count += 1;
      listeners.add(label);
      return { stop: () => listeners.delete(label) };
    }
  });
  make("v1")();
  assert.equal(resultOf("overlay")?.outcome, "started");
  make("v2")();
  assert.equal(resultOf("overlay")?.outcome, "swapped");
  assert.deepEqual([...listeners], ["v2"]);
  let seen = 0;
  definePageScript({
    name: "overlay",
    start({ part }) {
      seen = part("counter", {
        isValid: isCounter,
        create: () => ({ count: 0 })
      }).count;
      return undefined;
    }
  });
  assert.equal(seen, 2);
});

test("a part that fails its guard is rebuilt and named", () => {
  definePageScript({
    name: "guarded",
    start({ part }) {
      part("store", {
        isValid: isCounter,
        create: () => ({ count: 1 })
      });
      return undefined;
    }
  });
  definePageScript({
    name: "guarded",
    start({ part }) {
      part("store", {
        isValid: (value): value is string => typeof value === "string",
        create: () => "fresh"
      });
      return undefined;
    }
  });
  assert.deepEqual(resultOf("guarded")?.rebuilt, ["store"]);
});

test("a version that throws is undone and the earlier one runs again", () => {
  const listeners = new Set<string>();
  definePageScript({
    name: "fragile",
    start() {
      listeners.add("v1");
      return { stop: () => listeners.delete("v1") };
    }
  });
  definePageScript({
    name: "fragile",
    start() {
      throw new Error("boom");
    }
  });
  assert.equal(resultOf("fragile")?.outcome, "rolled-back");
  assert.equal(resultOf("fragile")?.error, "boom");
  assert.deepEqual([...listeners], ["v1"]);
});
