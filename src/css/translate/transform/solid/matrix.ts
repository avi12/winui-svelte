// The 4 by 4 matrices a 3D transform list comes down to, as Composition reads
// them: 16 numbers row by row (m11, m12...), a point being a row that is
// multiplied from the left, so a translation is in the last row. CSS's
// `matrix3d()` lists its numbers in this very order.

/** Sixteen numbers, `m11` to `m44`, row by row. */
export type Matrix = readonly number[];

const SIZE = 4;
const DEGREES_PER_HALF_TURN = 180;
const FROM_ZERO = [0, 1, 2, SIZE - 1] as const;
const M34 = 11;
const M41 = 12;

/** The matrix that changes nothing. */
export const IDENTITY: Matrix = Array.from({ length: SIZE * SIZE }, (_unused, i) => (i % (SIZE + 1) === 0 ? 1 : 0));

/** The three amounts of one function along the axes. */
export interface Axes {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

function withValues(values: ReadonlyMap<number, number>) {
  return IDENTITY.map((value, i) => values.get(i) ?? value);
}

/** The matrix that does what `first` does and then what `second` does. */
export function multiplied({ first, second }: {
  first: Matrix;
  second: Matrix;
}) {
  return IDENTITY.map((_value, i) => {
    const row = Math.floor(i / SIZE);
    const column = i % SIZE;
    let sum = 0;
    for (const j of FROM_ZERO) {
      sum += (first[row * SIZE + j] ?? 0) * (second[j * SIZE + column] ?? 0);
    }

    return sum;
  });
}

/** Moves by an amount along each axis. */
export function translationMatrix({ x, y, z }: Axes) {
  return withValues(new Map([[M41, x], [M41 + 1, y], [M41 + 2, z]]));
}

/** Scales along each axis. */
export function scaleMatrix({ x, y, z }: Axes) {
  return withValues(new Map([[0, x], [SIZE + 1, y], [2 * (SIZE + 1), z]]));
}

/** Turns about an axis, clockwise as seen from its far end, as CSS turns. */
export function rotationMatrix({ axis, degrees }: {
  axis: Axes;
  degrees: number;
}) {
  const length = Math.hypot(axis.x, axis.y, axis.z);
  const hasNoAxis = length === 0;
  if (hasNoAxis) {
    return IDENTITY;
  }

  const x = axis.x / length;
  const y = axis.y / length;
  const depth = axis.z / length;
  const angle = degrees / DEGREES_PER_HALF_TURN * Math.PI;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const rest = 1 - cosine;
  return [
    x * x * rest + cosine,
    y * x * rest + depth * sine,
    depth * x * rest - y * sine,
    0,
    x * y * rest - depth * sine,
    y * y * rest + cosine,
    depth * y * rest + x * sine,
    0,
    x * depth * rest + y * sine,
    y * depth * rest - x * sine,
    depth * depth * rest + cosine,
    0,
    0,
    0,
    0,
    1
  ];
}

/** Slants along the axes, in degrees. */
export function skewMatrix({ x, y }: Pick<Axes, "x" | "y">) {
  const [slantX, slantY] = [x, y].map(degrees => Math.tan(degrees / DEGREES_PER_HALF_TURN * Math.PI));
  return withValues(new Map([[SIZE, slantX ?? 0], [1, slantY ?? 0]]));
}

/** What is nearer than the screen looks larger, seen from `distance` px in front of it. */
export function perspectiveMatrix(distance: number) {
  return withValues(new Map([[M34, -1 / distance]]));
}

/** The matrix `inner` about a point instead of the top left corner. */
export function aboutPoint({ inner, point }: {
  inner: Matrix;
  point: Axes;
}) {
  const there = translationMatrix({
    x: -point.x,
    y: -point.y,
    z: -point.z
  });
  return multiplied({
    first: multiplied({
      first: there,
      second: inner
    }),
    second: translationMatrix(point)
  });
}

/** The matrix as the struct Composition takes. */
export function matrixStruct(matrix: Matrix) {
  const [m11 = 1, m12 = 0, m13 = 0, m14 = 0, m21 = 0, m22 = 1, m23 = 0, m24 = 0, ...lower] = matrix;
  const [m31 = 0, m32 = 0, m33 = 1, m34 = 0, m41 = 0, m42 = 0, m43 = 0, m44 = 1] = lower;
  return {
    m11,
    m12,
    m13,
    m14,
    m21,
    m22,
    m23,
    m24,
    m31,
    m32,
    m33,
    m34,
    m41,
    m42,
    m43,
    m44
  };
}
