import { enumMap, OUTPUT_WRITE } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { parseNumber, splitCommas, splitWords } from "#src/css/parse/math/values.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import { z } from "zod";

// `cursor`: the pointer shape over an element, as the ProtectedCursor of its
// UIElement (an InputSystemCursor, for the drag cursors an
// InputDesktopResourceCursor, and for a file or a drawn one Windows' own HCURSOR). A WinUI element has no public Cursor property;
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

/** The cursors Windows has none of, which are drawn: an empty one, and the magnifiers. */
export const DrawnCursor = {
  NONE: "None",
  ZOOM_IN: "ZoomIn",
  ZOOM_OUT: "ZoomOut"
} as const;

/** One image of a `cursor` list: a .cur or .ani file, and the point of it that points where the author moved it. */
export interface CursorImage {
  readonly file: string;
  readonly hotspot: {
    readonly x: number;
    readonly y: number;
  } | null;
}

const CURSOR_LIST = z.object({
  images: z.array(
            z.object({
    file: z.string(),
    hotspot: z.object({
      x: z.number(),
      y: z.number()
    }).nullable()
  })
          ),
  shape: z.string()
});

/** What a window does to an element's pointer shape: the seam of the write handler, so it runs under `node --test`. */
export interface CursorHost {
  /**
   * Shows the first of the images that loads over the control, else the shape (an `InputSystemCursorShape` name, a
   * `DragCursor` or a `DrawnCursor`), or the default for null.
   */
  setCursor(input: {
    control: object;
    images: readonly CursorImage[];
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
  ["nwse-resize", "SizeNorthwestSoutheast"],
  ["none", DrawnCursor.NONE],
  ["zoom-in", DrawnCursor.ZOOM_IN],
  ["zoom-out", DrawnCursor.ZOOM_OUT]
];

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

const URL_IMAGE = /^url\(\s*(["']?)(.*?)\1\s*\)$/isu;
const CURSOR_FILE = /\.(?:cur|ani)$/iu;
const REMOTE = /^(?:https?|data|blob):/iu;
const HOTSPOT_WORDS = 3;

// `url("a.cur") 4 4`: the file, and the hot spot when the author moves it.
function imageOf({ text, reader }: {
  text: string;
  reader: Reader;
}) {
  const [urlWord = "", ...places] = splitWords(text);
  const file = URL_IMAGE.exec(urlWord)?.[2];
  const [x = null, y = null] = places.map(place => parseNumber(place));
  const hasHotspot = places.length === HOTSPOT_WORDS - 1 && x !== null && y !== null;
  const isUnreadable = file === undefined || places.length > 0 && !hasHotspot;
  if (isUnreadable) {
    return reader.expected("images such as url(\"a.cur\") or url(\"a.cur\") 4 4, then a keyword");
  }

  const isFile = CURSOR_FILE.test(file) && !REMOTE.test(file);
  return isFile ? {
    file,
    hotspot: hasHotspot ? {
      x,
      y
    } : null
  } satisfies CursorImage : reader.error(`${CURSOR}: ${urlWord} is not a cursor Windows loads; name a .cur or .ani file on this computer`);
}

function cursorWrite(value: string) {
  return [{
    kind: OUTPUT_WRITE,
    target: CURSOR_TARGET,
    value
  } as const];
}

// A list of images ends with the keyword that shows while none of them loads.
function lowerCursor(input: GroupInput) {
  const reader = input.reading(CURSOR);
  const parts = splitCommas(reader.declaration.value);
  const keyword = parts.at(-1) ?? "";
  const isImageLast = URL_IMAGE.test(splitWords(keyword)[0] ?? "");
  if (isImageLast) {
    reader.expected("a keyword after the last url(), such as auto, to show where the file does not load");
    return [];
  }

  const shape = reader.keyword({
    token: keyword,
    choices: CURSOR_SHAPES
  });
  const images = parts.slice(0, -1).map(text => imageOf({
    text,
    reader
  }));
  const isRefused = shape === null || images.includes(null);
  if (isRefused) {
    return [];
  }

  const isPlain = images.length === 0;
  return cursorWrite(
           isPlain ? shape : JSON.stringify({
    images,
    shape
  })
         );
}

// A write is a shape's name, or the JSON of images with the shape after them.
function readCursor(value: string) {
  const isList = value.startsWith("{");
  return isList ? CURSOR_LIST.parse(JSON.parse(value)) : {
    images: [],
    shape: value
  };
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
          ...readCursor(value)
        });
        return () => host.setCursor({
          control,
          images: [],
          shape: null
        });
      }
    }
  }] satisfies PropertyGroup[];
}
