import type { ExpansionInput, GroupInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { setter } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { parseSnapAlign, parseSnapType, SNAP_STOPS, SnapStrictness } from "./snap-values.ts";

// What CSS says of how an element scrolls that a WinUI scroll viewer has a
// property for: whether a scroll goes on in the scroll viewer around it, the
// rails that hold it to one direction, its scroll bars, its snap points and the
// anchor that keeps the content still. A list and a text box scroll through a
// scroll viewer in their template, which reads the same properties attached.

const SCROLL_VIEWER = "scroll-viewer";
const SCROLL_VIEW = "scroll-view";
const ATTACHED_OWNER = "ScrollViewer.";
// The controls whose template hands these to the scroll viewer inside it
const TEMPLATED: ReadonlySet<string> = new Set(["list-view", "grid-view", "list-box", "flip-view", "text-box"]);
const CHAINED: ReadonlySet<string> = new Set(["list-view", "grid-view", "flip-view"]);

const Axis = {
  HORIZONTAL: "Horizontal",
  VERTICAL: "Vertical"
} as const;
type Axis = (typeof Axis)[keyof typeof Axis];

const OVERSCROLL = "overscroll-behavior";
const OVERSCROLL_AXES: readonly (readonly [string, Axis])[] = [
  ["overscroll-behavior-x", Axis.HORIZONTAL],
  ["overscroll-behavior-y", Axis.VERTICAL]
];
const OVERSCROLL_LOGICAL: readonly (readonly [string, string])[] = [
  ["overscroll-behavior-inline", "overscroll-behavior-x"],
  ["overscroll-behavior-block", "overscroll-behavior-y"]
];
const CHAINING = new Map([["auto", true], ["contain", false], ["none", false]]);

const AXIS_LOCK = "scroll-axis-lock";
const AXIS_LOCKS = new Map([["auto", true], ["none", false]]);

const SCROLLBAR_WIDTH = "scrollbar-width";
const SCROLLBAR_WIDTHS = new Map([["auto", true], ["none", false]]);
const SCROLLING_OVERFLOWS = ["auto", "scroll"];
const HIDDEN_BARS = "Hidden";

const OVERFLOW_ANCHOR = "overflow-anchor";
const ANCHORS = new Map([["auto", true], ["none", false]]);
const ANCHOR_AT_START = "0";
const NO_ANCHOR = "NaN";

const SNAP_TYPE = "scroll-snap-type";
const SNAP_ALIGN = "scroll-snap-align";
const SNAP_STOP = "scroll-snap-stop";

/** The properties of a scroll viewer this group lowers. */
export const SCROLLER_MEMBERS = [
  ...OVERSCROLL_AXES.map(([member]) => member),
  AXIS_LOCK,
  SCROLLBAR_WIDTH,
  OVERFLOW_ANCHOR,
  SNAP_TYPE,
  SNAP_ALIGN,
  SNAP_STOP
];

function booleanText(isOn: boolean) {
  return isOn ? "True" : "False";
}

function keywordOf<Value>({ input, member, choices }: {
  input: GroupInput;
  member: string;
  choices: ReadonlyMap<string, Value>;
}) {
  const reader = input.readers.get(member);
  const word = reader?.single() ?? null;
  const isAbsent = reader === undefined || word === null;
  if (isAbsent) {
    return null;
  }

  const lower = word.toLowerCase();
  const value = choices.get(lower);
  return value ?? reader.expectedToken({
    what: [...choices.keys()].join(", "),
    token: word
  });
}

// The scroll viewer's own property, or the attached one of a control that scrolls through its template;
// null after an error on an element that does not scroll.
function ownerPrefix({ input, member, templated }: {
  input: GroupInput;
  member: string;
  templated: ReadonlySet<string>;
}) {
  const { elementType } = input.options;
  const isOwn = elementType === null || elementType === SCROLL_VIEWER || elementType === SCROLL_VIEW;
  if (isOwn) {
    return "";
  }

  return templated.has(elementType) ? ATTACHED_OWNER : input.reading(member).error(`${member} has no WinUI meaning on <${elementType}> (scrolling belongs to a <scroll-viewer>)`);
}

function overscroll({ input, member, axis }: {
  input: GroupInput;
  member: string;
  axis: Axis;
}) {
  const isChaining = keywordOf({
    input,
    member,
    choices: CHAINING
  });
  const prefix = isChaining === null ? null : ownerPrefix({
    input,
    member,
    templated: CHAINED
  });
  const isUnset = isChaining === null || prefix === null;
  if (isUnset) {
    return [];
  }

  const isScrollView = input.options.elementType === SCROLL_VIEW;
  return [isScrollView ? setter({
    property: `${axis}ScrollChainMode`,
    value: isChaining ? "Auto" : "Never"
  }) : setter({
    property: `${prefix}Is${axis}ScrollChainingEnabled`,
    value: booleanText(isChaining)
  })];
}

function axisLock(input: GroupInput) {
  const isLocked = keywordOf({
    input,
    member: AXIS_LOCK,
    choices: AXIS_LOCKS
  });
  const prefix = isLocked === null ? null : ownerPrefix({
    input,
    member: AXIS_LOCK,
    templated: TEMPLATED
  });
  const isUnset = isLocked === null || prefix === null;
  if (isUnset) {
    return [];
  }

  const isScrollView = input.options.elementType === SCROLL_VIEW;
  return Object.values(Axis).map(axis => isScrollView ? setter({
    property: `${axis}ScrollRailMode`,
    value: isLocked ? "Enabled" : "Disabled"
  }) : setter({
    property: `${prefix}Is${axis}RailEnabled`,
    value: booleanText(isLocked)
  }));
}

// `none` takes the bars of the directions that scroll away: a direction that does not scroll stays as it is,
// since a hidden bar would let the content grow past the viewport there.
function scrollbarWidth(input: GroupInput) {
  const isShown = keywordOf({
    input,
    member: SCROLLBAR_WIDTH,
    choices: SCROLLBAR_WIDTHS
  });
  const prefix = isShown === null ? null : ownerPrefix({
    input,
    member: SCROLLBAR_WIDTH,
    templated: TEMPLATED
  });
  const isKept = isShown !== false || prefix === null;
  if (isKept) {
    return [];
  }

  function overflowOf(member: string) {
    return input.computed.get(member)?.value.trim().toLowerCase();
  }

  const isVertical = [undefined, ...SCROLLING_OVERFLOWS].includes(overflowOf("overflow-y"));
  const isHorizontal = SCROLLING_OVERFLOWS.includes(overflowOf("overflow-x") ?? "");
  const axes = [...isHorizontal ? [Axis.HORIZONTAL] : [], ...isVertical ? [Axis.VERTICAL] : []];
  return axes.map(axis => setter({
    property: `${prefix}${axis}ScrollBarVisibility`,
    value: HIDDEN_BARS
  }));
}

function overflowAnchor(input: GroupInput) {
  const isAnchored = keywordOf({
    input,
    member: OVERFLOW_ANCHOR,
    choices: ANCHORS
  });
  const isUnset = isAnchored === null;
  if (isUnset) {
    return [];
  }

  const { elementType } = input.options;
  const isScroller = elementType === SCROLL_VIEWER || elementType === SCROLL_VIEW;
  return isScroller ? Object.values(Axis).map(axis => setter({
    property: `${axis}AnchorRatio`,
    value: isAnchored ? ANCHOR_AT_START : NO_ANCHOR
  })) : [setter({
    property: "CanBeScrollAnchor",
    value: booleanText(isAnchored)
  })];
}

// Which members of the snap group the rules write, on an element whose type is known not to be a scroll viewer.
function misplacedSnap(input: GroupInput) {
  const { elementType } = input.options;
  const isPossible = elementType === null || elementType === SCROLL_VIEWER;
  const member = isPossible ? undefined : [SNAP_TYPE, SNAP_ALIGN, SNAP_STOP].find(name => input.readers.has(name));
  return member === undefined ? null : {
    member,
    message: member === SNAP_TYPE
      ? `${SNAP_TYPE} has no WinUI meaning on <${elementType}> (snap points belong to a <scroll-viewer> around a <stack-panel>)`
      : `${member} belongs to a child of the <stack-panel> in a <scroll-viewer> that has a ${SNAP_TYPE}, in the same component`
  };
}

// On a scroll viewer the build has put what its children say: WinUI aligns every snap point alike.
function snapping(input: GroupInput) {
  const misplaced = misplacedSnap(input);
  const isMisplaced = misplaced !== null;
  if (isMisplaced) {
    input.reading(misplaced.member).error(misplaced.message);
    return [];
  }

  const typeReader = input.readers.get(SNAP_TYPE);
  const alignReader = input.readers.get(SNAP_ALIGN);
  const type = typeReader === undefined ? null : parseSnapType(typeReader);
  const align = alignReader === undefined ? null : parseSnapAlign(alignReader);
  const isAlways = keywordOf({
    input,
    member: SNAP_STOP,
    choices: SNAP_STOPS
  }) === true;
  const isStrict = type?.strictness === SnapStrictness.MANDATORY;
  const kind = `${isStrict ? "Mandatory" : "Optional"}${isAlways ? "Single" : ""}`;
  return Object.values(Axis).flatMap(axis => {
    const isSnapped = type?.axes.includes(axis) === true;
    const alignment = axis === Axis.VERTICAL ? align?.block : align?.inline;
    return [
      ...type === null ? [] : [setter({
        property: `${axis}SnapPointsType`,
        value: isSnapped ? kind : "None"
      })],
      ...alignment === undefined || alignment === null ? [] : [setter({
        property: `${axis}SnapPointsAlignment`,
        value: alignment
      })]
    ];
  });
}

// One keyword for both directions, or the inline and then the block one.
function expandOverscroll({ declaration, reader }: ExpansionInput) {
  const [first = "", second = first, ...rest] = reader.words;
  const isCountValid = first !== "" && rest.length === 0;
  if (!isCountValid) {
    reader.expected("one or two of auto, contain, none");
    return [];
  }

  return OVERSCROLL_AXES.map(([property], i) => longhand({
    declaration,
    property,
    value: i === 0 ? first : second
  }));
}

/** The group of the properties a scroll viewer has a counterpart for, all of them setters of its Style. */
export function scrollerGroups() {
  return [
    ...OVERSCROLL_AXES.map(([member, axis]) => ({
      members: [member],
      lower: input => overscroll({
        input,
        member,
        axis
      })
    } satisfies PropertyGroup)),
    {
      members: [AXIS_LOCK],
      lower: axisLock
    },
    {
      members: [SCROLLBAR_WIDTH],
      lower: scrollbarWidth
    },
    {
      members: [OVERFLOW_ANCHOR],
      lower: overflowAnchor
    },
    {
      members: [SNAP_TYPE, SNAP_ALIGN, SNAP_STOP],
      lower: snapping,
      shorthands: new Map([
        [OVERSCROLL, expandOverscroll],
        ...OVERSCROLL_LOGICAL.map(([logical, physical]) => [logical, ({ declaration }: ExpansionInput) => [longhand({
          declaration,
          property: physical,
          value: declaration.value
        })]] as const)
      ])
    }
  ] satisfies PropertyGroup[];
}

/** The shorthands and logical names the build writes out as the members above. */
export const SCROLLER_SHORTHANDS = [OVERSCROLL, ...OVERSCROLL_LOGICAL.map(([logical]) => logical)];
