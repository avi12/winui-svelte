import { offsetGroups } from "./offset-properties.ts";
import { placeAlong, type RouteBox } from "./route.ts";
import { routeText } from "./route-text.ts";
import { tracksAlong } from "./motion-tracks.ts";
import type { OffsetGeometry, OffsetStyle } from "./offset-placement.ts";
import { OFFSET_DISTANCE } from "#src/css/translate/animation/tracks/track-values.js";
import { TrackKind } from "#src/css/translate/animation/tracks/track-kind.js";
import type { WriteSeam } from "#src/css/translate/engine/property-kit.js";
import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import { test } from "node:test";

const BOX: RouteBox = {
  width: 200,
  height: 100,
  start: {
    x: 100,
    y: 50
  },
  halfElement: 10
};
// A change of the layout is placed by a timer that follows it
const PLACED_MILLISECONDS = 20;
const NEAR = 0.6;
const HALF_TURN = 180;

function routeOf(value: string) {
  const route = routeText(value);
  assert.ok(route.isValid, `${value}: ${route.isValid ? "" : route.reason}`);
  return route.text;
}

function placeOf({ path, pixels = 0, fraction = 0, box = BOX }: {
  path: string;
  pixels?: number;
  fraction?: number;
  box?: RouteBox;
}) {
  const place = placeAlong({
    route: routeOf(path),
    distance: {
      pixels,
      fraction
    },
    box
  });
  assert.ok(place !== null, path);
  return place;
}

function assertNear({ place, expected }: {
  place: ReturnType<typeof placeOf>;
  expected: readonly [number, number, number];
}) {
  // Half a turn either way is one direction
  const actual = [place.x, place.y, place.degrees === -HALF_TURN ? HALF_TURN : place.degrees];
  for (const [i, value] of expected.entries()) {
    assert.ok(Math.abs((actual[i] ?? Number.NaN) - value) < NEAR, `${JSON.stringify(place)} is not near ${JSON.stringify(expected)}`);
  }
}

function lowered(declarations: string) {
  return lower({
    elementType: null,
    declarations
  });
}

test("a path() is walked by its length, with the direction it runs in", () => {
  assertNear({
    place: placeOf({
      path: "path(\"M 10 20 H 110 V 120\")",
      fraction: 0.25
    }),
    expected: [60, 20, 0]
  });
  assertNear({
    place: placeOf({
      path: "path(\"M 10 20 H 110 V 120\")",
      pixels: 150
    }),
    expected: [110, 70, 90]
  });
  assertNear({
    place: placeOf({
      path: "path(\"M 10 20 H 110\")",
      pixels: 500
    }),
    expected: [110, 20, 0]
  });
});

test("a curve turns smoothly along it, and an arc keeps its radius", () => {
  assertNear({
    place: placeOf({
      path: "path(\"M 0 50 A 50 50 0 0 1 100 50\")",
      fraction: 0.5
    }),
    expected: [50, 0, 0]
  });
  assertNear({
    place: placeOf({
      path: "path(\"M 0 50 A 50 50 0 0 1 100 50\")",
      fraction: 0.25
    }),
    expected: [50 - Math.SQRT1_2 * 50, 50 - Math.SQRT1_2 * 50, -45]
  });
});

test("a circle goes clockwise from its right, about offset-position or the place it names, and past its end starts anew", () => {
  assertNear({
    place: placeOf({
      path: "circle(40px)",
      fraction: 0.25
    }),
    expected: [100, 90, 180]
  });
  assertNear({
    place: placeOf({
      path: "circle(40px)",
      fraction: 1.25
    }),
    expected: [100, 90, 180]
  });
  assertNear({
    place: placeOf({
      path: "circle(20px at 25% 100%)"
    }),
    expected: [70, 100, 90]
  });
});

test("a circle in the middle reaches the closest side, whichever that is", () => {
  assertNear({
    place: placeOf({
      path: "circle()"
    }),
    expected: [150, 50, 90]
  });
});

test("percentages of a shape are of the box around, and its corners are walked clockwise", () => {
  assertNear({
    place: placeOf({
      path: "polygon(0 0, 100% 0, 100% 100%)",
      pixels: 250
    }),
    expected: [200, 50, 90]
  });
  assertNear({
    place: placeOf({
      path: "inset(10% 20px)",
      pixels: 170
    }),
    expected: [180, 20, 90]
  });
});

test("a ray runs from its start at its angle, a percentage being of the way to its size", () => {
  assertNear({
    place: placeOf({
      path: "ray(90deg)",
      pixels: 30
    }),
    expected: [130, 50, 0]
  });
  assertNear({
    place: placeOf({
      path: "ray(0deg farthest-side)",
      fraction: 0.5
    }),
    expected: [100, 0, -90]
  });
  assertNear({
    place: placeOf({
      path: "ray(180deg closest-side contain)",
      fraction: 1
    }),
    expected: [100, 90, 90]
  });
  assertNear({
    place: placeOf({
      path: "ray(90deg sides at 25% 50%)",
      fraction: 1
    }),
    expected: [200, 50, 0]
  });
});

test("what is no path says what one is", () => {
  assert.match(lowered("offset-path: circle(closest-side at 10px 10px)").errors.join(), /circle\(\) around a point off the middle needs its radius in px or a percentage/u);
  assert.match(lowered("offset-path: spiral(3)").errors.join(), /offset-path: expected none, ray\(\), path\(\)/u);
  assert.match(lowered("offset-path: path(\"M0 0H9\"); offset-rotate: sideways").errors.join(), /offset-rotate: expected auto, reverse, an angle in deg/u);
  assert.match(lowered("offset-path: path(\"M0 0H9\"); transform: rotate(3deg)").errors.join(), /write the transform on an element inside this one/u);
});

test("offset sets the five of them", () => {
  const { writes, errors } = lowered("offset: 10px 20px path(\"M 0 0 H 100\") 25% reverse 10deg / left top");
  assert.deepEqual(errors, []);
  const style: unknown = JSON.parse(writes[0]?.[1] ?? "null");
  assert.deepEqual(style, {
    route: "open 0 0 100 0",
    distance: {
      pixels: 0,
      fraction: 0.25
    },
    rotate: {
      isAuto: true,
      degrees: 190
    },
    anchor: "0%,0%",
    position: "10 20"
  });
});

const STYLE: OffsetStyle = {
  route: "open 0 0 100 0",
  distance: {
    pixels: 0,
    fraction: 0
  },
  rotate: {
    isAuto: true,
    degrees: 0
  },
  anchor: "50%,50%",
  position: "normal"
};
const GEOMETRY: OffsetGeometry = {
  width: 20,
  height: 10,
  left: 5,
  top: 7,
  boxWidth: 200,
  boxHeight: 100
};

test("an animated distance is moves and turns along the path, eased as a whole", () => {
  const tracks = tracksAlong({
    style: STYLE,
    geometry: GEOMETRY,
    easing: "steps(2, end)",
    durationMs: 100,
    tracks: [{
      target: OFFSET_DISTANCE,
      kind: TrackKind.DOUBLE,
      brush: null,
      isTransform: false,
      frames: [{
        offset: 1,
        value: 0,
        share: 1,
        easing: null
      }]
    }]
  });
  const [moveX, moveY, turn] = tracks;
  assert.match(moveX?.target ?? "", /CompositeTransform\.TranslateX/u);
  assert.match(turn?.target ?? "", /CompositeTransform\.Rotation/u);
  assert.equal(moveX?.frames[0]?.value, -15, "the anchor starts at the path's first point");
  assert.equal(moveX?.frames.at(-1)?.value, 85);
  assert.equal(moveY?.frames[0]?.value, -12);
  assert.ok(moveX?.frames.some(({ value }) => value === 35), "the first step of two holds halfway");
  assert.ok(moveX?.frames.every(({ easing }) => easing === "linear"));
});

test("an element is put on its path again when the layout moves it", async () => {
  const [group] = offsetGroups();
  const handlers = new Map<string, () => void>();
  const assigned: unknown[] = [];
  const offset = {
    x: 5,
    y: 7
  };
  const parent = {
    actualWidth: 200,
    actualHeight: 100
  };
  const native: Pick<WriteSeam, "assign" | "read" | "subscribe"> = {
    assign(_control, values) {
      assigned.push(values["transformMatrix"]);
    },
    read({ control, property }) {
      const values: Record<string, number | object> = control === parent ? parent : {
        actualWidth: 20,
        actualHeight: 10,
        actualOffset: {
           ...offset 
        },
        parent
      };
      return Object.assign({}, { value: values[property] }).value;
    },
    subscribe(_control, event, handler) {
      handlers.set(event, handler);
      return () => handlers.delete(event);
    }
  };
  const [, value = ""] = lowered("offset-path: path(\"M 0 0 H 100\"); offset-distance: 50%").writes[0] ?? [];
  const undo = group?.writes["motion-path"]?.({
    control: {},
    value,
    native: Object.assign(Object.create(null), native),
    refreshText: () => undefined
  });
  assert.partialDeepStrictEqual(assigned, [{
    m11: 1,
    m41: 35,
    m42: -12
  }]);
  offset.x = 15;
  handlers.get("LayoutUpdated")?.();
  await setTimeout(PLACED_MILLISECONDS);
  assert.partialDeepStrictEqual(assigned.at(-1), { m41: 25 });
  undo?.();
  assert.equal(handlers.size, 0);
  assert.partialDeepStrictEqual(assigned.at(-1), { m41: 0 });
});
