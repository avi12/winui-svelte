// What the behaviour checks write and expect, named so a reader sees which
// number is the state's and which is the user's.
export const SLIDER_FROM_STATE = 30;

export const SLIDER_FROM_USER = 70;

// Typed as number: a literal type would make the second assertion on the same
// property a comparison TypeScript sees as never true.
export const OPACITY_FIRST: number = 0.5;

export const OPACITY_CHANGED: number = 0.25;

export const BORDER_PADDING_SIDES = 8;

export const BORDER_PADDING_ENDS = 4;

export const BORDER_CORNER_RADIUS = 6;

export const BORDER_WIDTH = 120;

export const BORDER_GRID_ROW = 2;

export const BORDER_CANVAS_LEFT = 7;

export const HORIZONTAL_ALIGNMENT_CENTER = 1;

export const ANIMATION_TICKS = 3_000_000n;

export const BEGIN_TICKS = 1_000_000n;

export const DURATION_TYPE_TIME_SPAN = 1;

export const REPEAT_TYPE_FOREVER = 2;

export const BOLD_WEIGHT = 700;

export const POLYGON_POINT_COUNT = 3;

export const DASH_COUNT = 2;

export const SUGGESTION_COUNT = 2;

export const SVG_TEXT = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"4\" height=\"4\"/>";

export const PNG_BYTES = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),
  character => character.charCodeAt(0)
);

export const PICKED_DATE = new Date(Date.UTC(2020, 5, 15, 12));

export const DATE_TOLERANCE_MILLISECONDS = 86_400_000;
