import type { PointerFields } from "#src/input/pointer/pointer-fields.js";

// Strokes are flat numbers (x, y, width, ...): a long stroke is one array, not
// an object per point. Only the new segments are drawn as the pointer moves.

const VALUES_PER_POINT = 3;
const OFFSET_Y = 1;
const OFFSET_WIDTH = 2;
const DEFAULT_WIDTH = 4;
const DEFAULT_COLOR = "#000000";
/** What a mouse reports while pressed, so it draws at exactly `width`. */
const NEUTRAL_PRESSURE = 0.5;

/** The members of a 2D canvas context that ink draws with. */
export interface InkContext {
  strokeStyle: unknown;
  lineWidth: number;
  lineCap: string;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
}

/** The members of a pointer event that ink reads. */
export interface InkPointer extends Pick<PointerFields, "offsetX" | "offsetY" | "pointerId" | "pointerType" | "pressure"> {
  getCoalescedEvents(): readonly Pick<PointerFields, "offsetX" | "offsetY" | "pressure">[];
}

/** One stroke: its color and `x, y, width` for every point. */
export interface InkStroke {
  readonly color: string;
  readonly points: readonly number[];
}

function drawSegments({ context, stroke, from }: {
  context: InkContext;
  stroke: InkStroke;
  from: number;
}) {
  const { points, color } = stroke;
  context.strokeStyle = color;
  context.lineCap = "round";
  // A single point is a dot: a segment from it to itself
  const isDot = points.length === VALUES_PER_POINT;
  const first = isDot ? 0 : Math.max(from, VALUES_PER_POINT);
  for (let i = first; i < points.length; i += VALUES_PER_POINT) {
    const previous = Math.max(i - VALUES_PER_POINT, 0);
    context.lineWidth = points[i + OFFSET_WIDTH] ?? 0;
    context.beginPath();
    context.moveTo(points[previous] ?? 0, points[previous + OFFSET_Y] ?? 0);
    context.lineTo(points[i] ?? 0, points[i + OFFSET_Y] ?? 0);
    context.stroke();
  }
}

/**
 * Pen ink over pointer events and a 2D canvas: pressure sets the width. Give
 * `down`, `move` and `up` the canvas's pointer events (`up` for
 * `pointercancel` too). Pointers draw at the same time, one stroke each.
 *
 * @param options - `width` at middle pressure, `color`, and `isPenOnly` to
 *     leave touch and mouse to scrolling and clicking.
 * @returns The recorder; `strokes` is what has been drawn.
 */
export function createInk({ width = DEFAULT_WIDTH, color = DEFAULT_COLOR, isPenOnly = false }: {
  width?: number;
  color?: string;
  isPenOnly?: boolean;
} = {}) {
  const strokes: InkStroke[] = [];
  const active = new Map<number, {
    color: string;
    points: number[];
  }>();
  const view: readonly InkStroke[] = strokes;
  let strokeColor = color;

  function add({ points, pointer }: {
    points: number[];
    pointer: Pick<PointerFields, "offsetX" | "offsetY" | "pressure">;
  }) {
    const pressure = pointer.pressure > 0 ? pointer.pressure : NEUTRAL_PRESSURE;
    points.push(pointer.offsetX, pointer.offsetY, width * (pressure / NEUTRAL_PRESSURE));
  }

  return {
    strokes: view,
    /** The color of the strokes that start from now on. */
    setColor(next: string) {
      strokeColor = next;
    },
    down({ event, context }: {
      event: InkPointer;
      context: InkContext;
    }) {
      const isIgnored = isPenOnly && event.pointerType !== "pen";
      if (isIgnored) {
        return;
      }

      const stroke = {
        color: strokeColor,
        points: []
      };
      add({
        points: stroke.points,
        pointer: event
      });
      strokes.push(stroke);
      active.set(event.pointerId, stroke);
      drawSegments({
        context,
        stroke,
        from: 0
      });
    },
    move({ event, context }: {
      event: InkPointer;
      context: InkContext;
    }) {
      const stroke = active.get(event.pointerId);
      if (!stroke) {
        return;
      }

      const from = stroke.points.length;
      const coalesced = event.getCoalescedEvents();
      const passed = coalesced.length === 0 ? [event] : coalesced;
      for (const pointer of passed) {
        add({
          points: stroke.points,
          pointer
        });
      }

      drawSegments({
        context,
        stroke,
        from
      });
    },
    up(event: Pick<PointerFields, "pointerId">) {
      active.delete(event.pointerId);
    },
    /** Draws every stroke, after the canvas was cleared or resized. */
    redraw(context: InkContext) {
      for (const stroke of strokes) {
        drawSegments({
          context,
          stroke,
          from: 0
        });
      }
    },
    /** Removes the newest stroke; clear the canvas, then `redraw`. */
    undo() {
      return strokes.pop();
    },
    clear() {
      strokes.length = 0;
      active.clear();
    }
  };
}
