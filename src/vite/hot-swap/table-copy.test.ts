import { isAsMade, replaceContents, tableCopyOf } from "./table-copy.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

function scale(size: number) {
  return size * 2;
}

test("a container of plain values is as made until something in it changes, however deep", () => {
  const table = {
    names: ["one"],
    sizes: new Map([["small", { width: 1 }]]),
    kinds: new Set(["a"]),
    pattern: /a/u,
    scale
  };
  const copy = tableCopyOf(table);
  assert.equal(
    isAsMade({
    value: table,
    copy
  }), true
  );

  table.names.push("two");
  assert.equal(
    isAsMade({
    value: table,
    copy
  }), false
  );
});

test("a value with an instance, a weak collection or a loop inside cannot be told from a registry", () => {
  const loop: { self?: object } = {};
  loop.self = loop;
  for (const value of [{ watchers: new WeakMap() }, new Map([["sheet", new Date()]]), [new Error("x")], loop, "text", null]) {
    const copy = tableCopyOf(value);
    assert.equal(copy, null);
    assert.equal(
      isAsMade({
      value,
      copy
    }), false
    );
  }
});

test("a container takes another's contents whole, and stays the same object", () => {
  const pairs = [
    [new Map([["a", 1], ["b", 2]]), new Map([["b", 3]])],
    [new Set([1, 2]), new Set([3])],
    [[1, 2, 3], [4]],
    [{
      first: 1,
      second: 2
    }, { second: 5 }]
  ] as const;
  for (const [old, fresh] of pairs) {
    replaceContents({
      old,
      fresh
    });
    assert.deepEqual(old, fresh);
  }
});
