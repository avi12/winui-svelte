import { SwapResultKind } from "./swap-result.ts";
import type { SwapEvent, SwapState } from "./swap-state.ts";
import { INITIAL_SWAP_STATE, nextSwapState, SwapEventKind, SwapPhase } from "./swap-state.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const applied: SwapEvent = {
  kind: SwapEventKind.FINISHED,
  result: {
     kind: SwapResultKind.APPLIED 
  }
};
const failed: SwapEvent = {
  kind: SwapEventKind.FINISHED,
  result: {
    kind: SwapResultKind.FAILED,
    reason: "no"
  }
};
const changed: SwapEvent = { kind: SwapEventKind.CHANGED };
const settled: SwapEvent = { kind: SwapEventKind.SETTLED };
const started: SwapEvent = { kind: SwapEventKind.STARTED };
const applying: SwapState = {
  phase: SwapPhase.APPLYING,
  isDirty: false
};

const table: readonly (readonly [string, SwapState, SwapEvent, SwapState])[] = [
  ["idle, changed", INITIAL_SWAP_STATE, changed, {
     phase: SwapPhase.SETTLING,
     isDirty: false 
  }],
  ["settling, changed", {
     phase: SwapPhase.SETTLING,
     isDirty: false 
  }, changed, {
     phase: SwapPhase.SETTLING,
     isDirty: false 
  }],
  ["settling, settled", {
     phase: SwapPhase.SETTLING,
     isDirty: false 
  }, settled, INITIAL_SWAP_STATE],
  ["applying, settled stays", applying, settled, applying],
  ["idle, started", INITIAL_SWAP_STATE, started, applying],
  ["settling, started", {
     phase: SwapPhase.SETTLING,
     isDirty: false 
  }, started, applying],
  ["applying, started stays", applying, started, applying],
  ["applying, applied", applying, applied, {
     phase: SwapPhase.APPLIED,
     isDirty: false 
  }],
  ["applying, failed", applying, failed, {
     phase: SwapPhase.FAILED,
     isDirty: false 
  }],
  ["applying, changed is remembered", applying, changed, {
     phase: SwapPhase.APPLYING,
     isDirty: true 
  }],
  ["dirty applying, applied settles again", {
     phase: SwapPhase.APPLYING,
     isDirty: true 
  }, applied, {
     phase: SwapPhase.SETTLING,
     isDirty: false 
  }],
  ["dirty applying, failed settles again", {
     phase: SwapPhase.APPLYING,
     isDirty: true 
  }, failed, {
     phase: SwapPhase.SETTLING,
     isDirty: false 
  }],
  ["idle, stray result ignored", INITIAL_SWAP_STATE, applied, INITIAL_SWAP_STATE],
  ["applied, changed", {
     phase: SwapPhase.APPLIED,
     isDirty: false 
  }, changed, {
     phase: SwapPhase.SETTLING,
     isDirty: false 
  }],
  ["failed, started", {
     phase: SwapPhase.FAILED,
     isDirty: false 
  }, started, applying]
];

for (const [name, from, event, to] of table) {
  test(`swap state: ${name}`, () => {
    assert.deepEqual(
      nextSwapState({
      state: from,
      event
    }), to
    );
  });
}
