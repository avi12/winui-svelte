import { type InkStroke, InkTool, parseInk, serializeInk } from "#src/input/ink/format.js";
import { PenEraser } from "#src/input/pointer/pen-eraser.js";
import type { PointerFields } from "#src/input/pointer/pointer-fields.js";

// Strokes are flat numbers (x, y, width, ...): a long stroke is one array, not
// an object per point. Only the new segments are drawn as the pointer moves.

const VALUES_PER_POINT = 3;
const OFFSET_Y = 1;
const OFFSET_WIDTH = 2;
const DEFAULT_WIDTH = 4;
const DEFAULT_COLOR = "#000000";
const DEFAULT_ERASER_WIDTH = 24;
const CompositeOperation = {
  DRAW: "source-over",
  ERASE: "destination-out"
} as const;
/** What a mouse reports while pressed, so it draws at exactly `width`. */
const NEUTRAL_PRESSURE = 0.5;

export { INK_MIME_TYPE, type InkStroke, InkTool } from "#src/input/ink/format.js";

/** The members of a 2D canvas context that ink draws with. */
export interface InkContext {
  strokeStyle: unknown;
  lineWidth: number;
  lineCap: string;
  globalCompositeOperation: string;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
}

/** The members of a pointer event that ink reads. */
export interface InkPointer extends Pick<PointerFields, "buttons" | "offsetX" | "offsetY" | "pointerId" | "pointerType" | "pressure"> {
  getCoalescedEvents(): readonly Pick<PointerFields, "offsetX" | "offsetY" | "pressure">[];
}

function drawSegments({ context, stroke, from }: {
  context: InkContext;
  stroke: InkStroke;
  from: number;
}) {
  const { points, color } = stroke;
  context.strokeStyle = color;
  context.lineCap = "round";
  const isEraser = stroke.tool === InkTool.ERASER;
  context.globalCompositeOperation = isEraser ? CompositeOperation.ERASE : CompositeOperation.DRAW;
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

  context.globalCompositeOperation = CompositeOperation.DRAW;
}

function toolFor({ event, selected }: {
  event: Pick<PointerFields, "buttons">;
  selected: InkTool;
}) {
  const isEraserEnd = (event.buttons & PenEraser.BUTTONS) !== 0;
  return isEraserEnd ? InkTool.ERASER : selected;
}

/**
 * Pen ink over pointer events and a 2D canvas: pressure sets the width. Give
 * `down`, `move` and `up` the canvas's pointer events (`up` for
 * `pointercancel` too). Pointers draw at the same time, one stroke each.
 *
 * The pen's eraser end erases whatever the selected tool is. Erasing clears
 * the canvas's pixels, so draw ink on a canvas of its own.
 *
 * @param options - `width` and `eraserWidth` at middle pressure, `color`,
 *     the starting `tool`, and `isPenOnly` to leave touch and mouse to
 *     scrolling and clicking.
 * @returns The recorder; `strokes` is what has been drawn.
 */
export function createInk({ width = DEFAULT_WIDTH, color = DEFAULT_COLOR, isPenOnly = false, eraserWidth = DEFAULT_ERASER_WIDTH, tool = InkTool.PEN }: {
  width?: number;
  eraserWidth?: number;
  tool?: InkTool;
  color?: string;
  isPenOnly?: boolean;
} = {}) {
  const strokes: InkStroke[] = [];
  const active = new Map<number, InkStroke & { points: number[] }>();
  const view: readonly InkStroke[] = strokes;
  let strokeColor = color;
  let selected = tool;

  function add({ stroke, pointer }: {
    stroke: InkStroke & { points: number[] };
    pointer: Pick<PointerFields, "offsetX" | "offsetY" | "pressure">;
  }) {
    const pressure = pointer.pressure > 0 ? pointer.pressure : NEUTRAL_PRESSURE;
    const base = stroke.tool === InkTool.ERASER ? eraserWidth : width;
    stroke.points.push(pointer.offsetX, pointer.offsetY, base * (pressure / NEUTRAL_PRESSURE));
  }

  return {
    strokes: view,
    /** The color of the strokes that start from now on. */
    setColor(next: string) {
      strokeColor = next;
    },
    /** The tool of the strokes that start from now on. */
    setTool(next: InkTool) {
      selected = next;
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
        tool: toolFor({
          event,
          selected
        }),
        points: []
      };
      add({
        stroke,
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
          stroke,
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
    },
    /** The strokes as a file to save; `load` reads it back. */
    toBlob() {
      return serializeInk(strokes);
    },
    /** Replaces the strokes with a saved file's; clear the canvas, then `redraw`. Rejects, changing nothing, on another file. */
    async load(blob: Blob) {
      const loaded = await parseInk(blob);
      active.clear();
      strokes.splice(0, strokes.length, ...loaded);
    }
  };
}
