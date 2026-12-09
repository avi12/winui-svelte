import { boundsOf, dragRegion, gripCorner, isFallingCorner, lassoRegion, moveRegion, nearestCorner, pixelRegion, resizeRegion } from "#src/selection/geometry/geometry.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BOUNDS } from "#src/selection/state/test-support/fixtures.js";

test("boundsOf is the box of the points, and nothing for none", () => {
  assert.equal(boundsOf([]), undefined);
  assert.deepEqual(
    boundsOf([{
      x: 5,
      y: 9
    }, {
      x: 1,
      y: 20
    }]),
    {
      x: 1,
      y: 9,
      width: 4,
      height: 11
    }
  );
});

test("a lasso loop selects its padded box, kept on screen, and a slip selects nothing", () => {
  const region = lassoRegion({
    loop: [{
      x: 2,
      y: 2
    }, {
      x: 100,
      y: 80
    }],
    bounds: BOUNDS
  });
  assert.deepEqual(region, {
    x: 0,
    y: 0,
    width: 116,
    height: 96
  });
  assert.equal(
    lassoRegion({
      loop: [{
        x: 2,
        y: 2
      }, {
        x: 5,
        y: 80
      }],
      bounds: BOUNDS
    }),
    undefined
  );
});

test("dragRegion orders the corners, clips to the area and refuses a sliver", () => {
  assert.deepEqual(
    dragRegion({
      first: {
        x: 300,
        y: 300
      },
      second: {
        x: 100,
        y: 50
      },
      bounds: BOUNDS
    }),
    {
      x: 100,
      y: 50,
      width: 200,
      height: 250
    }
  );
  assert.equal(
    dragRegion({
      first: {
        x: 10,
        y: 10
      },
      second: {
        x: 15,
        y: 200
      },
      bounds: BOUNDS
    }),
    undefined
  );
});

test("moveRegion keeps the size and stays on screen", () => {
  const moved = moveRegion({
    selection: {
      x: 100,
      y: 100,
      width: 200,
      height: 100
    },
    grip: {
      x: 10,
      y: 10
    },
    pointer: {
      x: 2000,
      y: -50
    },
    bounds: BOUNDS
  });
  assert.deepEqual(moved, {
    x: 800,
    y: 0,
    width: 200,
    height: 100
  });
});

test("a corner is grabbed from within reach, and resizing keeps the opposite corner still", () => {
  const selection = {
    x: 100,
    y: 100,
    width: 200,
    height: 100
  };
  assert.equal(
    nearestCorner({
      selection,
      point: {
        x: 150,
        y: 150
      }
    }),
    undefined
  );
  const corner = nearestCorner({
    selection,
    point: {
      x: 310,
      y: 205
    }
  });
  assert.deepEqual(corner, {
    x: 300,
    y: 200
  });
  assert.ok(corner !== undefined);
  assert.equal(
    isFallingCorner({
      selection,
      corner
    }),
    true
  );
  const grip = gripCorner({
    selection,
    corner
  });
  assert.deepEqual(grip.anchor, {
    x: 100,
    y: 100
  });
  assert.deepEqual(
    resizeRegion({
      grip,
      pointer: {
        x: 400,
        y: 110
      },
      bounds: BOUNDS
    }),
    {
      x: 100,
      y: 100,
      width: 300,
      height: 20
    }
  );
});

test("pixelRegion scales a selection to the picture and rounds outward", () => {
  assert.deepEqual(
    pixelRegion({
      selection: {
        x: 10.2,
        y: 10,
        width: 100.2,
        height: 50
      },
      drawnIn: {
        width: 1000,
        height: 600
      },
      picture: {
        width: 2000,
        height: 1200
      }
    }),
    {
      x: 20,
      y: 20,
      width: 201,
      height: 100
    }
  );
});
