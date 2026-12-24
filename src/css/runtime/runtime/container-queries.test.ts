import { ElementEnvironment, type PresentedWindow } from "#src/css/runtime/queries/environment.js";
import { containerStateGroups } from "#src/css/runtime/queries/container-state-group.js";
import {
  installCssRuntime,
  provideEnvironment,
  registerPropertyGroups,
  registerStyleSheet,
  unregisterStyleSheet
} from "#src/css/runtime/runtime.js";
import { control, fake, fakeNative, fakeStore, sheet, styledFakeElement } from "#src/css/runtime/runtime/test-support/fixtures.js";
import { WindowDisplayState } from "#src/css/media/features.js";
import { containerGroups } from "#src/css/translate/layout/container-properties.js";
import { queryGroups } from "#src/css/translate/state/query-properties.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import assert from "node:assert/strict";
import { mock, test } from "node:test";

// `@container` and `@media` against a fake WinUI: a control is a bag of
// properties, and an event is what a test calls.

function fakeViewer(item: object) {
  const viewer = fake(item).properties["viewer"];
  return typeof viewer === "object" ? viewer : null;
}

const DIM = /Opacity" Value="0.5"/u;
const SETTLE_MILLISECONDS = 100;

queryGroups();

// The item's place is written on it, and the viewer it is in too.
const released: object[] = [];

containerStateGroups({
  viewerAround: item => (fakeViewer(item) ?? null),
  placeOf: ({ item }) => ({
    x: 0,
    y: Number(fake(item).properties["place"])
  }),
  release: viewer => released.push(viewer)
});
registerPropertyGroups(containerGroups());

let presented: PresentedWindow | null = null;

provideEnvironment(input => new ElementEnvironment({
  ...input,
  store: fakeStore,
  windowOf: () => presented
}));
installCssRuntime(fakeNative);

// A class of its own on each control, so that a sheet of another test never styles it.
function styled({ classNames, elementType = "border", properties = {} }: {
  classNames: string;
  elementType?: string;
  properties?: Record<string, NativeValue>;
}) {
  const own = control(properties);
  const element = styledFakeElement({
    control: own,
    elementType
  });
  element.setClasses(classNames);
  return {
    control: own,
    element,
    isDim: () => DIM.test(fake(own).style ?? ""),
    raise: (event: string) => fake(own).handlers.get(event)?.()
  };
}

function withSheet({ css, body }: {
  css: string;
  body: () => void;
}) {
  registerStyleSheet(
    sheet({
      id: "conditions.svelte",
      css
    })
  );
  try {
    body();
  } finally {
    unregisterStyleSheet("conditions.svelte");
  }
}

test("or, not and strict bounds decide with the size of the nearest container", () => {
  const cases = [
    {
      size: [200, 500],
      isEither: false,
      isNegated: true
    },
    {
      size: [199.9, 500],
      isEither: true,
      isNegated: false
    },
    {
      size: [200, 500.1],
      isEither: true,
      isNegated: true
    }
  ];
  for (const { size: [actualWidth, actualHeight], isEither, isNegated } of cases) {
    withSheet({
      css: ".box { container-type: size }\n@container (width < 200px) or (height > 500px) { .k { opacity: 0.5 } }\n@container not (width < 200px) { .n { opacity: 0.5 } }",
      body() {
        const box = styled({
          classNames: "box",
          properties: {
            actualWidth,
            actualHeight
          }
        });
        const either = styled({
          classNames: "k",
          properties: {
             parent: box.control 
          }
        });
        const negated = styled({
          classNames: "n",
          properties: {
             parent: box.control 
          }
        });
        assert.deepEqual([either.isDim(), negated.isDim()], [isEither, isNegated], `${actualWidth} by ${actualHeight}`);
        for (const { element } of [either, negated, box]) {
          element.dispose();
        }
      }
    });
  }
});

test("a query about a container that is not there never holds, its opposite included", () => {
  withSheet({
    css: "@container card not (width > 1px) { .k { opacity: 0.5 } }",
    body() {
      const alone = styled({ classNames: "k" });
      assert.equal(alone.isDim(), false);
      alone.element.dispose();
    }
  });
});

test("a name alone asks only that such a container is around", () => {
  withSheet({
    css: ".side { container-name: side }\n@container side { .k { opacity: 0.5 } }",
    body() {
      const side = styled({ classNames: "side" });
      const inside = styled({
        classNames: "k",
        properties: {
           parent: side.control 
        }
      });
      const outside = styled({ classNames: "k" });
      assert.equal(inside.isDim(), true);
      assert.equal(outside.isDim(), false);
      inside.element.dispose();
      outside.element.dispose();
      side.element.dispose();
    }
  });
});

test("the shape of a container is asked of the media evaluator, about the container's size", () => {
  withSheet({
    css: ".box { container-type: size }\n@container (orientation: portrait) and (aspect-ratio < 1/2) { .k { opacity: 0.5 } }",
    body() {
      const box = styled({
        classNames: "box",
        properties: {
          actualWidth: 100,
          actualHeight: 150
        }
      });
      const inside = styled({
        classNames: "k",
        properties: {
           parent: box.control 
        }
      });
      assert.equal(inside.isDim(), false);
      box.control.properties["actualHeight"] = 300;
      box.raise("SizeChanged");
      assert.equal(inside.isDim(), true);
      inside.element.dispose();
      box.element.dispose();
    }
  });
});

test("an @container inside an @media holds while both do", () => {
  withSheet({
    css: ".box { container-type: inline-size }\n@media (width > 500px) { @container (width > 100px) { .k { opacity: 0.5 } } }",
    body() {
      const box = styled({
        classNames: "box",
        properties: {
          actualWidth: 200,
          actualHeight: 10
        }
      });
      const inside = styled({
        classNames: "k",
        properties: {
          parent: box.control,
          width: 400,
          height: 400
        }
      });
      assert.equal(inside.isDim(), false, "the window is too narrow");
      inside.control.properties["width"] = 600;
      inside.raise("viewport");
      assert.equal(inside.isDim(), true);
      box.control.properties["actualWidth"] = 50;
      box.raise("SizeChanged");
      assert.equal(inside.isDim(), false);
      inside.element.dispose();
      box.element.dispose();
    }
  });
});

test("a style query reads the nearest custom property around the element, and hears it change", () => {
  withSheet({
    css: ":root { --kind: plain }\n.card { --kind: card }\n.note { --kind: note }\n@container style(--kind: card) { .k { opacity: 0.5 } }\n@container style(--kind: plain) { .p { opacity: 0.5 } }",
    body() {
      const outer = styled({ classNames: "card" });
      const middle = styled({
        classNames: "",
        properties: {
           parent: outer.control 
        }
      });
      const inside = styled({
        classNames: "k p",
        properties: {
           parent: middle.control 
        }
      });
      const outside = styled({ classNames: "p" });
      assert.equal(inside.isDim(), true);
      assert.equal(outside.isDim(), true, ":root's own value where no element sets one");
      middle.element.setClasses("note");
      assert.equal(inside.isDim(), false, "the nearer element wins");
      middle.element.setClasses("");
      assert.equal(inside.isDim(), true);
      outer.element.dispose();
      assert.equal(inside.isDim(), true, "back to :root's value, which .p asks for");
      for (const { element } of [inside, outside, middle]) {
        element.dispose();
      }
    }
  });
});

test("a style directive gives a custom property over the element's rules", () => {
  withSheet({
    css: ".card { --kind: note }\n@container style(--kind: card) { .k { opacity: 0.5 } }",
    body() {
      const card = styled({ classNames: "card" });
      const inside = styled({
        classNames: "k",
        properties: {
           parent: card.control 
        }
      });
      assert.equal(inside.isDim(), false);
      card.element.setInlineStyle("opacity: 1; --kind: card;");
      assert.equal(inside.isDim(), true);
      card.element.setInlineStyle(null);
      assert.equal(inside.isDim(), false);
      inside.element.dispose();
      card.element.dispose();
    }
  });
});

test("a style query compares numbers of one unit, and an element never answers its own query", () => {
  withSheet({
    css: ".grid { --columns: 3; --gap: 8px }\n@container style(2 < --columns <= 3) and style(--gap > 4px) { .k { opacity: 0.5 } }\n@container style(--gap > 4) { .u { opacity: 0.5 } }\n@container style(--columns) { .grid { opacity: 0.5 } }",
    body() {
      const grid = styled({ classNames: "grid" });
      const inside = styled({
        classNames: "k",
        properties: {
           parent: grid.control 
        }
      });
      const unitless = styled({
        classNames: "u",
        properties: {
           parent: grid.control 
        }
      });
      assert.equal(inside.isDim(), true);
      assert.equal(unitless.isDim(), false, "8px is not compared with 4");
      assert.equal(grid.isDim(), false);
      for (const { element } of [inside, unitless, grid]) {
        element.dispose();
      }
    }
  });
});

test("scrollable and scrolled follow the scroll viewer's offset", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  withSheet({
    css: ".list { container-type: scroll-state }\n@container scroll-state(scrollable: bottom) { .more { opacity: 0.5 } }\n@container scroll-state(scrollable: top) { .back { opacity: 0.5 } }\n@container scroll-state(scrolled: bottom) { .down { opacity: 0.5 } }\n@container scroll-state(scrolled: none) { .still { opacity: 0.5 } }",
    body() {
      const list = styled({
        classNames: "list",
        elementType: "scroll-viewer",
        properties: {
          verticalOffset: 0,
          scrollableHeight: 100,
          viewportHeight: 50,
          horizontalOffset: 0,
          scrollableWidth: 0
        }
      });
      const inside = ["more", "back", "down", "still"].map(classNames => styled({
        classNames,
        properties: {
           parent: list.control 
        }
      }));
      const answers = () => inside.map(({ isDim }) => isDim());
      assert.deepEqual(answers(), [true, false, false, true]);
      list.control.properties["verticalOffset"] = 60;
      list.raise("ViewChanged");
      assert.deepEqual(answers(), [true, true, true, false]);
      list.control.properties["verticalOffset"] = 100;
      list.raise("ViewChanged");
      assert.deepEqual(answers(), [false, true, true, false]);
      list.control.properties["verticalOffset"] = 0;
      list.raise("ViewChanged");
      assert.deepEqual(answers(), [true, false, false, false]);
      for (const { element } of [...inside, list]) {
        element.dispose();
      }

      assert.equal(fake(list.control).handlers.has("ViewChanged"), false, "nobody asks, so nobody listens");
    }
  });
  mock.timers.reset();
});

test("an item is snapped once its scroll viewer rests at its snap point", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  withSheet({
    css: ".item { container-type: scroll-state }\n@container scroll-state(snapped: y) { .k { opacity: 0.5 } }",
    body() {
      const viewer = control({
        verticalOffset: 0,
        scrollableHeight: 500,
        viewportHeight: 100,
        verticalSnapPointsType: 2,
        verticalSnapPointsAlignment: 0,
        horizontalOffset: 0,
        scrollableWidth: 0
      });
      const item = styled({
        classNames: "item",
        properties: {
          place: 200,
          actualWidth: 100,
          actualHeight: 100
        }
      });
      const inside = styled({
        classNames: "k",
        properties: {
           parent: item.control 
        }
      });
      item.control.properties["viewer"] = viewer;
      item.raise("Loaded");
      assert.equal(inside.isDim(), false);
      viewer.properties["verticalOffset"] = 199.6;
      fake(viewer).handlers.get("ViewChanged")?.();
      mock.timers.tick(SETTLE_MILLISECONDS);
      assert.equal(inside.isDim(), true);
      viewer.properties["verticalOffset"] = 300;
      fake(viewer).handlers.get("ViewChanged")?.();
      mock.timers.tick(SETTLE_MILLISECONDS);
      assert.equal(inside.isDim(), false);
      inside.element.dispose();
      item.element.dispose();
      assert.deepEqual(released, [viewer]);
    }
  });
  mock.timers.reset();
});

test("display-state follows the presenter of the window the element is in", () => {
  let state: WindowDisplayState = WindowDisplayState.normal;
  const watchers = new Set<() => void>();
  presented = {
    presentation: () => "windowed",
    displayState: () => state,
    isResizable: () => false,
    watch(callback) {
      watchers.add(callback);
      return () => watchers.delete(callback);
    }
  };
  withSheet({
    css: "@media (display-state: maximized) { .k { opacity: 0.5 } }\n@media (resizable) { .r { opacity: 0.5 } }",
    body() {
      const inWindow = {
        width: 600,
        height: 400
      };
      const element = styled({
        classNames: "k",
        properties: inWindow
      });
      const resizable = styled({
        classNames: "r",
        properties: inWindow
      });
      assert.equal(element.isDim(), false);
      assert.equal(resizable.isDim(), false);
      state = WindowDisplayState.maximized;
      for (const watcher of watchers) {
        watcher();
      }

      assert.equal(element.isDim(), true);
      element.element.dispose();
      resizable.element.dispose();
      assert.equal(watchers.size, 0);
    }
  });
  presented = null;
});
