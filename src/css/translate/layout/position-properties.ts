import { ANCHOR_TARGET, writeAnchor } from "#src/css/translate/anchor/anchor-write.js";
import { ANCHOR_WORD } from "#src/css/translate/anchor/anchor-word.js";
import { isPlacedByAnchor } from "#src/css/translate/anchor/anchored/placed-by-anchor.js";
import { SIDES } from "./box-properties.ts";
import { OUTPUT_WRITE, setter } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, Output, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { expandBox } from "#src/css/translate/shorthand/shorthands.js";
import { STICKY_TARGET, writeSticky } from "#src/css/translate/sticky/sticky-write.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";

const OFFSETS = SIDES;
const POSITION = "position";
const INSET = "inset";
const AUTO = "auto";
// The sizes that fill what is between two edges
const FILLING_SIZES: ReadonlySet<string> = new Set([AUTO, "100%", "stretch"]);
const ABSOLUTE_POSITIONS = new Set(["absolute", "fixed"]);
const STATIC_POSITIONS = new Set(["static", "relative", "sticky", ...ABSOLUTE_POSITIONS]);
// What also moves the element, so a sticky one cannot have them.
const STICKY_CONFLICTS = ["translate", "transform"] as const;
const Z_INDEX = "z-index";
// A later sibling paints over an earlier one; CSS paints a positioned element above them.
const STICKY_Z_INDEX = "1";

/** The members `position` is lowered from: the offsets are longhands, `inset` expands to them. */
export const POSITION_MEMBERS = [POSITION, INSET, ...OFFSETS];

function offsetOf({ input, side }: {
  input: GroupInput;
  side: (typeof OFFSETS)[number];
}) {
  const reader = input.readers.get(side);
  const word = reader?.single();
  const isOffsetMissing = reader === undefined || word === undefined || word === null;
  if (isOffsetMissing) {
    return null;
  }

  const isMeasured = word.startsWith(ANCHOR_WORD);
  if (isMeasured) {
    reader.error(`${side}: anchor() places an absolute element only (add position: absolute)`);
    return null;
  }

  const isAuto = word.toLowerCase() === AUTO;
  return isAuto ? null : {
    reader,
    pixels: Number(reader.pixels(word))
  };
}

function hasSize({ input, property }: {
  input: GroupInput;
  property: "width" | "height";
}) {
  const value = input.computed.get(property)?.value.toLowerCase();
  return value !== undefined && !FILLING_SIZES.has(value);
}

// A canvas places by its near edges only, so an axis with a far edge is written
// to the element (the anchor group) and its near edge gets no setter.
function absolute(input: GroupInput) {
  // The anchored group places an element whose place is another one's
  if (isPlacedByAnchor(input.computed)) {
    return [];
  }

  const [top, right, bottom, left] = OFFSETS.map(side => offsetOf({
    input,
    side
  })?.pixels ?? null);
  const autoMargins = OFFSETS.filter(side => input.computed.get(`margin-${side}`)?.value.toLowerCase() === AUTO);
  const anchor = {
    top: top ?? null,
    right: right ?? null,
    bottom: bottom ?? null,
    left: left ?? null,
    hasWidth: hasSize({
      input,
      property: "width"
    }),
    hasHeight: hasSize({
      input,
      property: "height"
    }),
    ...autoMargins.length > 0 && {
      autoMargins
    }
  };
  const outputs: Output[] = [];
  const isLeftSet = anchor.right === null && anchor.left !== null;
  if (isLeftSet) {
    outputs.push(
      setter({
        property: "Canvas.Left",
        value: String(anchor.left)
      })
    );
  }

  const isTopSet = anchor.bottom === null && anchor.top !== null;
  if (isTopSet) {
    outputs.push(
      setter({
        property: "Canvas.Top",
        value: String(anchor.top)
      })
    );
  }

  const isAnchored = anchor.right !== null || anchor.bottom !== null;
  if (isAnchored) {
    outputs.push({
      kind: OUTPUT_WRITE,
      target: ANCHOR_TARGET,
      value: writeAnchor(anchor)
    });
  }

  return outputs;
}

// A relative offset moves the element without changing the layout, which is
// what Translation does (the same property `translate` sets).
function relative(input: GroupInput) {
  const left = offsetOf({
    input,
    side: "left"
  });
  const right = offsetOf({
    input,
    side: "right"
  });
  const top = offsetOf({
    input,
    side: "top"
  });
  const bottom = offsetOf({
    input,
    side: "bottom"
  });
  const x = left?.pixels ?? -(right?.pixels ?? 0);
  const y = top?.pixels ?? -(bottom?.pixels ?? 0);
  const hasMove = x !== 0 || y !== 0;
  if (!hasMove) {
    return [];
  }

  const [reader] = [left, right, top, bottom].flatMap(found => found?.reader ?? []);
  if (input.computed.has("translate")) {
    reader?.error("position: relative moves the element with Translation, which translate also sets; use one of them");
    return [];
  }

  return [setter({
    property: "Translation",
    value: `${x},${y},0`
  })];
}

function sticky({ input, reader }: {
  input: GroupInput;
  reader: Reader;
}) {
  const [top, right, bottom, left] = OFFSETS.map(side => offsetOf({
    input,
    side
  })?.pixels ?? null);
  const insets = {
    top: top ?? null,
    right: right ?? null,
    bottom: bottom ?? null,
    left: left ?? null
  };
  const isNeverStuck = Object.values(insets).every(inset => inset === null);
  if (isNeverStuck) {
    reader.error("position: sticky needs top, right, bottom or left: without one the element never sticks");
    return [];
  }

  const conflict = STICKY_CONFLICTS.find(property => input.computed.has(property));
  const hasConflict = conflict !== undefined;
  if (hasConflict) {
    reader.error(`position: sticky holds the element with Translation, which ${conflict} would fight; put ${conflict} on a child`);
    return [];
  }

  const pin: Output = {
    kind: OUTPUT_WRITE,
    target: STICKY_TARGET,
    value: writeSticky(insets)
  };
  const outputs: Output[] = [pin];
  if (!input.computed.has(Z_INDEX)) {
    outputs.push(
      setter({
        property: "Canvas.ZIndex",
        value: STICKY_Z_INDEX
      })
    );
  }

  return outputs;
}

function describeOffsets(input: GroupInput) {
  return OFFSETS.flatMap(side => input.readers.get(side) ?? []);
}

function lowerPosition(input: GroupInput) {
  const positionReader: Reader | undefined = input.readers.get(POSITION);
  const word = positionReader?.single()?.toLowerCase();
  const isKnown = word === undefined || STATIC_POSITIONS.has(word);
  if (!isKnown) {
    positionReader?.expected(`one of ${[...STATIC_POSITIONS].join(", ")}`);
    return [];
  }

  const [offsetReader] = describeOffsets(input);
  const isSticky = word === "sticky" && positionReader !== undefined;
  if (isSticky) {
    return sticky({
      input,
      reader: positionReader
    });
  }

  const isAbsolute = word !== undefined && ABSOLUTE_POSITIONS.has(word);
  if (isAbsolute) {
    return absolute(input);
  }

  const isRelative = word === "relative";
  if (isRelative) {
    return relative(input);
  }

  offsetReader?.warn("top, right, bottom and left are ignored without position: absolute or relative");
  return [];
}

/** `position` and `top`, `left`, `right`, `bottom`, `inset`: a canvas child's place (from any edge), a relative offset, or the insets a sticky element holds at. */
function positionGroup() {
  return {
    members: [POSITION, ...OFFSETS],
    lower: lowerPosition,
    shorthands: new Map([[INSET, ({ declaration, reader }) => expandBox({
      declaration,
      names: OFFSETS,
      reader,
      template: name => name
    })]])
  } satisfies PropertyGroup;
}

/** The position group as the list a sheet registers. */
export function positionGroups() {
  return [positionGroup()];
}
