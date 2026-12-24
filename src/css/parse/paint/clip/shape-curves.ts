import type { Place } from "./clip-length.ts";
import { positionOf } from "./position.ts";
import { between, COORDINATES, pairOf, reflected, sum, targetOf, WORD_WITH } from "./shape-pen.ts";
import type { Pen, Step, Target } from "./shape-pen.ts";
import { PathCommandKind } from "#src/css/parse/math/path-scanner.js";
import { splitSlash, splitWords } from "#src/css/parse/syntax/split.js";

// The `curve` and `smooth` commands of a `shape()`, with their control points.

const MAX_CONTROLS = 2;
const RELATIVE_WORDS = 4;
const FROM = "from";

// A control point: a position for `to`, a distance from the start for `by`, or `<x> <y> from start | end | origin`.
function controlOf({ words, pen, target }: {
  words: readonly string[];
  pen: Pen;
  target: Target;
}) {
  const [, , from = "", origin = ""] = words;
  const isAnchored = words.length === RELATIVE_WORDS && from.toLowerCase() === FROM;
  const isPlainPosition = !isAnchored && !target.isRelative;
  if (isPlainPosition) {
    return positionOf(words);
  }

  const offset = pairOf(isAnchored ? words.slice(0, COORDINATES) : words);
  const isUnreadable = offset === null;
  if (isUnreadable) {
    return null;
  }

  const origins = new Map<string, Place | null>([
    ["start", pen.current],
    ["end", target.end],
    ["origin", null]
  ]);
  const name = isAnchored ? origin.toLowerCase() : "start";
  const base = origins.get(name);
  const isUnknown = base === undefined;
  if (isUnknown) {
    return null;
  }

  return base === null ? offset : sum({
    first: base,
    second: offset
  });
}

function controlsOf({ words, pen, target }: {
  words: readonly string[];
  pen: Pen;
  target: Target;
}) {
  const written = between({
    words,
    after: WORD_WITH,
    stops: []
  });
  const texts = written === null ? [] : splitSlash(written.join(" "));
  return texts.map(text => controlOf({
    words: splitWords(text),
    pen,
    target
  }));
}

function cubicStep({ first, second, end, pen }: {
  first: Place;
  second: Place;
  end: Place;
  pen: Pen;
}) {
  return {
    command: {
      kind: PathCommandKind.CUBIC,
      x1: first.x,
      y1: first.y,
      x2: second.x,
      y2: second.y,
      ...end
    },
    pen: {
      ...pen,
      current: end,
      cubic: second,
      quadratic: null
    }
  } satisfies Step;
}

function quadraticStep({ control, end, pen }: {
  control: Place;
  end: Place;
  pen: Pen;
}) {
  return {
    command: {
      kind: PathCommandKind.QUADRATIC,
      x1: control.x,
      y1: control.y,
      ...end
    },
    pen: {
      ...pen,
      current: end,
      cubic: null,
      quadratic: control
    }
  } satisfies Step;
}

/** `curve`: one control point is a quadratic curve, two a cubic one. `smooth` reflects the one it leaves out. */
export function curved({ words, pen, isSmooth }: {
  words: readonly string[];
  pen: Pen;
  isSmooth: boolean;
}) {
  const target = targetOf({
    words,
    pen
  });
  const isTargetMissing = target === null;
  if (isTargetMissing) {
    return null;
  }

  const controls = controlsOf({
    words,
    pen,
    target
  });
  const [first = null, second = null] = controls;
  const { end } = target;
  const isPlainSmooth = isSmooth && controls.length === 0;
  if (isPlainSmooth) {
    return quadraticStep({
      control: reflected({
        control: pen.quadratic,
        around: pen.current
      }),
      end,
      pen
    });
  }

  const isUnreadable = first === null || controls.length > MAX_CONTROLS || controls.includes(null);
  if (isUnreadable) {
    return null;
  }

  if (isSmooth) {
    return second === null ? cubicStep({
      first: reflected({
        control: pen.cubic,
        around: pen.current
      }),
      second: first,
      end,
      pen
    }) : null;
  }

  return second === null ? quadraticStep({
    control: first,
    end,
    pen
  }) : cubicStep({
    first,
    second,
    end,
    pen
  });
}
