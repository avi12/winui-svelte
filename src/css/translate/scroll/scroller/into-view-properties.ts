import { type ExpansionInput, type GroupInput, OUTPUT_WRITE, type PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { expandBox } from "#src/css/translate/shorthand/line-shorthands.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { parseLength } from "#src/css/parse/math/values.js";

// What CSS says of the way an element is scrolled into view, by the keyboard
// focus, by `startBringIntoView` or by `scrollIntoView`: the room left around it
// (`scroll-margin`), the room kept at the edges of its scroll viewer
// (`scroll-padding`), whether the scroll glides (`scroll-behavior`) and the
// element that is in view from the start (`scroll-initial-target`). WinUI asks
// for each with a BringIntoViewRequested event, which a window's host adjusts.

const SIDES = ["top", "right", "bottom", "left"] as const;
const LOGICAL_SIDES: readonly (readonly [string, readonly (typeof SIDES)[number][]])[] = [
  ["inline", ["left", "right"]],
  ["block", ["top", "bottom"]],
  ["inline-start", ["left"]],
  ["inline-end", ["right"]],
  ["block-start", ["top"]],
  ["block-end", ["bottom"]]
];
const MARGIN = "scroll-margin";
const PADDING = "scroll-padding";
const BEHAVIOR = "scroll-behavior";
const INITIAL_TARGET = "scroll-initial-target";
const SCROLL_VIEWER = "scroll-viewer";
const AUTO = "auto";
const NEAREST = "nearest";
const NONE = "none";
const SMOOTH = "smooth";
const SEPARATOR = ",";

/** Room around a rectangle, in px. */
export interface Edges {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** What a window does with a request to scroll something into view: the seam of the write handlers. */
export interface IntoViewHost {
  /** Leaves room around the control when it is brought into view. */
  leaveRoom(input: {
    control: object;
    edges: Edges;
  }): () => void;
  /** Keeps room at the edges of the scroll viewer for everything brought into view in it. */
  keepRoom(input: {
    scroller: object;
    edges: Edges;
  }): () => void;
  /** Says whether the scroll viewer glides to what is brought into view. */
  glide(input: {
    scroller: object;
    isSmooth: boolean;
  }): () => void;
  /** Brings the control into view once, with no motion, when it first loads. */
  showFirst(control: object): () => void;
}

const MARGIN_MEMBERS = SIDES.map(side => `${MARGIN}-${side}`);
const PADDING_MEMBERS = SIDES.map(side => `${PADDING}-${side}`);

/** The longhands this group lowers. */
export const INTO_VIEW_MEMBERS = [...MARGIN_MEMBERS, ...PADDING_MEMBERS, BEHAVIOR, INITIAL_TARGET];

const BOXES = [MARGIN, PADDING];

/** The shorthands and logical names that are written out as the members. */
export const INTO_VIEW_SHORTHANDS = BOXES.flatMap(box => [box, ...LOGICAL_SIDES.map(([logical]) => `${box}-${logical}`)]);

function edgesText({ input, members, isAutoAllowed }: {
  input: GroupInput;
  members: readonly string[];
  isAutoAllowed: boolean;
}) {
  const edges = members.map(member => {
    const reader = input.readers.get(member);
    const word = reader?.single() ?? null;
    const isUnwritten = reader === undefined || word === null;
    const isAuto = isAutoAllowed && word?.toLowerCase() === AUTO;
    if (isUnwritten || isAuto) {
      return 0;
    }

    return parseLength(word) ?? reader.expectedToken({
      what: isAutoAllowed ? "auto or a length in px" : "a length in px",
      token: word
    });
  });
  return edges.includes(null) ? null : edges.join(SEPARATOR);
}

function parseEdges(value: string) {
  const numbers = value.split(SEPARATOR).map(Number);
  const [top = 0, right = 0, bottom = 0, left = 0] = numbers;
  return {
    top,
    right,
    bottom,
    left
  } satisfies Edges;
}

// A property of the scroll viewer itself, refused on any other element.
function isOnScroller({ input, member }: {
  input: GroupInput;
  member: string;
}) {
  const { elementType } = input.options;
  const isScroller = elementType === null || elementType === SCROLL_VIEWER;
  if (!isScroller) {
    const reader = input.readers.get(member) ?? [...input.readers.values()][0];
    reader?.error(`${member} has no WinUI meaning on <${elementType}> (it belongs to the <scroll-viewer> around the content)`);
  }

  return isScroller;
}

function edgesGroup({ target, members, isOwn }: {
  target: string;
  members: readonly string[];
  /** Whether the room is around the element itself (else it is at the edges of the scroll viewer). */
  isOwn: boolean;
}) {
  return {
    members,
    lower(input) {
      const isPlaced = isOwn || isOnScroller({
        input,
        member: target
      });
      const value = isPlaced ? edgesText({
        input,
        members,
        isAutoAllowed: !isOwn
      }) : null;
      return value === null ? [] : [{
        kind: OUTPUT_WRITE,
        target,
        value
      } as const];
    }
  } satisfies PropertyGroup;
}

function behavior(input: GroupInput) {
  const reader = input.reading(BEHAVIOR);
  const isPlaced = isOnScroller({
    input,
    member: BEHAVIOR
  });
  const value = reader.keyword({
    token: reader.declaration.value.trim(),
    choices: new Map([[AUTO, AUTO], [SMOOTH, SMOOTH]])
  });
  return isPlaced && value !== null ? [{
    kind: OUTPUT_WRITE,
    target: BEHAVIOR,
    value
  } as const] : [];
}

function initialTarget(input: GroupInput) {
  const reader = input.reading(INITIAL_TARGET);
  const value = reader.keyword({
    token: reader.declaration.value.trim(),
    choices: new Map([[NONE, NONE], [NEAREST, NEAREST]])
  });
  return value === NEAREST ? [{
    kind: OUTPUT_WRITE,
    target: INITIAL_TARGET,
    value
  } as const] : [];
}

function logicalExpansion({ box, sides }: {
  box: string;
  sides: readonly string[];
}) {
  return ({ declaration, reader }: ExpansionInput) => {
    const { words } = reader;
    const isCountValid = words.length >= 1 && words.length <= sides.length;
    if (!isCountValid) {
      reader.expected(sides.length === 1 ? "one value" : "one or two values");
      return [];
    }

    return sides.map((side, i) => longhand({
      declaration,
      property: `${box}-${side}`,
      value: words[i] ?? words[0] ?? ""
    }));
  };
}

const shorthands = new Map(BOXES.flatMap(box => [
  [box, ({ declaration, reader }: ExpansionInput) => expandBox({
    declaration,
    names: SIDES,
    reader,
    template: name => `${box}-${name}`
  })] as const,
  ...LOGICAL_SIDES.map(([logical, sides]) => [`${box}-${logical}`, logicalExpansion({
    box,
    sides
  })] as const)
]));

/** The group of the properties that say how an element is scrolled into view. `host` is a window's; the build needs none. */
export function intoViewGroups(host?: IntoViewHost) {
  return [
    {
      ...edgesGroup({
        target: MARGIN,
        members: MARGIN_MEMBERS,
        isOwn: true
      }),
      shorthands,
      writes: {
        [MARGIN]: ({ control, value }) => host?.leaveRoom({
          control,
          edges: parseEdges(value)
        }) ?? null,
        [PADDING]: ({ control, value }) => host?.keepRoom({
          scroller: control,
          edges: parseEdges(value)
        }) ?? null,
        [BEHAVIOR]: ({ control, value }) => host?.glide({
          scroller: control,
          isSmooth: value === SMOOTH
        }) ?? null,
        [INITIAL_TARGET]: ({ control }) => host?.showFirst(control) ?? null
      }
    },
    edgesGroup({
      target: PADDING,
      members: PADDING_MEMBERS,
      isOwn: false
    }),
    {
      members: [BEHAVIOR],
      lower: behavior
    },
    {
      members: [INITIAL_TARGET],
      lower: initialTarget
    }
  ] satisfies PropertyGroup[];
}
