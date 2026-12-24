/** The kinds of value WinUI animates: a Double, a Color of a brush, or an enum or boolean member, which steps. */
export const TrackKind = {
  DOUBLE: "double",
  COLOR: "color",
  DISCRETE: "discrete"
} as const;

/** One of the kinds in `TrackKind`. */
export type TrackKind = (typeof TrackKind)[keyof typeof TrackKind];
