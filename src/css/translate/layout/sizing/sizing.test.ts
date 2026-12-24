import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { overflowClipGroups } from "./overflow-clip-properties.ts";

// What a rule sets once every group has read it, without the setters in `ignored`.
function setters(declarations: string) {
  const { setters: found, errors } = lower({
    elementType: null,
    declarations
  });
  assert.deepEqual(errors, [], declarations);
  return Object.fromEntries(found);
}

function errorOf(declarations: string) {
  return lower({
    elementType: null,
    declarations
  }).errors.join();
}

test("auto margins are the alignment they push to, and the other sides keep their lengths", () => {
  assert.deepEqual(setters("margin: 0 auto"), {
    Margin: "0,0,0,0",
    HorizontalAlignment: "Center"
  });
  assert.deepEqual(setters("margin: 8px 4px 2px auto"), {
    Margin: "0,8,4,2",
    HorizontalAlignment: "Right"
  });
  assert.deepEqual(setters("margin-block-end: auto; margin-top: 6px"), {
    Margin: "0,6,0,0",
    VerticalAlignment: "Top"
  });
  assert.deepEqual(setters("margin: auto; justify-self: start"), {
    Margin: "0,0,0,0",
    HorizontalAlignment: "Center",
    VerticalAlignment: "Center"
  });
});

test("a later length takes an auto margin back", () => {
  assert.deepEqual(setters("margin: auto; margin: 4px"), { Margin: "4,4,4,4" });
});

test("a size of the content does not stretch, and an alignment that is written stays", () => {
  assert.deepEqual(setters("width: fit-content"), {
    Width: "NaN",
    HorizontalAlignment: "Left"
  });
  assert.deepEqual(setters("inline-size: max-content; justify-self: end"), {
    HorizontalAlignment: "Right",
    Width: "NaN"
  });
  assert.deepEqual(setters("height: min-content; align-self: stretch"), {
    Height: "NaN",
    VerticalAlignment: "Top"
  });
  assert.deepEqual(setters("width: fit-content; margin-inline: auto"), {
    Margin: "0,0,0,0",
    HorizontalAlignment: "Center",
    Width: "NaN"
  });
});

test("fit-content(300px) is a maximum too, the smaller of two", () => {
  assert.deepEqual(setters("width: fit-content(300px)"), {
    Width: "NaN",
    MaxWidth: "300",
    HorizontalAlignment: "Left"
  });
  assert.equal(setters("width: fit-content(300px); max-width: 200px")["MaxWidth"], "200");
});

test("stretch fills, whatever the alignment says", () => {
  assert.deepEqual(setters("width: stretch; justify-self: center"), {
    Width: "NaN",
    HorizontalAlignment: "Stretch"
  });
});

test("a minimum of the content lets a size grow, and a maximum of it lets one shrink", () => {
  assert.deepEqual(setters("height: 40px; min-height: fit-content"), {
    Height: "NaN",
    MinHeight: "40",
    VerticalAlignment: "Top"
  });
  assert.deepEqual(setters("width: 200px; max-width: max-content"), {
    Width: "NaN",
    MaxWidth: "200",
    HorizontalAlignment: "Left"
  });
  assert.deepEqual(setters("max-width: max-content"), {
    MaxWidth: "Infinity",
    Width: "NaN",
    HorizontalAlignment: "Left"
  });
});

test("field-sizing: content is a field as wide as its text", () => {
  assert.deepEqual(setters("field-sizing: content"), {
    Width: "NaN",
    HorizontalAlignment: "Left",
    Height: "NaN",
    VerticalAlignment: "Top"
  });
  assert.deepEqual(setters("field-sizing: fixed"), {});
  assert.match(errorOf("field-sizing: wide"), /field-sizing: expected content or fixed/u);
});

test("the narrowest width of a text is nothing WinUI measures", () => {
  assert.match(errorOf("width: min-content"), /width: expected a length in px, auto, fit-content or max-content/u);
  assert.match(errorOf("min-width: stretch"), /min-width: expected a length in px/u);
});

function clipOf({ declarations, elementType = "border" }: {
  declarations: string;
  elementType?: string;
}) {
  const { writes, errors } = lower({
    elementType,
    declarations
  });
  assert.deepEqual(errors, [], declarations);
  return writes.find(([target]) => target === "overflow-clip")?.[1] ?? null;
}

test("a hidden overflow clips at the padding box, an axis at a time", () => {
  assert.equal(clipOf({ declarations: "overflow: hidden" }), "0,0,0,0");
  assert.equal(clipOf({ declarations: "overflow: clip; border: 2px solid red" }), "2,2,2,2");
  assert.equal(clipOf({ declarations: "overflow-inline: clip" }), "0,,0,");
  assert.equal(clipOf({ declarations: "contain: paint" }), "0,0,0,0");
  assert.equal(clipOf({ declarations: "contain: layout style" }), null);
});

test("overflow-clip-margin moves the clip out from the box it names, for clip only", () => {
  assert.equal(clipOf({ declarations: "overflow: clip; overflow-clip-margin: 6px; border: 2px solid red" }), "-4,-4,-4,-4");
  assert.equal(clipOf({ declarations: "overflow: clip; overflow-clip-margin: content-box 1px; padding: 5px" }), "4,4,4,4");
  assert.equal(clipOf({ declarations: "overflow: hidden; overflow-clip-margin: 6px" }), "0,0,0,0");
});

test("a scroll-viewer clips by itself, and scrolling is still its own", () => {
  assert.equal(
    clipOf({
      declarations: "overflow: hidden",
      elementType: "scroll-viewer"
    }), null
  );
  assert.match(
    lower({
      elementType: "border",
      declarations: "overflow: auto"
    }).errors.join(), /overflow-x: auto has no WinUI meaning on <border>/u
  );
});

test("the window's clip is given the insets, with null for an axis that is not clipped", () => {
  const seen: unknown[] = [];
  const [group] = overflowClipGroups({
    clip(input) {
      seen.push(input.insets);
      return () => undefined;
    }
  });
  const write = group?.writes["overflow-clip"];
  assert.ok(write !== undefined);
  write(
    Object.assign(Object.create(null), {
    control: {},
    value: "1,,2,"
  })
  );
  assert.deepEqual(seen, [{
    left: 1,
    top: null,
    right: 2,
    bottom: null
  }]);
});
