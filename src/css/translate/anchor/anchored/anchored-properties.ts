import { splitWords } from "#src/css/parse/math/values.js";
import { OUTPUT_WRITE } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, Output, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { ANCHOR_WORD } from "#src/css/translate/anchor/anchor-word.js";
import type { Rule } from "#src/css/translate/types.js";
import { BOX_MEMBERS, readBox, TryOrder, Visibility, writeBox } from "./anchored-box.ts";
import type { AnchoredBox } from "./anchored-box.ts";
import { ANCHOR_CENTER, isPlacedByAnchor } from "./placed-by-anchor.ts";

// CSS anchor positioning: an absolute element placed by the edges of another
// one. Apart from the position group, which places by a canvas's own edges and
// leaves an element that has any of this alone.

const ANCHOR_NAME = "anchor-name";
const ANCHOR_SCOPE = "anchor-scope";
const POSITION = "position";
const POSITION_AREA = "position-area";
const POSITION_ANCHOR = "position-anchor";
const FALLBACKS = "position-try-fallbacks";
const TRY_ORDER = "position-try-order";
const VISIBILITY = "position-visibility";
const FIXED = "fixed";
const ABSOLUTE: ReadonlySet<string> = new Set(["absolute", FIXED]);
const NONE = "none";
const ALL = "all";
const NAME = /^--[\w-]+$/u;
const UNANCHORED: ReadonlySet<string> = new Set(["none", "normal"]);
const NAME_SEPARATOR = " ";
const NAMES_TARGET = "anchor-name";
const SCOPE_TARGET = "anchor-scope";
const ANCHORED_TARGET = "anchored";
const ORDERS: readonly string[] = Object.values(TryOrder);
const VISIBILITIES: readonly string[] = Object.values(Visibility);

/** The members only an element placed by an anchor has, or the anchor itself. */
const ANCHORED_MEMBERS = [
  ANCHOR_NAME,
  ANCHOR_SCOPE,
  POSITION_ANCHOR,
  POSITION_AREA,
  FALLBACKS,
  TRY_ORDER,
  VISIBILITY
];

/** What a window does for anchors: the seam of the write handlers, so they run under `node --test`. */
export interface AnchoredHost {
  /** Makes the control an anchor under these names. */
  name(input: {
    control: object;
    names: readonly string[];
  }): () => void;
  /** Keeps these names to what is inside the control. */
  scope(input: {
    control: object;
    names: readonly string[];
  }): () => void;
  /** Places the control by its anchors. */
  place(input: {
    control: object;
    box: AnchoredBox;
  }): () => void;
}

function lowerNames({ member, target, extra }: {
  member: string;
  target: string;
  /** Words that are no name but say something of all of them. */
  extra: readonly string[];
}) {
  return (input: GroupInput) => {
    const reader = input.reading(member);
    const names = splitWords(reader.declaration.value.replaceAll(",", NAME_SEPARATOR));
    const isNone = names.length === 1 && names[0]?.toLowerCase() === NONE;
    if (isNone) {
      return [];
    }

    const isReadable = names.length > 0 && names.every(name => NAME.test(name) || extra.includes(name));
    if (!isReadable) {
      reader.expected(`${[NONE, ...extra].join(", ")} or names that start with --, such as --menu`);
      return [];
    }

    return [{
      kind: OUTPUT_WRITE,
      target,
      value: names.join(NAME_SEPARATOR)
    } satisfies Output];
  };
}

function wordOf({ input, member, known }: {
  input: GroupInput;
  member: string;
  known: readonly string[];
}) {
  const reader = input.readers.get(member);
  const word = reader?.declaration.value.toLowerCase() ?? "";
  const isKnown = reader === undefined || known.includes(word);
  if (!isKnown) {
    reader.expected(`one of ${known.join(", ")}`);
  }

  return word;
}

function lowerBox(input: GroupInput) {
  const { computed } = input;
  const order = wordOf({
    input,
    member: TRY_ORDER,
    known: ORDERS
  });
  const visibility = wordOf({
    input,
    member: VISIBILITY,
    known: VISIBILITIES
  });
  const anchor = input.readers.get(POSITION_ANCHOR);
  const isNamed = NAME.test(anchor?.declaration.value ?? "");
  const isReadable = anchor === undefined || isNamed || UNANCHORED.has(anchor.declaration.value.toLowerCase());
  if (!isReadable) {
    anchor.expected("the name of an anchor, such as --menu");
    return [];
  }

  const position = computed.get(POSITION)?.value.toLowerCase();
  const isPlaced = isPlacedByAnchor(computed);
  const isAbsolute = position !== undefined && ABSOLUTE.has(position);
  const isReady = isPlaced && isAbsolute;
  if (!isReady) {
    const area = input.readers.get(POSITION_AREA);
    const isIgnored = isPlaced && position !== undefined;
    if (isIgnored) {
      area?.warn("position-area places an absolute element only: add position: absolute");
    }

    return [];
  }

  return [{
    kind: OUTPUT_WRITE,
    target: ANCHORED_TARGET,
    value: writeBox({
      values: new Map(BOX_MEMBERS.flatMap(member => {
        const value = computed.get(member)?.value;
        const isUnsaid = value === undefined || (member === POSITION_ANCHOR && !isNamed);
        return isUnsaid ? [] : [[member, value] as const];
      })),
      fallbacks: computed.get(FALLBACKS)?.value ?? "",
      order,
      visibility,
      isFixed: position === FIXED
    })
  } satisfies Output];
}

/** The groups of an anchor and of what is placed by one; `host` is the window's, which the build has none of. */
export function anchoredGroups(host?: AnchoredHost) {
  return [
    {
      members: [ANCHOR_NAME],
      lower: lowerNames({
        member: ANCHOR_NAME,
        target: NAMES_TARGET,
        extra: []
      }),
      writes: {
        [NAMES_TARGET]: ({ control, value }) => host?.name({
          control,
          names: value.split(NAME_SEPARATOR)
        }) ?? null
      }
    },
    {
      members: [ANCHOR_SCOPE],
      lower: lowerNames({
        member: ANCHOR_SCOPE,
        target: SCOPE_TARGET,
        extra: [ALL]
      }),
      writes: {
        [SCOPE_TARGET]: ({ control, value }) => host?.scope({
          control,
          names: value.split(NAME_SEPARATOR)
        }) ?? null
      }
    },
    {
      // A window keeps a group by its first member, and `position` is the position group's
      members: [POSITION_ANCHOR, POSITION, POSITION_AREA, FALLBACKS, TRY_ORDER, VISIBILITY],
      lower: lowerBox,
      writes: {
        [ANCHORED_TARGET]: ({ control, value }) => host?.place({
          control,
          box: readBox(value)
        }) ?? null
      }
    }
  ] satisfies PropertyGroup[];
}

/** Whether a rule names an anchor or places an element by one. */
export function usesAnchors(rule: Rule) {
  return rule.declarations.some(({ property, value }) => (
    ANCHORED_MEMBERS.includes(property) || value.startsWith(ANCHOR_WORD) || value === ANCHOR_CENTER
  ));
}
