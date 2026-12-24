import { lengthsOf, plus } from "./clip-length.ts";
import type { Place } from "./clip-length.ts";
import type { ShapeCommand } from "./shape-schema.ts";
import { coordinateAlong } from "./position.ts";
import { curved } from "./shape-curves.ts";
import { between, COORDINATES, FREE, targetOf, WORD_BY, WORD_OF, WORD_TO } from "./shape-pen.ts";
import type { Pen, Step } from "./shape-pen.ts";
import { parseDegrees } from "#src/css/parse/math/angles.js";
import { PathCommandKind } from "#src/css/parse/math/path-scanner.js";
import { splitWords } from "#src/css/parse/syntax/split.js";

// `shape()`: a path whose commands are words and whose coordinates may be
// shares of the box. Every command is made absolute as it is read, so a window
// has only to multiply the shares by the size.

const ARC_WORDS = new Set(["cw", "ccw", "large", "small", "rotate"]);
const CLOCKWISE = "cw";
const LARGE = "large";
const ROTATE = "rotate";

function straight({ kind, words, pen }: {
  kind: typeof PathCommandKind.MOVE | typeof PathCommandKind.LINE;
  words: readonly string[];
  pen: Pen;
}) {
  const target = targetOf({
    words,
    pen
  });
  const isUnreadable = target === null;
  if (isUnreadable) {
    return null;
  }

  const isMove = kind === PathCommandKind.MOVE;
  return {
    command: {
      kind,
      ...target.end
    },
    pen: {
      ...FREE,
      current: target.end,
      start: isMove ? target.end : pen.start
    }
  } satisfies Step;
}

function alongAxis({ isHorizontal, words, pen }: {
  isHorizontal: boolean;
  words: readonly string[];
  pen: Pen;
}) {
  const [direction = "", word = "", ...rest] = words;
  const isRelative = direction.toLowerCase() === WORD_BY;
  const isDirected = isRelative || direction.toLowerCase() === WORD_TO;
  const written = isRelative ? lengthsOf([word])?.[0] ?? null : coordinateAlong({
    word,
    isHorizontal
  });
  const isUnreadable = !isDirected || written === null || rest.length > 0;
  if (isUnreadable) {
    return null;
  }

  const from = isHorizontal ? pen.current.x : pen.current.y;
  const along = isRelative ? plus({
    first: from,
    second: written
  }) : written;
  const end = {
    x: isHorizontal ? along : pen.current.x,
    y: isHorizontal ? pen.current.y : along
  } satisfies Place;
  return {
    command: {
      kind: PathCommandKind.LINE,
      ...end
    },
    pen: {
      ...pen,
      ...FREE,
      current: end
    }
  } satisfies Step;
}

// `arc to x y of rx [ry] [cw | ccw] [large | small] [rotate angle]`.
function arced({ words, pen }: {
  words: readonly string[];
  pen: Pen;
}) {
  const target = targetOf({
    words,
    pen
  });
  const radii = lengthsOf(
                  between({
    words,
    after: WORD_OF,
    stops: [...ARC_WORDS]
  }) ?? []
                );
  const [radiusX, radiusY = null] = radii ?? [];
  const iOf = words.findIndex(word => word.toLowerCase() === WORD_OF);
  const options = words.slice(iOf + 1 + (radii?.length ?? 0)).map(word => word.toLowerCase());
  const iRotate = options.indexOf(ROTATE);
  const hasRotation = iRotate >= 0;
  const rotation = hasRotation ? parseDegrees(options[iRotate + 1] ?? "") : 0;
  const keywords = options.filter((_word, iWord) => !hasRotation || iWord !== iRotate + 1);
  const isEveryWordKnown = keywords.every(word => ARC_WORDS.has(word));
  const isUnreadable = target === null || radiusX === undefined || (radii?.length ?? 0) > COORDINATES || rotation === null || !isEveryWordKnown;
  if (isUnreadable) {
    return null;
  }

  return {
    command: {
      kind: PathCommandKind.ARC,
      radiusX,
      radiusY,
      rotation,
      isLarge: keywords.includes(LARGE),
      isSweep: keywords.includes(CLOCKWISE),
      ...target.end
    },
    pen: {
      ...pen,
      ...FREE,
      current: target.end
    }
  } satisfies Step;
}

function closed(pen: Pen) {
  return {
    command: {
       kind: PathCommandKind.CLOSE 
    },
    pen: {
      ...FREE,
      current: pen.start,
      start: pen.start
    }
  } satisfies Step;
}

const READERS = new Map<string, (input: {
  words: readonly string[];
  pen: Pen;
}) => Step | null>([
  ["move", input => straight({
    ...input,
    kind: PathCommandKind.MOVE
  })],
  ["line", input => straight({
    ...input,
    kind: PathCommandKind.LINE
  })],
  ["hline", input => alongAxis({
    ...input,
    isHorizontal: true
  })],
  ["vline", input => alongAxis({
    ...input,
    isHorizontal: false
  })],
  ["curve", input => curved({
    ...input,
    isSmooth: false
  })],
  ["smooth", input => curved({
    ...input,
    isSmooth: true
  })],
  ["arc", arced],
  ["close", ({ words, pen }) => words.length === 0 ? closed(pen) : null]
]);

/** The commands of a `shape()` from its start (`from 0 0`) and its commands; `reason` for one that is not read. */
export function shapeCommandsOf({ start, texts }: {
  start: Place;
  texts: readonly string[];
}) {
  const commands: ShapeCommand[] = [{
    kind: PathCommandKind.MOVE,
    ...start
  }];
  let pen: Pen = {
    ...FREE,
    current: start,
    start
  };
  for (const text of texts) {
    const [name = "", ...words] = splitWords(text);
    const step = READERS.get(name.toLowerCase())?.({
      words,
      pen
    }) ?? null;
    const isUnreadable = step === null;
    if (isUnreadable) {
      return {
        isValid: false,
        reason: `shape(): expected a command (move, line, hline, vline, curve, smooth, arc or close, each with to or by), found "${text}"`
      } as const;
    }

    commands.push(step.command);
    ({ pen } = step);
  }

  return {
    isValid: true,
    commands
  } as const;
}
