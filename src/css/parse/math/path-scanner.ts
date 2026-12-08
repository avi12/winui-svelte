/** The commands of a parsed SVG path. */
export const PathCommandKind = {
  MOVE: "move",
  LINE: "line",
  CUBIC: "cubic",
  QUADRATIC: "quadratic",
  ARC: "arc",
  CLOSE: "close"
} as const;

/** The commands of a parsed SVG path. */
type PathCommandKind = (typeof PathCommandKind)[keyof typeof PathCommandKind];

// SVG path data (`M 0 0 L 10 10 C ... Z`, as `path()` and an SVG `d` write it)
// as absolute commands: relative ones are made absolute, `H` and `V` become
// lines, and `S` and `T` get the control point they reflect.

/** One drawing command, with every coordinate absolute. */
export type PathCommand =
  | {
    readonly kind: typeof PathCommandKind.MOVE;
    readonly x: number;
    readonly y: number;
  }
  | {
    readonly kind: typeof PathCommandKind.LINE;
    readonly x: number;
    readonly y: number;
  }
  | {
    readonly kind: typeof PathCommandKind.CUBIC;
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
    readonly x: number;
    readonly y: number;
  }
  | {
    readonly kind: typeof PathCommandKind.QUADRATIC;
    readonly x1: number;
    readonly y1: number;
    readonly x: number;
    readonly y: number;
  }
  | {
    readonly kind: typeof PathCommandKind.ARC;
    readonly radiusX: number;
    readonly radiusY: number;
    /** In degrees. */
    readonly rotation: number;
    readonly isLarge: boolean;
    readonly isSweep: boolean;
    readonly x: number;
    readonly y: number;
  }
  | {
    readonly kind: typeof PathCommandKind.CLOSE;
  };

/** A point of a path. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

// Where the pen is, where the figure began, and the control points `S` and `T` reflect.
/** Where a path is being drawn and what its smooth commands reflect. */
export interface Pen {
  current: Point;
  start: Point;
  cubic: Point | null;
  quadratic: Point | null;
}

const CUBIC_COUNT = 6;

const QUADRATIC_COUNT = 4;

const ARC_COUNT = 7;

const ARC_FLAG_FIRST = 3;

const ARC_FLAG_SECOND = 4;

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iuy;

const SEPARATORS = /[\s,]*/uy;

const FLAG = /[01]/uy;

const COMMAND_LETTERS = "mlhvcsqtaz";

// How many numbers one repetition of a command takes.
const ARITY = new Map([
  ["m", 2],
  ["l", 2],
  ["h", 1],
  ["v", 1],
  ["c", CUBIC_COUNT],
  ["s", QUADRATIC_COUNT],
  ["q", QUADRATIC_COUNT],
  ["t", 2],
  ["a", ARC_COUNT],
  ["z", 0]
]);

/** Reads the commands and numbers of SVG path data. */
export class Scanner {
  position = 0;
  private readonly text: string;

  constructor(text: string) {
    this.text = text;
  }

  get isDone() {
    this.match(SEPARATORS);
    return this.position >= this.text.length;
  }

  peekCommand() {
    this.match(SEPARATORS);
    const letter = this.text.charAt(this.position);
    const isCommand = letter !== "" && COMMAND_LETTERS.includes(letter.toLowerCase());
    return isCommand ? letter : null;
  }

  take() {
    return this.text.charAt(this.position++);
  }

  number() {
    this.match(SEPARATORS);
    const text = this.match(NUMBER);
    return text === null ? null : Number(text);
  }

  flag() {
    this.match(SEPARATORS);
    const text = this.match(FLAG);
    return text === null ? null : Number(text);
  }

  private match(pattern: RegExp) {
    pattern.lastIndex = this.position;
    const found = pattern.exec(this.text);
    const isMissing = found === null;
    if (isMissing) {
      return null;
    }

    this.position = pattern.lastIndex;
    return found[0];
  }
}

/** Reads the arguments of one path command. */
export function readArguments({ scanner, letter }: {
  scanner: Scanner;
  letter: string;
}) {
  const count = ARITY.get(letter.toLowerCase()) ?? 0;
  const isArc = letter.toLowerCase() === "a";
  const values: number[] = [];
  for (let iArgument = 0; iArgument < count; iArgument++) {
    const isFlag = isArc && (iArgument === ARC_FLAG_FIRST || iArgument === ARC_FLAG_SECOND);
    const value = isFlag ? scanner.flag() : scanner.number();
    const isMissing = value === null;
    if (isMissing) {
      return null;
    }

    values.push(value);
  }

  return values;
}
