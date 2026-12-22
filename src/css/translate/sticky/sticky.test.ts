import { stickyExpression, stickyRange, stuckSides } from "./sticky-geometry.ts";
import { keepPinned } from "./sticky-lifecycle.ts";
import { ScrollAxis } from "#src/css/parse/conditions/scroll-timeline.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const HEADER = {
  start: 100,
  size: 20,
  containerStart: 100,
  containerSize: 300,
  viewport: 200,
  near: 0,
  far: null
};

test("a top inset holds from the element's place to the end of its containing block", () => {
  const range = stickyRange(HEADER);
  assert.deepEqual(range, {
    NearFrom: -100,
    NearMax: 280,
    FarFrom: 0,
    FarMax: 0
  });
});

test("a top-inset element is stuck from the moment it reaches the edge until its block carries it away", () => {
  const range = stickyRange(HEADER);
  const stuckAt = (offset: number) => stuckSides({
    range,
    offset
  }).isNear;
  assert.deepEqual([0, 100, 101, 250, 380, 381].map(stuckAt), [false, false, true, true, true, true]);
  const { isFar } = stuckSides({
    range,
    offset: 200
  });
  assert.equal(isFar, false);
});

test("a bottom-inset element below the viewport is stuck at the bottom until it scrolls into place", () => {
  const range = stickyRange({
    ...HEADER,
    start: 380,
    near: null,
    far: 10
  });
  const stuckAt = (offset: number) => stuckSides({
    range,
    offset
  }).isFar;
  assert.deepEqual([0, 209, 210, 300].map(stuckAt), [true, true, false, false]);
});

test("a bottom inset carries up no farther than the start of the containing block", () => {
  const range = stickyRange({
    ...HEADER,
    start: 380,
    near: null,
    far: 10
  });
  assert.deepEqual(range, {
    NearFrom: 0,
    NearMax: 0,
    FarFrom: 210,
    FarMax: 280
  });
});

test("an element too large for both insets keeps the near one", () => {
  const range = stickyRange({
    ...HEADER,
    size: 190,
    near: 20,
    far: 20
  });
  assert.equal(range.FarFrom, 100 + 190 - 10 - 200);
});

test("the expression reads the axis of the scroll viewer's translation", () => {
  assert.equal(
    stickyExpression(ScrollAxis.HORIZONTAL),
    "Clamp(pin.NearFrom - scroller.Translation.X, 0, pin.NearMax) - Clamp(scroller.Translation.X + pin.FarFrom, 0, pin.FarMax)"
  );
});

function fakeElement({ isScrolling }: {
  isScrolling: boolean;
}) {
  const handlers = new Map<string, Set<() => void>>();
  const log: string[] = [];
  const state = {
    isLoaded: false
  };
  function subscribe({ name, handler }: {
    name: string;
    handler: () => void;
  }) {
    const set = handlers.get(name) ?? new Set();
    handlers.set(name, set.add(handler));
    return () => {
      set.delete(handler);
    };
  }

  return {
    log,
    state,
    raise(name: string) {
      for (const handler of new Set(handlers.get(name))) {
        handler();
      }
    },
    subscriptions: () => [...handlers.values()].reduce((total, set) => total + set.size, 0),
    element: {
      isLoaded: () => state.isLoaded,
      onLoaded: (handler: () => void) => subscribe({
        name: "loaded",
        handler
      }),
      onUnloaded: (handler: () => void) => subscribe({
        name: "unloaded",
        handler
      }),
      onLayoutUpdated: (handler: () => void) => subscribe({
        name: "layout",
        handler
      }),
      attach() {
        log.push("attach");
        return isScrolling ? {
          refresh: () => log.push("refresh"),
          release: () => log.push("release")
        } : null;
      }
    }
  };
}

test("an element is pinned once loaded, measured after a layout, and leaks nothing", () => {
  const fake = fakeElement({
    isScrolling: true
  });
  const stop = keepPinned(fake.element);
  assert.deepEqual(fake.log, []);
  fake.state.isLoaded = true;
  fake.raise("loaded");
  fake.raise("loaded");
  fake.raise("layout");
  assert.deepEqual(fake.log, ["attach", "refresh"]);
  fake.state.isLoaded = false;
  fake.raise("unloaded");
  assert.deepEqual(fake.log.slice(2), ["release"]);
  assert.equal(fake.subscriptions(), 2);
  fake.state.isLoaded = true;
  fake.raise("loaded");
  stop();
  assert.deepEqual(fake.log.slice(3), ["attach", "release"]);
  assert.equal(fake.subscriptions(), 0);
});

test("an element nothing scrolls subscribes to no layout", () => {
  const fake = fakeElement({
    isScrolling: false
  });
  fake.state.isLoaded = true;
  const stop = keepPinned(fake.element);
  assert.equal(fake.subscriptions(), 2);
  stop();
  assert.equal(fake.subscriptions(), 0);
});
