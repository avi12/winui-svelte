import { type Edges, intoViewGroups } from "./into-view-properties.ts";
import type { PropertyGroup, WriteSeam } from "#src/css/translate/engine/property-kit.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import { resolveRelationalSelectors } from "#src/css/relational/relational.js";
import { validateComponent } from "#src/css/validate/validate.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const SCROLL_VIEWER = "scroll-viewer";
const resources = loadWinuiCatalogue();

function onScroller(declarations: string) {
  return lower({
    elementType: SCROLL_VIEWER,
    declarations
  });
}

function component({ markup, css }: {
  markup: string;
  css: string;
}) {
  const source = `${markup}\n<style>\n${css}\n</style>\n`;
  return {
    messages: validateComponent({
      source,
      filename: "Gallery.svelte",
      resources
    }).map(({ message }) => message),
    resolved: resolveRelationalSelectors({
      source,
      file: "Gallery.svelte"
    }).source
  };
}

test("overscroll-behavior turns scroll chaining off by axis, inline first", () => {
  assert.deepEqual(onScroller("overscroll-behavior: contain auto").setters, [
    ["IsHorizontalScrollChainingEnabled", "False"],
    ["IsVerticalScrollChainingEnabled", "True"]
  ]);
  assert.deepEqual(onScroller("overscroll-behavior-block: none").setters, [["IsVerticalScrollChainingEnabled", "False"]]);
});

test("a list reads the attached property, a scroll view its own, and a border has none", () => {
  assert.deepEqual(
    lower({
    elementType: "list-view",
    declarations: "overscroll-behavior-y: contain"
  }).setters, [["ScrollViewer.IsVerticalScrollChainingEnabled", "False"]]
  );
  assert.deepEqual(
    lower({
    elementType: "scroll-view",
    declarations: "overscroll-behavior-y: contain; scroll-axis-lock: none"
  }).setters, [
    ["VerticalScrollChainMode", "Never"],
    ["HorizontalScrollRailMode", "Disabled"],
    ["VerticalScrollRailMode", "Disabled"]
  ]
  );
  assert.match(
    lower({
    elementType: "border",
    declarations: "overscroll-behavior-y: contain"
  }).errors.join(), /has no WinUI meaning on <border> \(scrolling belongs to a <scroll-viewer>\)/u
  );
});

test("scrollbar-width: none hides the bars of the directions that scroll, and no others", () => {
  assert.deepEqual(onScroller("scrollbar-width: none").setters, [["VerticalScrollBarVisibility", "Hidden"]]);
  assert.deepEqual(onScroller("overflow: auto hidden; scrollbar-width: none").setters.at(-1), ["HorizontalScrollBarVisibility", "Hidden"]);
  assert.deepEqual(onScroller("scrollbar-width: auto").setters, []);
});

test("overflow-anchor is a ratio on a scroll viewer and a candidate anywhere else", () => {
  assert.deepEqual(onScroller("overflow-anchor: auto").setters, [["HorizontalAnchorRatio", "0"], ["VerticalAnchorRatio", "0"]]);
  assert.deepEqual(
    lower({
    elementType: "border",
    declarations: "overflow-anchor: none"
  }).setters, [["CanBeScrollAnchor", "False"]]
  );
});

test("a snap type is a kind of snap point on each axis, and strict at every one with scroll-snap-stop", () => {
  assert.deepEqual(onScroller("scroll-snap-type: y mandatory; scroll-snap-align: start; scroll-snap-stop: always").setters, [
    ["HorizontalSnapPointsType", "None"],
    ["HorizontalSnapPointsAlignment", "Near"],
    ["VerticalSnapPointsType", "MandatorySingle"],
    ["VerticalSnapPointsAlignment", "Near"]
  ]);
  assert.deepEqual(onScroller("scroll-snap-type: both").setters, [["HorizontalSnapPointsType", "Optional"], ["VerticalSnapPointsType", "Optional"]]);
  assert.match(onScroller("scroll-snap-type: sideways").errors.join(), /scroll-snap-type: expected none, or x, y, block, inline or both/u);
});

test("what the children say of snapping goes up to the scroll viewer", () => {
  const { messages, resolved } = component({
    markup: "<scroll-viewer class=\"gallery\"><stack-panel>{#each [1, 2] as photo (photo)}<border class=\"photo\"></border>{/each}</stack-panel></scroll-viewer>",
    css: ".gallery { scroll-snap-type: x mandatory; }\n.photo { scroll-snap-align: center; scroll-snap-stop: always; width: 10px; }"
  });
  assert.deepEqual(messages, []);
  assert.match(resolved, /:where\(\.wsc-1\) \{ scroll-snap-align: center; scroll-snap-stop: always; \}/u);
  assert.match(resolved, /class="gallery wsc-1"/u);
  assert.match(resolved, /\.photo \{\s+width: 10px; \}/u);
});

test("a scroll viewer written as a component of the package, under any name, is one too", () => {
  const { messages, resolved } = component({
    markup: "<script>\n  import { Border, ScrollViewer as Scroller, StackPanel } from \"winui-svelte/components\";\n</script>\n<Scroller class=\"gallery\"><StackPanel><Border class=\"photo\" /></StackPanel></Scroller>",
    css: ".gallery { scroll-snap-type: x mandatory; }\n.photo { scroll-snap-align: start; }"
  });
  assert.deepEqual(messages, []);
  assert.match(resolved, /<Scroller class="gallery wsc-1">/u);
});

test("children that differ, or say nothing, cannot be snapped to", () => {
  const markup = "<scroll-viewer class=\"gallery\"><stack-panel><border class=\"photo\"></border><border></border></stack-panel></scroll-viewer>";
  assert.match(
    component({
    markup,
    css: ".gallery { scroll-snap-type: x; }\n.photo { scroll-snap-align: start; }"
  }).messages.join(), /the children differ in scroll-snap-align/u
  );
  assert.match(
    component({
    markup,
    css: ".gallery { scroll-snap-type: x; }"
  }).messages.join(), /scroll-snap-type has nothing to snap to/u
  );
  assert.match(
    component({
    markup: "<stack-panel><border class=\"photo\"></border></stack-panel>",
    css: ".photo { scroll-snap-align: start; }"
  }).messages.join(), /scroll-snap-align belongs to a child of the <stack-panel> in a <scroll-viewer>/u
  );
});

test("overflow-anchor: auto goes down to the children, where one may stay out", () => {
  const { resolved, messages } = component({
    markup: "<scroll-viewer class=\"feed\"><stack-panel><border></border><border class=\"ad\"></border></stack-panel></scroll-viewer>",
    css: ".feed { overflow-anchor: auto; }\n.ad { overflow-anchor: none; }"
  });
  assert.deepEqual(messages, []);
  assert.match(resolved, /<border class="wsc-1"><\/border><border class="ad wsc-1">/u);
});

test("scroll-margin and scroll-padding are the room a window's host leaves", () => {
  const rooms: [string, Edges][] = [];
  const groups: PropertyGroup[] = intoViewGroups({
    leaveRoom({ edges }) {
      rooms.push(["margin", edges]);
      return () => undefined;
    },
    keepRoom({ edges }) {
      rooms.push(["padding", edges]);
      return () => undefined;
    },
    glide: () => () => undefined,
    showFirst: () => () => undefined
  });
  const native: WriteSeam = Object.create(null);
  for (const declarations of ["scroll-margin: 1px 2px 3px 4px", "scroll-padding-block: 5px auto"]) {
    const result = onScroller(declarations);
    assert.deepEqual(result.errors, []);
    for (const [target, value] of result.writes) {
      const handler = groups.flatMap(({ writes }) => Object.entries(writes ?? {})).find(([name]) => name === target)?.[1];
      handler?.({
        control: {},
        value,
        native,
        refreshText: () => undefined
      });
    }
  }

  assert.deepEqual(rooms, [
    ["margin", {
      top: 1,
      right: 2,
      bottom: 3,
      left: 4
    }],
    ["padding", {
      top: 5,
      right: 0,
      bottom: 0,
      left: 0
    }]
  ]);
});

test("what belongs to the scroll viewer is an error on another element", () => {
  for (const declarations of ["scroll-padding: 4px", "scroll-behavior: smooth"]) {
    assert.match(
      lower({
      elementType: "border",
      declarations
    }).errors.join(), /it belongs to the <scroll-viewer> around the content/u, declarations
    );
  }

  assert.match(onScroller("scroll-margin-top: 5%").errors.join(), /scroll-margin-top: expected a length in px, found "5%"/u);
});

test("scrollbar-color is the brushes of the thumb and the track in both themes, high contrast left alone", () => {
  const [[target, xaml] = ["", ""]] = onScroller("scrollbar-color: red #00f").writes;
  assert.equal(target, "scrollbar-color");
  assert.match(xaml, /x:Key="Light".*x:Key="ScrollBarPanningThumbBackground" Color="#FF0000".*x:Key="ScrollBarTrackFill" Color="#0000FF".*x:Key="Dark"/u);
  assert.doesNotMatch(xaml, /HighContrast|x:Key="Default"/u);
  assert.deepEqual(onScroller("scrollbar-color: auto").writes, []);
  assert.match(onScroller("scrollbar-color: red").errors.join(), /scrollbar-color: expected auto, or the colors of the thumb and of the track/u);
});
