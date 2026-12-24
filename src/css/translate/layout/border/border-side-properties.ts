import { setter } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { parseLength } from "#src/css/parse/math/values.js";
import { SIDES } from "#src/css/translate/layout/box-properties.js";
import type { Rule } from "#src/css/translate/types.js";

// The color and the style of each side of a border. WinUI has one BorderBrush
// for the four, so the sides that are drawn must agree; the style of a side is
// whether it has a thickness. Apart from the built-in groups: most borders are
// one color, and a window with no other kind carries none of this.

type Side = (typeof SIDES)[number];

const HIDDEN: ReadonlySet<string> = new Set(["none", "hidden"]);
const SOLID = "solid";

/** The color of one side of a border. */
export function colorMember(side: Side) {
  return `border-${side}-color`;
}

/** The style of one side of a border. */
export function styleMember(side: Side) {
  return `border-${side}-style`;
}

const COLORS = SIDES.map(colorMember);
const STYLES = SIDES.map(styleMember);

/** The members the sides of a border are lowered from. */
const BORDER_SIDE_MEMBERS = [...COLORS, ...STYLES];

function wordOf({ input, member }: {
  input: GroupInput;
  member: string;
}) {
  return input.computed.get(member)?.value.trim().toLowerCase();
}

// 0 for a side with no line, null for one whose width no rule says.
function widthOf({ input, side }: {
  input: GroupInput;
  side: Side;
}) {
  const style = wordOf({
    input,
    member: styleMember(side)
  }) ?? wordOf({
    input,
    member: "border-style"
  }) ?? SOLID;
  if (HIDDEN.has(style)) {
    return 0;
  }

  const width = wordOf({
    input,
    member: `border-${side}-width`
  });
  return width === undefined ? null : parseLength(width);
}

function lowerThickness(input: GroupInput) {
  for (const [, reader] of input.readers) {
    const word = reader.single()?.toLowerCase() ?? SOLID;
    const isKnown = word === SOLID || HIDDEN.has(word);
    if (!isKnown) {
      reader.expectedToken({
        what: "solid, none or hidden",
        token: word
      });
      return [];
    }
  }

  const [top, right, bottom, left] = SIDES.map(side => widthOf({
    input,
    side
  }) ?? 0);
  const isSized = SIDES.some(side => input.computed.has(`border-${side}-width`));
  return isSized ? [setter({
    property: "BorderThickness",
    value: `${left},${top},${right},${bottom}`
  })] : [];
}

function lowerColor(input: GroupInput) {
  const drawn = SIDES.filter(side => widthOf({
    input,
    side
  }) !== 0).flatMap(side => input.readers.get(colorMember(side)) ?? []);
  const [first] = drawn;
  const isUncolored = first === undefined;
  if (isUncolored) {
    return [];
  }

  const other = drawn.find(reader => reader.declaration.value !== first.declaration.value);
  const isMixed = other !== undefined;
  if (isMixed) {
    other.error(`${other.declaration.property}: ${other.declaration.value} has no WinUI meaning beside ${first.declaration.property}: ${first.declaration.value} (WinUI has one BorderBrush for the sides that are drawn; give the other side to a <border> of its own around or inside this one)`);
    return [];
  }

  const brush = first.brush(first.declaration.value);
  return brush === null ? [] : [setter({
    property: "BorderBrush",
    value: brush
  })];
}

/** The color and style of each side of a border, over what the built-in groups make of the whole. */
export function borderSideGroups() {
  return [
    {
      members: STYLES,
      lower: lowerThickness
    },
    {
      members: COLORS,
      lower: lowerColor
    }
  ] satisfies PropertyGroup[];
}

/** Whether a rule says something of one side of a border alone. */
export function usesBorderSides(rule: Rule) {
  return rule.declarations.some(({ property }) => BORDER_SIDE_MEMBERS.includes(property));
}
