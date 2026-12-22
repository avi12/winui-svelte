import type { StrokePoint } from "./stroke.ts";
import type { Context2D } from "winui-svelte/win2d/context-2d";
import type { PointCollection } from "#winui/microsoft/ui/xaml/media/PointCollection";

// The ways the budget draws a stroke, behind one switch. Each `update` gets the
// points that arrived since the last frame and returns the native calls it made:
// counted here, from the calls each one issues (for a prop, the calls its
// conversion issues: a PointCollection and an append per point, a PathGeometry
// and four calls per segment).

/** The renderers the budget compares. */
export const StrokeRenderer = {
  POLYLINE_SET: "polyline-set",
  POLYLINE_APPEND: "polyline-append",
  PATH_DATA: "path-data",
  CANVAS: "canvas",
  CANVAS_ALL: "canvas-all"
} as const;

/** One of the renderers. */
export type StrokeRenderer = typeof StrokeRenderer[keyof typeof StrokeRenderer];

// A PathGeometry, its fill rule, a figure, its start, the figure list and its append.
const PATH_GEOMETRY_CALLS = 6;
// A segment, its point, the segment list and its append.
const PATH_SEGMENT_CALLS = 4;
// beginPath, moveTo and stroke around the lines.
const CONTEXT_PATH_CALLS = 3;
const GLOW_BLUR = 12;
const GLOW_COLOR = "rgba(0, 229, 255, 0.6)";
const CORE_COLOR = "#00e5ff";
const CORE_WIDTH = 3;

/** What a renderer writes to: the app's state for the props, and the native objects. */
export interface StrokeTargets {
  setPoints(points: readonly StrokePoint[]): void;
  setPathData(data: string): void;
  /** The point lists of the stroke's polylines (the core, and the glow when it shows). */
  polylineCollections(): readonly PointCollection[];
  context(): Context2D | null;
}

/** What a frame hands a renderer: the points that arrived since the last frame, and all of them. */
interface StrokeFrame {
  added: readonly StrokePoint[];
  all: readonly StrokePoint[];
}

function pathDataOf(points: readonly StrokePoint[]) {
  const [first, ...rest] = points;
  return first === undefined ? "" : `M${first.x},${first.y}${rest.map(({ x, y }) => ` L${x},${y}`).join("")}`;
}

function strokeOn({ context, points, isGlowing }: {
  context: Context2D;
  points: readonly StrokePoint[];
  isGlowing: boolean;
}) {
  const [first, ...rest] = points;
  if (first === undefined) {
    return 0;
  }

  context.shadowBlur = isGlowing ? GLOW_BLUR : 0;
  context.shadowColor = GLOW_COLOR;
  context.strokeStyle = CORE_COLOR;
  context.lineWidth = CORE_WIDTH;
  context.beginPath();
  context.moveTo(first.x, first.y);
  for (const { x, y } of rest) {
    context.lineTo(x, y);
  }

  context.stroke();
  return rest.length + CONTEXT_PATH_CALLS;
}

/** The drawer of a renderer; `isGlowing` doubles a shape (a blurred copy under it) or blurs the canvas stroke. */
export function createDrawer({ renderer, targets, isGlowing }: {
  renderer: StrokeRenderer;
  targets: StrokeTargets;
  isGlowing: boolean;
}) {
  const copies = isGlowing ? 2 : 1;
  switch (renderer) {
    case StrokeRenderer.POLYLINE_SET:
      return {
        update({ all }: StrokeFrame) {
          targets.setPoints(all);
          return (all.length + 2) * copies;
        }
      };
    case StrokeRenderer.POLYLINE_APPEND: {
      let collections: readonly PointCollection[] | undefined;
      return {
        update({ added }: StrokeFrame) {
          collections ??= targets.polylineCollections();
          for (const collection of collections) {
            for (const point of added) {
              collection.append(point);
            }
          }

          return added.length * collections.length;
        }
      };
    }
    case StrokeRenderer.PATH_DATA:
      return {
        update({ all }: StrokeFrame) {
          targets.setPathData(pathDataOf(all));
          return (PATH_GEOMETRY_CALLS + PATH_SEGMENT_CALLS * Math.max(all.length - 1, 0) + 1) * copies;
        }
      };
    case StrokeRenderer.CANVAS: {
      let last: StrokePoint | undefined;
      return {
        update({ added }: StrokeFrame) {
          const context = targets.context();
          const points = last === undefined ? added : [last, ...added];
          last = added.at(-1) ?? last;
          return context === null ? 0 : strokeOn({
            context,
            points,
            isGlowing
          });
        }
      };
    }
    default:
      return {
        update({ all }: StrokeFrame) {
          const context = targets.context();
          if (context === null) {
            return 0;
          }

          context.clearRect(0, 0, context.canvas.width, context.canvas.height);
          return 1 + strokeOn({
            context,
            points: all,
            isGlowing
          });
        }
      };
  }
}
