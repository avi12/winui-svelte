import { OFFSET, OffsetMember } from "./offset-members.ts";
import { placeWords, routeText } from "./route-text.ts";
import { positionOf } from "#src/css/parse/paint/clip/position.js";
import { parseLength, parsePercent, splitSlash, splitWords } from "#src/css/parse/math/values.js";
import { parsePosition } from "#src/css/translate/transform/transform-origin-properties.js";
import type { Expansion, ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";

// The motion path properties read at build time: `offset-path` and the places
// become short texts the window's group walks (route.ts), and `offset` its
// longhands. The window never reads a path or a shape.

const NONE = "none";
const AUTO = "auto";
const NORMAL = "normal";
const SEPARATOR = " ";
const PATH_WORD = /^(?:none$|[a-z]+\()/iu;

function pathDeclarations({ declaration, reader }: ExpansionInput) {
  const value = declaration.value.trim();
  const isNone = value.toLowerCase() === NONE;
  const route = isNone ? {
    isValid: true,
    text: NONE
  } as const : routeText(value);
  if (!route.isValid) {
    reader.error(`${OffsetMember.PATH}: ${route.reason}`);
    return [];
  }

  return [longhand({
    declaration,
    property: OffsetMember.PATH,
    value: route.text
  })];
}

// A keyword stays, a place becomes its two coordinates.
function placeDeclarations({ property, keywords }: {
  property: string;
  keywords: readonly string[];
}) {
  return ({ declaration, reader }: ExpansionInput) => {
    const value = declaration.value.trim().toLowerCase();
    const isKeyword = keywords.includes(value);
    const place = isKeyword ? null : positionOf(splitWords(value));
    const isUnreadable = !isKeyword && place === null;
    if (isUnreadable) {
      reader.expected(`${keywords.join(", ")} or a place (left, center, 25%, 12px...)`);
      return [];
    }

    return [longhand({
      declaration,
      property,
      value: place === null ? value : placeWords(place).join(SEPARATOR)
    })];
  };
}

// The anchor is a point of the element itself, spelled as transform-origin's is.
function expandAnchor({ declaration, reader }: ExpansionInput) {
  const value = declaration.value.trim();
  const isAuto = value.toLowerCase() === AUTO;
  const point = isAuto ? AUTO : parsePosition(splitWords(value));
  const isUnreadable = point === null;
  if (isUnreadable) {
    reader.expected("auto or a place (left, center, 25%, 12px...)");
    return [];
  }

  return [longhand({
    declaration,
    property: OffsetMember.ANCHOR,
    value: point
  })];
}

const expandPosition = placeDeclarations({
  property: OffsetMember.POSITION,
  keywords: [NORMAL, AUTO]
});

function isDistance(word: string) {
  return parseLength(word) !== null || parsePercent(word) !== null;
}

// `<position>? [ <path> [ <distance> || <rotate> ]? ]? [ / <anchor> ]?`
function expandOffset({ declaration, reader }: ExpansionInput) {
  const [main = "", anchor = AUTO, ...rest] = splitSlash(declaration.value);
  const words = splitWords(main);
  const iPath = words.findIndex(word => PATH_WORD.test(word));
  const hasPath = iPath >= 0;
  const position = (hasPath ? words.slice(0, iPath) : words).join(SEPARATOR);
  const after = hasPath ? words.slice(iPath + 1) : [];
  const distance = after.find(isDistance);
  const rotate = after.filter(word => word !== distance).join(SEPARATOR);
  const isReadable = rest.length === 0 && words.length > 0;
  if (!isReadable) {
    reader.expected("a position, a path with a distance and a rotation, and an anchor after / (path(\"M0 0H100\") 50% auto / center)");
    return [];
  }

  function part({ property, value }: {
    property: string;
    value: string;
  }) {
    return longhand({
      declaration,
      property,
      value
    });
  }

  return [
    ...expandPosition({
      declaration: part({
        property: OffsetMember.POSITION,
        value: position || NORMAL
      }),
      reader
    }),
    ...pathDeclarations({
      declaration: part({
        property: OffsetMember.PATH,
        value: words[iPath] ?? NONE
      }),
      reader
    }),
    part({
      property: OffsetMember.DISTANCE,
      value: distance ?? "0"
    }),
    part({
      property: OffsetMember.ROTATE,
      value: rotate || AUTO
    }),
    ...expandAnchor({
      declaration: part({
        property: OffsetMember.ANCHOR,
        value: anchor.trim() || AUTO
      }),
      reader
    })
  ];
}

/** What the build writes the motion path properties out as. */
const offsetExpansions = new Map<string, Expansion>([
  [OFFSET, expandOffset],
  [OffsetMember.PATH, pathDeclarations],
  [OffsetMember.ANCHOR, expandAnchor],
  [OffsetMember.POSITION, expandPosition]
]);

/** The build's group of the motion path: the window's never reads a path. */
export function offsetBuildGroups() {
  return [{
    members: [],
    lower: () => [],
    shorthands: offsetExpansions
  }];
}
