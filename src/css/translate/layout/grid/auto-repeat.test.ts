import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { acrossTracks, trackPixels } from "./auto-repeat.ts";
import type { FlowingGrid } from "./grid-flow-properties.ts";

const GRID: FlowingGrid = {
  isColumn: false,
  isDense: false,
  listed: [],
  added: ["Auto"],
  across: [],
  repeat: {
    isFit: false,
    pattern: ["*:100:"],
    after: []
  }
};
const ROOM = {
  available: 350,
  gap: 10
};
const MANY = 9;

function flowOf(columns: string) {
  const { writes, errors } = lower({
    elementType: "grid",
    declarations: `grid-template-columns: ${columns}`
  });
  return {
    flow: Object.fromEntries(writes)["grid-flow"],
    message: errors.join()
  };
}

test("a track is counted by its size, its maximum or its minimum", () => {
  assert.equal(trackPixels("120"), 120);
  assert.equal(trackPixels("*:100:"), 100);
  assert.equal(trackPixels("Auto:50:300"), 300);
  assert.equal(trackPixels("Auto"), null);
  assert.equal(trackPixels("2*"), null);
});

test("auto-fill repeats as often as the tracks and their gaps fit, once at least", () => {
  assert.equal(
    acrossTracks({
    grid: GRID,
    room: ROOM,
    used: MANY
  }).length, 3
  );
  assert.equal(
    acrossTracks({
    grid: GRID,
    room: {
      ...ROOM,
      available: 320
    },
    used: MANY
  }).length, 3, "three of 100 and two gaps of 10"
  );
  assert.equal(
    acrossTracks({
    grid: GRID,
    room: {
      ...ROOM,
      available: 0
    },
    used: MANY
  }).length, 1
  );
  assert.deepEqual(
    acrossTracks({
    grid: {
      ...GRID,
      across: ["50"]
    },
    room: ROOM,
    used: 1
  }), ["50", "*:100:", "*:100:"]
  );
});

test("auto-fit keeps no track past the last child", () => {
  const grid = {
    ...GRID,
    repeat: {
      isFit: true,
      pattern: ["*:100:"],
      after: []
    }
  };
  assert.equal(
    acrossTracks({
    grid,
    room: ROOM,
    used: 2
  }).length, 2
  );
  assert.equal(
    acrossTracks({
    grid,
    room: ROOM,
    used: MANY
  }).length, 3
  );
});

test("a repeat(auto-fill) makes the grid flow, and needs sizes it can count", () => {
  assert.equal(flowOf("repeat(auto-fill, minmax(120px, 1fr))").flow, "||||Auto||*:120:|");
  assert.equal(flowOf("40px repeat(auto-fit, 100px) 20px").flow, "||1||Auto|40|100|20");
  assert.match(flowOf("repeat(auto-fill, 1fr)").message, /repeat\(auto-fill\) counts the tracks that fit, so each track needs a size in px/u);
});
