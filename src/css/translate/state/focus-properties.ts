import { OUTPUT_WRITE, setter } from "#src/css/translate/engine/property-kit.js";
import type {
  ExpansionInput,
  GroupInput,
  Output,
  PropertyGroup,
  WriteContext
} from "#src/css/translate/engine/property-kit.js";
import { longhand, readLineWords } from "#src/css/translate/shorthand/shorthands.js";
import { Reader } from "#src/css/parse/syntax/reader.js";

/** The members `outline` is lowered from: the longhands, since a sheet keeps its shorthands expanded. */
export const OUTLINE_MEMBERS = ["outline-width", "outline-style", "outline-color", "outline-offset"];
const FOCUS_VISUALS_TARGET = "focusVisuals";
// An outline's `auto` is the browser's own focus ring: WinUI's own is the nearest.
const STYLES = new Set(["none", "solid", "auto"]);

const VISIBLE_STYLES = new Set(["solid", "auto"]);
// The styles outline-style takes from CSS that a focus visual, two solid rings, cannot draw
const UNDRAWN_STYLES = new Set(["dotted", "dashed", "double", "groove", "ridge", "inset", "outset"]);
const NONE = "none";
const AUTO = "auto";

function thickness(pixels: number) {
  return `${pixels},${pixels},${pixels},${pixels}`;
}

function focusVisualThickness({ name, pixels }: {
  name: "Primary" | "Secondary";
  pixels: number;
}) {
  return setter({
    property: `FocusVisual${name}Thickness`,
    value: thickness(pixels)
  });
}

// The value of a longhand that is there: null when it is not or was reported.
function valueOf({ reader, parse }: {
  reader: Reader | undefined;
  parse(reader: Reader, word: string): string | number | null;
}) {
  const isUnset = reader === undefined;
  if (isUnset) {
    return null;
  }

  const word = reader.single();
  const isWordMissing = word === null;
  return isWordMissing ? null : parse(reader, word);
}

function pixelsOf(reader: Reader | undefined) {
  const pixels = valueOf({
    reader,
    parse: (source, word) => source.pixels(word)
  });
  return typeof pixels === "number" ? pixels : null;
}

function brushOf(reader: Reader | undefined) {
  // `auto` is the ring's own color, which contrasts with the theme
  const isDefault = reader?.declaration.value.trim().toLowerCase() === AUTO;
  const brush = isDefault ? null : valueOf({
    reader,
    parse: (source, word) => source.brush(word)
  });
  return typeof brush === "string" ? brush : null;
}

function styleOf(reader: Reader | undefined) {
  const style = reader?.declaration.value.trim().toLowerCase() ?? "";
  const isDrawable = reader === undefined || STYLES.has(style);
  if (isDrawable) {
    return style;
  }

  return UNDRAWN_STYLES.has(style) ? reader.error(`outline-style: ${style} has no WinUI meaning (a focus visual is a solid ring; use solid or none)`) : reader.expected(`one of ${[...STYLES].join(", ")}`);
}

/**
 * `outline`: the control's focus visual. The color is the primary brush, the
 * width its thickness and the offset its margin (CSS draws outside the border
 * box, and a negative WinUI margin pushes the focus visual outward);
 * `outline: none` removes the focus visual. A WinUI focus visual is two rings,
 * so the secondary one is switched off to leave CSS's single ring. The focus
 * visual draws only when the control uses the system's, which the runtime sets
 * (a write, since a Style can set it on a Control and not on other types).
 */
function outline(input: GroupInput) {
  const style = styleOf(input.readers.get("outline-style"));
  const width = pixelsOf(input.readers.get("outline-width"));
  const brush = brushOf(input.readers.get("outline-color"));
  const offset = pixelsOf(input.readers.get("outline-offset"));
  const isRefused = style === null;
  if (isRefused) {
    return [];
  }

  const isHidden = style === NONE;
  if (isHidden) {
    return [
      focusVisualThickness({
        name: "Primary",
        pixels: 0
      }),
      focusVisualThickness({
        name: "Secondary",
        pixels: 0
      })
    ];
  }

  const outputs: Output[] = [];
  const hasWidth = width !== null;
  if (hasWidth) {
    outputs.push(
      focusVisualThickness({
        name: "Primary",
        pixels: width
      })
    );
  }

  const hasBrush = brush !== null;
  if (hasBrush) {
    outputs.push(
      setter({
        property: "FocusVisualPrimaryBrush",
        value: brush
      })
    );
  }

  const hasOffset = offset !== null;
  if (hasOffset) {
    outputs.push(
      setter({
        property: "FocusVisualMargin",
        value: thickness(-offset)
      })
    );
  }

  const isVisible = outputs.length > 0 || VISIBLE_STYLES.has(style);
  if (!isVisible) {
    return [];
  }

  return [
    ...outputs,
    focusVisualThickness({
      name: "Secondary",
      pixels: 0
    }),
    {
      kind: OUTPUT_WRITE,
      target: FOCUS_VISUALS_TARGET,
      value: "true"
    } as const
  ];
}

// A shorthand with no style has the first one, none: CSS draws no outline for `outline: 2px red`.
function withStyle({ declaration, reader }: ExpansionInput) {
  const hasStyle = reader.words.some(word => STYLES.has(word.toLowerCase()) || UNDRAWN_STYLES.has(word.toLowerCase()));
  if (hasStyle) {
    return reader;
  }

  reader.warn("outline: no style is written, so there is no outline, as in CSS; add solid");
  return new Reader({
    ...declaration,
    value: `${declaration.value} ${NONE}`
  }, reader.options);
}

// `outline: 2px solid red` as its longhands.
function expandOutline({ declaration, reader }: ExpansionInput) {
  const words = readLineWords({
    reader: withStyle({
      declaration,
      reader
    }),
    styles: STYLES
  });
  const isWordsMissing = words === null;
  if (isWordsMissing) {
    return [];
  }

  const colors = words.color === null ? [] : [longhand({
    declaration,
    property: "outline-color",
    value: words.color
  })];
  return [
    longhand({
      declaration,
      property: "outline-width",
      value: words.width
    }),
    longhand({
      declaration,
      property: "outline-style",
      value: words.style
    }),
    ...colors
  ];
}

// The focus visual draws only when the control uses the system's, which a
// Style can set on a Control and not on other types: set where there is one.
function useSystemFocusVisuals({ native, control }: WriteContext) {
  const isControl = native.read({
    control,
    property: "useSystemFocusVisuals"
  }) !== undefined;
  if (isControl) {
    native.assign(control, { useSystemFocusVisuals: true });
  }

  return null;
}

/**
 * The property groups of `outline`. Apart from the built-in groups, as the
 * gradients are: a sheet that uses an outline registers them
 * (`registerPropertyGroups`), so a window with none carries none of it.
 */
export function focusGroups() {
  return [{
    members: OUTLINE_MEMBERS,
    lower: outline,
    shorthands: new Map([["outline", expandOutline]]),
    writes: {
      [FOCUS_VISUALS_TARGET]: useSystemFocusVisuals
    }
  } satisfies PropertyGroup];
}
