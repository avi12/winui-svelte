import { type PathCommand, PathCommandKind, type PathPen, type Point } from "./path-scanner.ts";
import { readArguments, Scanner } from "./path-scanner.ts";

export { type PathCommand } from "./path-scanner.ts";

const ORIGIN: Point = {
  x: 0,
  y: 0
};

function reflected({ control, around }: {
  control: Point | null;
  around: Point;
}) {
  return control === null ? around : {
    x: 2 * around.x - control.x,
    y: 2 * around.y - control.y
  };
}

// One repetition of a command: its numbers, and what they are measured from.
interface Step {
  pen: PathPen;
  values: readonly number[];
  origin: Point;
  isRelative: boolean;
}

function lineTo({ pen, values: [x = 0, y = 0], origin }: Step) {
  pen.current = {
    x: origin.x + x,
    y: origin.y + y
  };
  return {
    kind: PathCommandKind.LINE,
    ...pen.current
  } as const;
}

function moveTo(step: Step) {
  const command = lineTo(step);
  step.pen.start = step.pen.current;
  return {
    ...command,
    kind: PathCommandKind.MOVE
  } as const;
}

function horizontalTo({ pen, values: [x = 0], origin }: Step) {
  pen.current = {
    x: origin.x + x,
    y: pen.current.y
  };
  return {
    kind: PathCommandKind.LINE,
    ...pen.current
  } as const;
}

function verticalTo({ pen, values: [y = 0], isRelative }: Step) {
  pen.current = {
    x: pen.current.x,
    y: (isRelative ? pen.current.y : 0) + y
  };
  return {
    kind: PathCommandKind.LINE,
    ...pen.current
  } as const;
}

// A cubic from its first control point; the second and the end are relative to the origin.
function cubicFrom({ pen, origin, first, rest }: Pick<Step, "pen" | "origin"> & {
  first: {
    x: number;
    y: number;
  };
  rest: Step["values"];
}) {
  const [secondX = 0, secondY = 0, x = 0, y = 0] = rest;
  const second = {
    x: origin.x + secondX,
    y: origin.y + secondY
  };
  pen.cubic = second;
  pen.current = {
    x: origin.x + x,
    y: origin.y + y
  };
  return {
    kind: PathCommandKind.CUBIC,
    x1: first.x,
    y1: first.y,
    x2: second.x,
    y2: second.y,
    ...pen.current
  } as const;
}

function cubicTo({ pen, values, origin }: Step) {
  const [firstX = 0, firstY = 0, ...rest] = values;
  return cubicFrom({
    pen,
    origin,
    first: {
      x: origin.x + firstX,
      y: origin.y + firstY
    },
    rest
  });
}

function smoothCubicTo({ pen, values, origin }: Step) {
  return cubicFrom({
    pen,
    origin,
    first: reflected({
      control: pen.cubic,
      around: pen.current
    }),
    rest: values
  });
}

function quadraticTo({ pen, values, origin }: Step) {
  const [controlX = 0, controlY = 0, x = 0, y = 0] = values;
  const control = {
    x: origin.x + controlX,
    y: origin.y + controlY
  };
  pen.quadratic = control;
  pen.current = {
    x: origin.x + x,
    y: origin.y + y
  };
  return {
    kind: PathCommandKind.QUADRATIC,
    x1: control.x,
    y1: control.y,
    ...pen.current
  } as const;
}

function smoothQuadraticTo({ pen, values: [x = 0, y = 0], origin }: Step) {
  const control = reflected({
    control: pen.quadratic,
    around: pen.current
  });
  pen.quadratic = control;
  pen.current = {
    x: origin.x + x,
    y: origin.y + y
  };
  return {
    kind: PathCommandKind.QUADRATIC,
    x1: control.x,
    y1: control.y,
    ...pen.current
  } as const;
}

function arcTo({ pen, values, origin }: Step) {
  const [radiusX = 0, radiusY = 0, rotation = 0, large = 0, sweep = 0, x = 0, y = 0] = values;
  pen.current = {
    x: origin.x + x,
    y: origin.y + y
  };
  return {
    kind: PathCommandKind.ARC,
    radiusX,
    radiusY,
    rotation,
    isLarge: large === 1,
    isSweep: sweep === 1,
    ...pen.current
  } as const;
}

const DRAWERS = new Map<string, (step: Step) => PathCommand>([
  ["m", moveTo],
  ["l", lineTo],
  ["h", horizontalTo],
  ["v", verticalTo],
  ["c", cubicTo],
  ["s", smoothCubicTo],
  ["q", quadraticTo],
  ["t", smoothQuadraticTo],
  ["a", arcTo]
]);

const CUBIC_LETTERS = "cs";

const QUADRATIC_LETTERS = "qt";

function failure(reason: string) {
  return {
    isValid: false,
    reason
  } as const;
}

// What `S` and `T` may reflect: the control point of the command just drawn, when it was of their family.
function keepReflection({ pen, letter }: {
  pen: PathPen;
  letter: string;
}) {
  const isCubic = CUBIC_LETTERS.includes(letter.toLowerCase());
  const isQuadratic = QUADRATIC_LETTERS.includes(letter.toLowerCase());
  pen.cubic = isCubic ? pen.cubic : null;
  pen.quadratic = isQuadratic ? pen.quadratic : null;
}

// Draws the command the letter names with the numbers that follow, and says which letter a repeat of it takes.
function drawNext({ scanner, pen, letter }: {
  scanner: Scanner;
  pen: PathPen;
  letter: string;
}) {
  const values = readArguments({
    scanner,
    letter
  });
  const draw = DRAWERS.get(letter.toLowerCase());
  const isUnreadable = values === null || draw === undefined;
  if (isUnreadable) {
    return failure(`expected the numbers of ${letter === "" ? "a command" : letter} at position ${scanner.position}`);
  }

  const isRelative = letter === letter.toLowerCase();
  const command = draw({
    pen,
    values,
    origin: isRelative ? pen.current : ORIGIN,
    isRelative
  });
  keepReflection({
    pen,
    letter
  });
  const isMove = command.kind === PathCommandKind.MOVE;
  const repeat = isRelative ? "l" : "L";
  return {
    isValid: true,
    command,
    letter: isMove ? repeat : letter
  } as const;
}

/**
 * Reads SVG path data into absolute commands. The data must start with a move;
 * a number list after `M` is lines (as SVG says), and a repeated command may
 * drop its letter. `isValid` is false, with a `reason`, for anything else.
 */
export function parsePathData(text: string) {
  const scanner = new Scanner(text);
  const commands: PathCommand[] = [];
  const pen: PathPen = {
    current: ORIGIN,
    start: ORIGIN,
    cubic: null,
    quadratic: null
  };
  let letter = "";
  while (!scanner.isDone) {
    const next = scanner.peekCommand();
    const isNewCommand = next !== null;
    if (isNewCommand) {
      letter = scanner.take();
    }

    const isMoveMissing = commands.length === 0 && letter.toLowerCase() !== "m";
    if (isMoveMissing) {
      return failure("path data starts with a move (M)");
    }

    const isClose = letter.toLowerCase() === "z";
    if (isClose) {
      commands.push({ kind: PathCommandKind.CLOSE });
      pen.current = pen.start;
      keepReflection({
        pen,
        letter: ""
      });
      letter = "";
      continue;
    }

    const drawn = drawNext({
      scanner,
      pen,
      letter
    });
    if (!drawn.isValid) {
      return drawn;
    }

    commands.push(drawn.command);
    letter = drawn.letter;
  }

  const isEmpty = commands.length === 0;
  return isEmpty ? failure("path data is empty") : {
    isValid: true,
    commands
  } as const;
}
