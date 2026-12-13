import { enumMap, OUTPUT_WRITE } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";

// `cursor`: the pointer shape over an element, as the ProtectedCursor of its
// UIElement (an InputSystemCursor, or for the drag cursors an
// InputDesktopResourceCursor). A WinUI element has no public Cursor property;
// the protected one is reached through IUIElementProtected.

const CURSOR = "cursor";
const CURSOR_TARGET = "cursor";

/**
 * The cursors Windows shows while a drag carries a drop (OLE's `DoDragDrop`),
 * which no `InputSystemCursorShape` has: the arrow with a plus, and the arrow
 * with a shortcut mark.
 */
export const DragCursor = {
  COPY: "DragCopy",
  LINK: "DragLink"
} as const;

/** What a window does to an element's pointer shape: the seam of the write handler, so it runs under `node --test`. */
export interface CursorHost {
  /** Shows the shape (an `InputSystemCursorShape` name or a `DragCursor`) over the control, or the default for null. */
  setCursor(input: {
    control: object;
    shape: string | null;
  }): void;
}

/**
 * The cursors only WinUI has: the `InputSystemCursorShape` members no CSS keyword names, each written as the
 * vendor keyword `-winui-` and the member in kebab-case (`-winui-up-arrow`), the convention of `-winui-based-on`.
 * A test holds this list to the metadata, so a member the platform adds cannot go unreachable from CSS.
 */
export const WINUI_ONLY_CURSORS = ["UpArrow", "AppStarting", "Pin", "Person"] as const;

const VENDOR_PREFIX = "-winui-";
const WORD_START = /(?<=[a-z])(?=[A-Z])/gu;

/** The CSS keyword of a WinUI-only cursor: `UpArrow` is `-winui-up-arrow`. */
export function vendorCursorKeyword(member: string) {
  return `${VENDOR_PREFIX}${member.replaceAll(WORD_START, "-").toLowerCase()}`;
}

function vendorCursorEntries() {
  return WINUI_ONLY_CURSORS.map(member => [vendorCursorKeyword(member), member] satisfies [string, string]);
}

// The keywords browsers once took only with their prefix (`-webkit-grab`), which old stylesheets still write
const BROWSER_PREFIXES = ["-webkit-", "-moz-"] as const;
const PREFIXED_CURSORS = ["grab", "grabbing", "zoom-in", "zoom-out"] as const;

// The browser-prefixed spellings of a cursor keyword, each shown as its unprefixed twin
const PREFIXED_CURSOR_ALIASES: ReadonlyMap<string, string> = new Map(BROWSER_PREFIXES.flatMap(prefix =>
  PREFIXED_CURSORS.map(keyword => [`${prefix}${keyword}`, keyword] satisfies [string, string])
));

// The standard keywords and the shape WinUI shows for each
const WEB_CURSORS: [string, string][] = [
  ["auto", "Arrow"],
  ["default", "Arrow"],
  ["context-menu", "Arrow"],
  ["pointer", "Hand"],
  ["grab", "Hand"],
  ["grabbing", "Hand"],
  ["text", "IBeam"],
  ["vertical-text", "IBeam"],
  ["wait", "Wait"],
  ["progress", "Wait"],
  ["help", "Help"],
  ["copy", DragCursor.COPY],
  ["alias", DragCursor.LINK],
  ["not-allowed", "UniversalNo"],
  ["no-drop", "UniversalNo"],
  ["crosshair", "Cross"],
  ["cell", "Cross"],
  ["move", "SizeAll"],
  ["all-scroll", "SizeAll"],
  ["n-resize", "SizeNorthSouth"],
  ["s-resize", "SizeNorthSouth"],
  ["ns-resize", "SizeNorthSouth"],
  ["row-resize", "SizeNorthSouth"],
  ["e-resize", "SizeWestEast"],
  ["w-resize", "SizeWestEast"],
  ["ew-resize", "SizeWestEast"],
  ["col-resize", "SizeWestEast"],
  ["ne-resize", "SizeNortheastSouthwest"],
  ["sw-resize", "SizeNortheastSouthwest"],
  ["nesw-resize", "SizeNortheastSouthwest"],
  ["nw-resize", "SizeNorthwestSoutheast"],
  ["se-resize", "SizeNorthwestSoutheast"],
  ["nwse-resize", "SizeNorthwestSoutheast"]
];

// The CSS keywords no WinUI cursor shows: writing one is an error
const UNSHOWN_CURSORS = ["none", "zoom-in", "zoom-out"] as const;

/**
 * The `cursor` keywords CSS has and WinUI cannot show, each with the standard keyword it spells (a prefixed
 * `-webkit-zoom-in` spells `zoom-in`), so an editor can still draw what the web shows and say WinUI lacks it.
 */
export function cursorsWinuiLacks() {
  const prefixed = [...PREFIXED_CURSOR_ALIASES].filter(([, keyword]) => UNSHOWN_CURSORS.some(unshown => unshown === keyword));
  return new Map([...UNSHOWN_CURSORS.map(keyword => [keyword, keyword] satisfies [string, string]), ...prefixed]);
}

// A prefixed spelling takes the shape of its twin, so no shape is written twice
function prefixedEntries() {
  const shapes = new Map(WEB_CURSORS);
  return [...PREFIXED_CURSOR_ALIASES].flatMap(([prefixed, keyword]) => {
    const shape = shapes.get(keyword);
    return shape === undefined ? [] : [[prefixed, shape] satisfies [string, string]];
  });
}

/** The `cursor` keywords, as the InputSystemCursorShape (or the `DragCursor`) WinUI shows for each. */
export const CURSOR_SHAPES = enumMap([...WEB_CURSORS, ...vendorCursorEntries(), ...prefixedEntries()]);

// A `url(...)` image has no WinUI counterpart, nor have the keywords left out of
// CURSOR_SHAPES (`none`, `zoom-in`, `zoom-out` and their `-webkit-`/`-moz-` spellings): they are errors.
function lowerCursor(input: GroupInput) {
  const reader = input.reading(CURSOR);
  const word = reader.single();
  const isWordMissing = word === null;
  if (isWordMissing) {
    return [];
  }

  const shape = reader.keyword({
    token: word,
    choices: CURSOR_SHAPES
  });
  return shape === null ? [] : [{
    kind: OUTPUT_WRITE,
    target: CURSOR_TARGET,
    value: shape
  } as const];
}

/** The members the cursor group is lowered from. */
export const CURSOR_MEMBERS = [CURSOR];

/**
 * The property group of `cursor`. `host` is what shows the shape: the window's
 * is `winui-svelte/css/cursor`'s; the build needs none.
 */
export function cursorGroups(host?: CursorHost) {
  return [{
    members: CURSOR_MEMBERS,
    lower: lowerCursor,
    writes: {
      [CURSOR_TARGET]({ control, value }) {
        const isHostMissing = host === undefined;
        if (isHostMissing) {
          return null;
        }

        host.setCursor({
          control,
          shape: value
        });
        return () => host.setCursor({
          control,
          shape: null
        });
      }
    }
  }] satisfies PropertyGroup[];
}
