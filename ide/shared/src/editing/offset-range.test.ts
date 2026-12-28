import assert from "node:assert/strict";
import { test } from "node:test";
import { isOffsetIn } from "./offset-range.ts";

test("both edges count as inside", () => {
  const range = {
     start: 2,
     end: 5 
  };
  assert.equal(
    isOffsetIn({
     ...range,
     offset: 2 
  }), true
  );
  assert.equal(
    isOffsetIn({
     ...range,
     offset: 5 
  }), true
  );
  assert.equal(
    isOffsetIn({
     ...range,
     offset: 1 
  }), false
  );
  assert.equal(
    isOffsetIn({
     ...range,
     offset: 6 
  }), false
  );
});
