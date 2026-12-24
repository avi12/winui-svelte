import { type GroupInput, OUTPUT_WRITE, type PropertyGroup, setter } from "#src/css/translate/engine/property-kit.js";
import { parseLength } from "#src/css/parse/math/values.js";
import { parseClipPath } from "#src/css/parse/paint/clip-shapes.js";
import { ClipKind } from "#src/css/parse/paint/clip-resolve.js";

// The geometry an SVG shape takes from CSS: where it is (`x`, `y`, `cx`, `cy`),
// how large (`r`, `rx`, `ry`), a path's `d` and the rule that fills it. A WinUI
// shape has no place of its own, so a place is the canvas's, as in an <svg>.

const PATH_DATA = "d";
const FILL_RULE = "fill-rule";
const DATA_TARGET = "path-data";
const RULE_TARGET = "path-fill-rule";
const PATH = "path";
const ELLIPSE = "ellipse";
const NONE = "none";
const AUTO = "auto";
const EVEN_ODD = "evenodd";
const NONZERO = "nonzero";
// XAML's path data says its rule in front, even-odd without one; an SVG path is nonzero
const RULE_PREFIXES = new Map([
  [NONZERO, "F1 "],
  [EVEN_ODD, "F0 "]
]);
const FILL_RULES = new Map([
  [NONZERO, "Nonzero"],
  [EVEN_ODD, "EvenOdd"]
]);

const BOX_MEMBERS = ["cx", "cy", "r", "rx", "ry", "x", "y"];

/** The members the SVG geometry groups are lowered from. */
export const SVG_GEOMETRY_MEMBERS = [PATH_DATA, FILL_RULE, ...BOX_MEMBERS];

/** What a window does to a path's geometry: the seam of the write handlers, so they run under `node --test`. */
export interface PathHost {
  /** Gives the control the geometry of the data ("F1 M0 0 L10 10"), or none for ""; returns what puts back the one it had. */
  setData(input: {
    control: object;
    data: string;
  }): () => void;

  /** Keeps the fill rule on whatever geometry the control has; returns what stops keeping it. */
  keepFillRule(input: {
    control: object;
    isNonzero: boolean;
  }): () => void;
}

function dataWrite(value: string) {
  return {
    kind: OUTPUT_WRITE,
    target: DATA_TARGET,
    value
  } as const;
}

function pathData(input: GroupInput) {
  const reader = input.reading(PATH_DATA);
  const { value } = reader.declaration;
  const isNone = value.trim().toLowerCase() === NONE;
  if (isNone) {
    return [dataWrite("")];
  }

  // `d` takes the same path() a clip-path does
  const result = parseClipPath(value);
  const shape = result.isValid ? result.shape : null;
  const isPath = shape?.kind === ClipKind.PATH && shape.box === undefined;
  if (!isPath) {
    reader.error(`${PATH_DATA}: ${result.isValid ? "expected none or path() with the path data in quotes" : result.reason}`);
    return [];
  }

  const written = input.computed.get(FILL_RULE)?.value.trim().toLowerCase() ?? shape.rule;
  return [dataWrite(`${RULE_PREFIXES.get(written) ?? ""}${shape.data}`)];
}

function fillRule(input: GroupInput) {
  const reader = input.reading(FILL_RULE);
  const word = reader.single();
  const rule = word === null ? null : reader.keyword({
    token: word,
    choices: FILL_RULES
  });
  const isRuleMissing = rule === null;
  if (isRuleMissing) {
    return [];
  }

  // A Path has no FillRule: its geometry does. One that `d` makes is made with the rule.
  const isPath = input.options.elementType === PATH;
  if (!isPath) {
    return [setter({
      property: "FillRule",
      value: rule
    })];
  }

  return input.computed.has(PATH_DATA) ? [] : [{
    kind: OUTPUT_WRITE,
    target: RULE_TARGET,
    value: rule
  } as const];
}

// A geometry property in px; null for one that is not written, is auto or was refused.
function pixelsOf({ input, member }: {
  input: GroupInput;
  member: string;
}) {
  const reader = input.readers.get(member);
  const word = reader?.single();
  const isUnset = reader === undefined || word === undefined || word === null || word.toLowerCase() === AUTO;
  return isUnset ? null : reader.pixels(word);
}

function sizeSetters({ property, radius }: {
  property: string;
  radius: number | null;
}) {
  return radius === null ? [] : [setter({
    property,
    value: String(2 * radius)
  })];
}

// Half of a `width` or `height` the same element has, for a center with no radius beside it.
function halfOf({ input, property }: {
  input: GroupInput;
  property: "width" | "height";
}) {
  const length = parseLength(input.computed.get(property)?.value.trim() ?? "");
  return length === null ? null : length / 2;
}

function centerSetters({ input, member, property, radius }: {
  input: GroupInput;
  member: "cx" | "cy";
  property: string;
  radius: number | null;
}) {
  const center = pixelsOf({
    input,
    member
  });
  const isUnset = center === null;
  if (isUnset) {
    return [];
  }

  const isRadiusMissing = radius === null;
  if (isRadiusMissing) {
    input.readers.get(member)?.warn(`${member}: a shape is placed by its corner, so the center needs r, ${member === "cx" ? "rx or width" : "ry or height"} in px on the same element`);
  }

  return [setter({
    property,
    value: String(center - (radius ?? 0))
  })];
}

// A circle is an ellipse of one radius: both are WinUI's Ellipse, which is as large as its box.
function ellipse(input: GroupInput) {
  const radius = pixelsOf({
    input,
    member: "r"
  });
  const [radiusX, radiusY] = ["rx", "ry"].map(member => pixelsOf({
    input,
    member
  }));
  const across = radiusX ?? radiusY ?? radius;
  const down = radiusY ?? radiusX ?? radius;
  return [
    ...sizeSetters({
      property: "Width",
      radius: across
    }),
    ...sizeSetters({
      property: "Height",
      radius: down
    }),
    ...centerSetters({
      input,
      member: "cx",
      property: "Canvas.Left",
      radius: across ?? halfOf({
        input,
        property: "width"
      })
    }),
    ...centerSetters({
      input,
      member: "cy",
      property: "Canvas.Top",
      radius: down ?? halfOf({
        input,
        property: "height"
      })
    })
  ];
}

// A rectangle's corners: one radius alone is both, as in SVG.
function corners(input: GroupInput) {
  const [radiusX, radiusY] = ["rx", "ry"].map(member => pixelsOf({
    input,
    member
  }));
  const [across, down] = [radiusX ?? radiusY, radiusY ?? radiusX];
  return [["RadiusX", across], ["RadiusY", down]].flatMap(([property, radius]) => typeof radius === "number" ? [setter({
    property: String(property),
    value: String(radius)
  })] : []);
}

const CIRCLE_ONLY = ["r", "cx", "cy"];

function place(input: GroupInput) {
  const places = [["x", "Canvas.Left"], ["y", "Canvas.Top"]] as const;
  return places.flatMap(([member, property]) => {
    const offset = pixelsOf({
      input,
      member
    });
    return offset === null ? [] : [setter({
      property,
      value: String(offset)
    })];
  });
}

function shapeBox(input: GroupInput) {
  const { elementType } = input.options;
  const isSyntaxOnly = elementType === null;
  if (isSyntaxOnly) {
    for (const member of BOX_MEMBERS) {
      pixelsOf({
        input,
        member
      });
    }

    return [];
  }

  const isEllipse = elementType === ELLIPSE;
  if (isEllipse) {
    return ellipse(input);
  }

  const circular = CIRCLE_ONLY.find(member => input.readers.has(member));
  const isMisplaced = circular !== undefined;
  if (isMisplaced) {
    input.readers.get(circular)?.error(`${circular}: a circle or an ellipse has it, so it goes on an <ellipse> (on <${elementType}>, use x, y, rx and ry)`);
    return [];
  }

  return [...corners(input), ...place(input)];
}

/**
 * The property groups of the SVG geometry properties. `host` is what reaches a
 * path's geometry: the window's is `winui-svelte/css/svg-geometry`'s; the build
 * needs none.
 */
export function svgGeometryGroups(host?: PathHost) {
  return [
    {
      members: [PATH_DATA],
      property: "Data",
      lower: pathData,
      writes: {
        [DATA_TARGET]: ({ control, value }) => host?.setData({
          control,
          data: value
        }) ?? null
      }
    },
    {
      members: [FILL_RULE],
      property: "FillRule",
      lower: fillRule,
      writes: {
        [RULE_TARGET]: ({ control, value }) => host?.keepFillRule({
          control,
          isNonzero: value === FILL_RULES.get(NONZERO)
        }) ?? null
      }
    },
    {
      members: BOX_MEMBERS,
      lower: shapeBox
    }
  ] satisfies PropertyGroup[];
}
