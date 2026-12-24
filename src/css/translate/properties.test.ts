import {
  failures,
  lower,
  originRows,
  positionRows,
  rows,
  setters,
  sortedRows
} from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

for (const [name, declarations, expected] of positionRows) {
  test(`position: ${name}`, () => {
    assert.deepEqual(
      setters({
        elementType: null,
        declarations
      }), expected
    );
  });
}

test("position's reasons are build errors", () => {
  const cases: [string, RegExp][] = [
    ["position: sticky", /sticky needs top, right, bottom or left/u],
    ["position: sticky; top: 0; translate: 2px", /Translation, which translate would fight/u],
    ["position: sticky; top: 10%", /top: expected a length in px/u],
    ["position: relative; left: 1px; translate: 2px", /Translation, which translate also sets/u],
    ["position: absolute; left: 50%", /left: expected a length in px/u]
  ];
  for (const [declarations, pattern] of cases) {
    assert.match(
      lower({
        elementType: null,
        declarations
      }).errors.join(), pattern, declarations
    );
  }
});

test("minmax and fit-content tracks carry their bounds", () => {
  const result = lower({
    elementType: "grid",
    declarations: "grid-template-columns: minmax(100px, 1fr) minmax(auto, 2fr) minmax(50px, 300px) fit-content(200px) min-content; grid-template-rows: minmax(0, auto)"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.writes, [
    ["columns", "*:100:,2*,Auto:50:300,Auto::200,Auto"],
    ["rows", "Auto:0:"]
  ]);
});

test("grid-area expands to its longhands", () => {
  const result = lower({
    elementType: null,
    declarations: "grid-area: 2 / 3 / span 2 / span 4"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.setters, [
    ["Grid.Column", "2"],
    ["Grid.ColumnSpan", "4"],
    ["Grid.Row", "1"],
    ["Grid.RowSpan", "2"]
  ]);
  assert.match(
    lower({
      elementType: null,
      declarations: "grid-area: header"
    }).errors.join(), /a named area has no WinUI meaning here: the component build turns it into lines/u
  );
});

test("grid-gap is an unknown property, as every legacy name is", () => {
  const result = lower({
    elementType: "grid",
    declarations: "grid-gap: 4px"
  });
  assert.match(result.errors.join(), /grid-gap has no WinUI meaning/u);
});

test("logical properties are the left-to-right, top-to-bottom physical ones", () => {
  assert.deepEqual(
    setters({
      elementType: null,
      declarations: "margin-inline: 4px 8px; padding-block-start: 2px; inline-size: 100px; min-block-size: 20px; max-inline-size: 300px"
    }), [
      ["Padding", "0,2,0,0"],
      ["Margin", "4,0,8,0"],
      ["Width", "100"],
      ["MaxWidth", "300"],
      ["MinHeight", "20"]
    ]
  );
});

test("sizes WinUI cannot say are build errors", () => {
  const cases: [string, RegExp][] = [
    ["box-sizing: content-box", /content-box has no WinUI meaning/u],
    ["width: 50%", /width: expected a length in px/u],
    ["width: calc(100% - 8px * 2px)", /expected a length in px/u]
  ];
  for (const [declarations, pattern] of cases) {
    assert.match(
      lower({
        elementType: null,
        declarations
      }).errors.join(), pattern, declarations
    );
  }
});

test("offsets without a position warn", () => {
  assert.match(
    lower({
      elementType: null,
      declarations: "left: 1px"
    }).warnings.join(), /ignored without position/u
  );
});

for (const [name, elementType, declarations, expected] of rows) {
  test(`${name}: ${declarations}`, () => {
    // The order of setters in a Style does not matter.
    assert.deepEqual(
      sortedRows(
        setters({
          elementType,
          declarations
        })
      ), sortedRows(expected)
    );
  });
}

test("a later declaration beats an earlier one, and !important beats a later one", () => {
  assert.deepEqual(
    setters({
      elementType: null,
      declarations: "padding: 1px; padding: 2px"
    }), [["Padding", "2,2,2,2"]]
  );
  assert.deepEqual(
    setters({
      elementType: null,
      declarations: "opacity: 1 !important; opacity: 0.5"
    }), [["Opacity", "1"]]
  );
});

test("grid templates are written to the grid, not set by a Style", () => {
  const result = lower({
    elementType: "grid",
    declarations: "grid-template-columns: auto 1fr 2fr 120px; grid-template-rows: repeat(2, auto)"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.writes, [
    ["columns", "Auto,*,2*,120"],
    ["rows", "Auto,Auto"]
  ]);
  assert.deepEqual(
    lower({
      elementType: "grid",
      declarations: "grid-template-columns: none"
    }).writes, [["columns", ""]]
  );
});

for (const [name, declarations, expected] of originRows) {
  test(`transform-origin, ${name}: ${declarations}`, () => {
    const result = lower({
      elementType: null,
      declarations
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.writes, expected);
  });
}

test("a transform-origin that is not a pair of positions fails the build", () => {
  for (const declarations of ["transform-origin: 1 2", "transform-origin: left right", "transform-origin: 1px 2px 3%", "transform-origin: sideways"]) {
    const result = lower({
      elementType: null,
      declarations
    });
    assert.match(result.errors.join(" "), /transform-origin: expected/u, declarations);
  }
});

test("a transform pivots about the centre, or transform-origin", () => {
  assert.deepEqual(
    lower({
      elementType: null,
      declarations: "transform: rotate(10deg)"
    }).writes, [["render-origin", "50%,50%"]]
  );
  assert.deepEqual(
    lower({
      elementType: null,
      declarations: "transform: rotate(10deg); scale: 2; transform-origin: top left"
    }).writes.slice(0, 1), [["origin", "0%,0%"]]
  );
  assert.deepEqual(
    lower({
      elementType: null,
      declarations: "transform: rotate(10deg); scale: 2"
    }).writes.slice(0, 1), [["origin", "50%,50%"]]
  );
});

test("elevation and a backdrop blur warn what WinUI cannot do", () => {
  const elevation = lower({
    elementType: null,
    declarations: "-winui-elevation: 8px"
  });
  assert.deepEqual(elevation.errors, []);
  assert.match(elevation.warnings.join(" "), /-winui-elevation: a ThemeShadow draws with no receivers on Windows 11 and later/u);
});

test("a transition on a transform WinUI cannot animate says so", () => {
  const result = lower({
    elementType: null,
    declarations: "transform: skew(10deg); transition: transform 200ms, opacity 200ms"
  });
  assert.deepEqual(result.errors, []);
  assert.match(result.warnings.join(" "), /transition: transform animates only a list of translate, rotate and scale/u);
  assert.deepEqual(result.setters.map(([property]) => property).filter(property => !property.endsWith("Transition")), ["RenderTransform"]);
});

test("a transformed element with a transition is lowered to the properties WinUI animates", () => {
  const result = lower({
    elementType: null,
    declarations: "transform: translate(4px, 8px) rotate(10deg) scale(1.5); transition: transform 200ms"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.setters.filter(([property]) => !property.endsWith("Transition")), [
    ["Translation", "4,8,0"],
    ["Scale", "1.5,1.5,1"],
    ["Rotation", "10"]
  ]);
});

test("a transform out of translate, rotate, scale order stays a RenderTransform", () => {
  const result = lower({
    elementType: null,
    declarations: "transform: scale(2) translate(4px); transition: all 1s"
  });
  assert.deepEqual(result.setters.map(([property]) => property).includes("RenderTransform"), true);
});

test("an outline makes the control use the system's focus visuals", () => {
  assert.deepEqual(
    lower({
      elementType: "button",
      declarations: "outline: 2px solid red"
    }).writes, [["focusVisuals", "true"]]
  );
  assert.deepEqual(
    lower({
      elementType: "button",
      declarations: "outline: none"
    }).writes, []
  );
});

test("-winui-based-on names a WinUI style", () => {
  assert.equal(
    lower({
      elementType: "text-block",
      declarations: "-winui-based-on: BodyTextBlockStyle"
    }).basedOn, "BodyTextBlockStyle"
  );
});

test("cursor lowers to a write of the InputSystemCursorShape name", () => {
  const result = lower({
    elementType: null,
    declarations: "cursor: pointer; opacity: 1"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.writes, [["cursor", "Hand"]]);
  assert.deepEqual(result.setters, [["Opacity", "1"]]);
});

test("cursor names a shape WinUI has, and refuses what it has not", () => {
  const known = lower({
    elementType: null,
    declarations: "cursor: not-allowed"
  });
  assert.deepEqual(known.writes, [["cursor", "UniversalNo"]]);
  const copy = lower({
    elementType: null,
    declarations: "cursor: copy"
  });
  assert.deepEqual(copy.errors, []);
  assert.deepEqual(copy.writes, [["cursor", "DragCopy"]]);
  const alias = lower({
    elementType: null,
    declarations: "cursor: alias"
  });
  assert.deepEqual(alias.writes, [["cursor", "DragLink"]]);
  const unknown = lower({
    elementType: null,
    declarations: "cursor: sideways"
  });
  assert.equal(unknown.errors.length, 1);
  assert.match(unknown.errors[0] ?? "", /sideways/u);
});

test("a gradient warns where WinUI cannot keep it exact, and where a color of the theme is under it", () => {
  const result = lower({
    elementType: null,
    declarations: "background-color: var(--accent-fill-color-default); background-image: linear-gradient(45deg, red, transparent)"
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 2);
  assert.match(result.warnings[0] ?? "", /^t\.svelte:1:\d+: warning: background-image: 45deg is exact on a square element only/u);
  assert.match(result.warnings[1] ?? "", /warning: background-color ignored under a gradient that lets it through/u);
  assert.deepEqual(result.setters.map(([property]) => property), ["Background"]);
});

test("an implicit transition is written to each element, never shared through its Style", () => {
  const result = lower({
    elementType: null,
    declarations: "transition: opacity 0.2s, translate 100ms, background-color 1s"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.setters, []);
  assert.deepEqual(result.writes, [
    ["OpacityTransition", "<ScalarTransition Duration=\"0:0:0.200\"/>"],
    ["TranslationTransition", "<Vector3Transition Duration=\"0:0:0.100\"/>"],
    ["BackgroundTransition", "<BrushTransition Duration=\"0:0:1.000\"/>"]
  ]);
});

test("a later transition of one property wins", () => {
  assert.deepEqual(
    lower({
      elementType: null,
      declarations: "transition: all 1s, opacity 200ms"
    }).writes, [
      ["TranslationTransition", "<Vector3Transition Duration=\"0:0:1.000\"/>"],
      ["ScaleTransition", "<Vector3Transition Duration=\"0:0:1.000\"/>"],
      ["RotationTransition", "<ScalarTransition Duration=\"0:0:1.000\"/>"],
      ["OpacityTransition", "<ScalarTransition Duration=\"0:0:0.200\"/>"]
    ]
  );
});

test("interpolate-size with no transition writes nothing and fails nothing", () => {
  const result = lower({
    elementType: null,
    declarations: "interpolate-size: allow-keywords"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.writes, []);
});

test("a transition WinUI cannot animate warns and is dropped", () => {
  const result = lower({
    elementType: null,
    declarations: "transition: color 1s, opacity 1s ease-out"
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 2);
  assert.deepEqual(result.writes.map(([property]) => property), ["OpacityTransition"]);
});

test("a box-shadow transition animates the Z of Translation, a shadow's depth", () => {
  const result = lower({
    elementType: null,
    declarations: "transition: box-shadow 150ms"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.writes, [["TranslationTransition", "<Vector3Transition Duration=\"0:0:0.150\"/>"]]);
});

test("a border-color transition is a write the runtime animates, with the colors written out", () => {
  const result = lower({
    elementType: null,
    declarations: "border-color: #ff0000; transition: border-color 1s ease-out 50ms"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  const [[target, value] = ["", ""]] = result.writes;
  assert.equal(target, "border-color-transition");
  assert.deepEqual(JSON.parse(value), {
    value: "#FF0000",
    durationMs: 1000,
    delayMs: 50,
    easing: "ease-out"
  });
});

test("a border-color transition without a color written out warns and is dropped", () => {
  const result = lower({
    elementType: null,
    declarations: "border-color: var(--edge); transition: border-color 1s"
  });
  assert.deepEqual(result.writes, []);
  assert.match(result.warnings.join(), /border-color is animated between colors written out/u);
});

test("text-transform writes the transform the runtime shows the text with", () => {
  for (const word of ["uppercase", "lowercase", "capitalize"]) {
    const result = lower({
      elementType: "text-block",
      declarations: `text-transform: ${word}`
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.writes, [["text-transform", word]]);
  }

  const none = lower({
    elementType: "text-block",
    declarations: "text-transform: none"
  });
  assert.deepEqual(none.writes, []);
  assert.deepEqual(none.errors, []);
});

for (const [name, elementType, declarations, pattern] of failures) {
  test(`fails the build: ${name}`, () => {
    const result = lower({
      elementType,
      declarations
    });
    assert.ok(result.errors.length > 0, `no error for ${declarations}`);
    assert.match(result.errors.join("\n"), pattern);
  });
}

test("every InputSystemCursorShape is reachable from CSS by exactly one spelling, the WinUI-only ones by a -winui- keyword", async () => {
  const shapes = await import("#winui/microsoft/ui/input/InputSystemCursorShape");
  const cursors = await import("#src/css/translate/state/cursor-properties.js");
  const { vendorCursorKeyword } = cursors;
  const keywordsOf = (member: string) => [...cursors.CURSOR_SHAPES].filter(([, shape]) => shape === member).map(([word]) => word);
  const vendorOnly = Object.keys(shapes.InputSystemCursorShape).filter(member => keywordsOf(member).every(word => word.startsWith("-winui-")));
  // The members no CSS keyword names are exactly the declared WinUI-only list: a member the platform adds fails here
  assert.deepEqual([...vendorOnly].sort(), [...cursors.WINUI_ONLY_CURSORS].sort());
  for (const member of vendorOnly) {
    assert.deepEqual(keywordsOf(member), [vendorCursorKeyword(member)]);
  }

  assert.equal(vendorCursorKeyword("UpArrow"), "-winui-up-arrow");
  const result = lower({
    elementType: null,
    declarations: "cursor: -winui-pin"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.writes, [["cursor", "Pin"]]);
});
