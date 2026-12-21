import { boundsUnion, heldFrame, shownPart } from "#src/window/placement/held-frame.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// A held frame keeps a window anchored at its bottom right where it is while
// its content fits, clipping it to the content at that corner, and grows it
// with room to spare, still anchored, once the content outgrows it.

const LIMITS = {
  minWidth: 0,
  minHeight: 0,
  maxWidth: Infinity,
  maxHeight: Infinity
};
const BOUNDS = {
  x: 1000,
  y: 800,
  width: 300,
  height: 200
};

test("content that fits keeps the window and is clipped at the anchor corner", () => {
  const held = heldFrame({
    bounds: BOUNDS,
    desired: {
      width: 300,
      height: 80
    },
    mode: "both",
    anchor: "bottomRight",
    limits: LIMITS
  });
  assert.equal(held.bounds, null);
  assert.deepEqual(held.clip, {
    x: 0,
    y: 120,
    width: 300,
    height: 80
  });
});

test("content that outgrows the window grows it with headroom, its anchor corner kept", () => {
  const held = heldFrame({
    bounds: BOUNDS,
    desired: {
      width: 300,
      height: 240
    },
    mode: "both",
    anchor: "bottomRight",
    limits: LIMITS
  });
  assert.deepEqual(held.bounds, {
    x: 1000,
    y: 640,
    width: 300,
    height: 360
  });
  assert.deepEqual(held.clip, {
    x: 0,
    y: 120,
    width: 300,
    height: 240
  });
});

test("growth stops at the limit, and never short of the content (the limit itself when set)", () => {
  const held = heldFrame({
    bounds: BOUNDS,
    desired: {
      width: 300,
      height: 240
    },
    mode: "both",
    anchor: "topLeft",
    limits: {
      ...LIMITS,
      maxHeight: 250
    }
  });
  assert.deepEqual(held.bounds, {
    x: 1000,
    y: 800,
    width: 300,
    height: 250
  });
  assert.deepEqual(held.clip, {
    x: 0,
    y: 0,
    width: 300,
    height: 240
  });
});

test("the first fit takes the content's size where the window opened", () => {
  const held = heldFrame({
    bounds: BOUNDS,
    desired: {
      width: 300,
      height: 80
    },
    mode: "both",
    anchor: "bottomRight",
    limits: LIMITS,
    isFirst: true
  });
  assert.deepEqual(held.bounds, {
    x: 1000,
    y: 920,
    width: 300,
    height: 80
  });
  assert.deepEqual(held.clip, {
    x: 0,
    y: 0,
    width: 300,
    height: 80
  });
});

test("a shown part is placed in the content and cut to it", () => {
  const content = {
    x: 0,
    y: 120,
    width: 300,
    height: 80
  };
  const wide = shownPart({
    content,
    shown: {
      x: 10,
      y: 0,
      width: 400,
      height: 60
    }
  });
  assert.deepEqual(wide, {
    x: 10,
    y: 120,
    width: 290,
    height: 60
  });
  const outside = shownPart({
    content,
    shown: {
      x: 0,
      y: 90,
      width: 10,
      height: 10
    }
  });
  assert.equal(outside.height, 0);
});

test("a union holds both rectangles", () => {
  const union = boundsUnion({
    first: {
      x: 0,
      y: 120,
      width: 300,
      height: 80
    },
    second: {
      x: 20,
      y: 40,
      width: 280,
      height: 160
    }
  });
  assert.deepEqual(union, {
    x: 0,
    y: 40,
    width: 300,
    height: 160
  });
});

test("a finite limit is grown to at once, so the window grows no more", () => {
  const held = heldFrame({
    bounds: BOUNDS,
    desired: {
      width: 300,
      height: 240
    },
    mode: "both",
    anchor: "bottomRight",
    limits: {
      ...LIMITS,
      maxHeight: 600
    }
  });
  assert.equal(held.bounds?.height, 600);
});

test("the first fit takes a finite limit, so the window never grows", () => {
  const held = heldFrame({
    bounds: BOUNDS,
    desired: {
      width: 300,
      height: 80
    },
    mode: "both",
    anchor: "bottomRight",
    limits: {
      ...LIMITS,
      maxHeight: 400
    },
    isFirst: true
  });
  assert.deepEqual(held.bounds, {
    x: 1000,
    y: 600,
    width: 300,
    height: 400
  });
  assert.deepEqual(held.clip, {
    x: 0,
    y: 320,
    width: 300,
    height: 80
  });
});
