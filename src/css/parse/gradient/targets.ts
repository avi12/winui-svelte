/** The writes of the CSS runtime whose Background is painted from the element's size. */
export const PaintTarget = {
  SIZED_GRADIENT: "gradient-sized",
  CONIC_GRADIENT: "gradient-conic"
} as const;

/** Why a visual state cannot take such a Background: its brush is made once, for every element. */
export const PAINTED_IN_STATE = "background-image: a gradient painted from the element's size cannot be a visual state of this control (use percentage stops)";

/** The targets of `PaintTarget`, to tell such a write from the others. */
export const PAINT_TARGETS: ReadonlySet<string> = new Set(Object.values(PaintTarget));
