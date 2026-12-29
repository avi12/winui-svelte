import { PoseField } from "#src/renderer/host/animation/keyframes.js";
import type { Layer, MotionControl, MotionNode, MotionState } from "./motion-types.ts";
import type { createFrames } from "./frames.ts";
import { controlOf, numberOf, strokeThicknessOf } from "./field-access.ts";
import { duringForcedLayout } from "#src/renderer/host/forced-layout.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { addLayer, boxStyleOf, removeLayer, render } from "./pose-layers.ts";
import { isCallable, NO_TRANSFORM } from "./motion-types.ts";
import { shapeLength } from "#src/renderer/host/element/shape-length.js";

const STATIC_POSITION = "static";

const ABSOLUTE_POSITION = "absolute";

// WinUI's Orientation.Horizontal; Vertical is 0.
const HORIZONTAL_ORIENTATION = 1;

// The sides along a panel's main axis: a leaving element gives back the room
// it takes there (its trailing margin is made as negative as its size and
// leading margin are positive), so the panel lays out as without it.
const FLOW_AXES = {
  vertical: {
    leading: "top",
    trailing: PoseField.MARGIN_BOTTOM,
    size: "y"
  },
  horizontal: {
    leading: "left",
    trailing: PoseField.MARGIN_RIGHT,
    size: "x"
  }
} as const;

// The axis a panel lays its children out along, when it has one (a StackPanel).
function flowAxisOf(node: MotionNode) {
  const orientation = numberOf(read(node.parent?.native?.control, "orientation"));
  const isVertical = orientation === undefined;
  if (isVertical) {
    return null;
  }

  return orientation === HORIZONTAL_ORIENTATION ? FLOW_AXES.horizontal : FLOW_AXES.vertical;
}

/** Takes a leaving element out of the flow and back. */
export function createFlow({ stateFor, frames, nextOrder }: {
  stateFor: (node: MotionNode) => MotionState;
  frames: ReturnType<typeof createFrames>;
  nextOrder: () => number;
}) {
  // Svelte's `animate:` takes a leaving element out of the flow, so the
  // elements around it move into place while it fades (WinUI has no absolute
  // position outside a Canvas): its slot along the panel's axis shrinks to
  // nothing, and it stays drawn where it is.
  function leaveFlow(node: MotionNode) {
    const state = stateFor(node);
    const control = controlOf(state);
    const axis = flowAxisOf(node);
    const isMovable = control !== null && axis !== null && state.flowLayer === null;
    if (!isMovable) {
      return;
    }

    const leading = numberOf(read(read(control, "margin"), axis.leading)) ?? 0;
    const room = { [axis.trailing]: -(control.actualSize[axis.size] + leading) };
    const layer: Layer = {
      fields: new Set([axis.trailing]),
      animation: null,
      order: nextOrder(),
      sample: () => room
    };
    addLayer({
      state,
      layer
    });
    state.flowLayer = layer;
    render(state);
  }

  function rejoinFlow(node: MotionNode) {
    const state = stateFor(node);
    const { flowLayer } = state;
    const isLeaving = flowLayer === null;
    if (isLeaving) {
      return;
    }

    state.flowLayer = null;
    removeLayer({
      state,
      layer: flowLayer,
      restoreLater: frames.restoreLater
    });
    render(state);
  }

  // The element's `style`, with a `position` that takes it out of the flow, and back.
  function styleOf({ node, base }: {
    node: MotionNode;
    base: object;
  }) {
    const state = stateFor(node);
    const style = Object.create(base);
    Object.defineProperty(style, "position", {
      get: () => state.stylePosition,
      set(position: string) {
        state.stylePosition = position;

        const isOutOfFlow = position === ABSOLUTE_POSITION;
        if (isOutOfFlow) {
          leaveFlow(node);
          return;
        }

        rejoinFlow(node);
      }
    });
    return style;
  }

  return { styleOf };
}

/** What the engine answers about an element. */
export function createMeasures(stateFor: (node: MotionNode) => MotionState) {
  // A leaving element takes no input, as an inert one in the browser.
  function setInert({ node, isInert }: {
    node: MotionNode;
    isInert: boolean;
  }) {
    const state = stateFor(node);
    const control = controlOf(state);
    const isChange = control !== null && state.isInert !== isInert;
    if (!isChange) {
      return;
    }

    state.isInert = isInert;

    if (isInert) {
      state.isHitTestVisibleBefore = control.isHitTestVisible;
      control.isHitTestVisible = false;
      return;
    }

    control.isHitTestVisible = state.isHitTestVisibleBefore;
  }

  function isInert(node: MotionNode) {
    return stateFor(node).isInert;
  }

  function computedStyle(node: MotionNode) {
    const state = stateFor(node);
    const control = controlOf(state);
    // As a browser's getComputedStyle, after a layout pass: an element added in
    // this tick has no size until WinUI's next one, so slide's intro would grow it to 0
    const updateLayout = control === null ? undefined : read(control, "updateLayout");
    if (isCallable(updateLayout)) {
      duringForcedLayout(() => updateLayout.call(control));
    }

    const isInFlow = state.flowLayer === null && flowAxisOf(node) !== null;
    const size = control?.actualSize ?? {
      x: 0,
      y: 0
    };
    const thickness = control === null ? undefined : strokeThicknessOf(control);
    return {
      opacity: String(control?.opacity ?? 1),
      transform: NO_TRANSFORM,
      transformOrigin: `${size.x / 2}px ${size.y / 2}px`,
      filter: NO_TRANSFORM,
      display: "block",
      // Svelte's `animate:` takes an element it finds in the flow out of it
      // (see leaveFlow); one WinUI cannot (outside a StackPanel) is told it already is.
      position: isInFlow ? STATIC_POSITION : ABSOLUTE_POSITION,
      width: `${size.x}px`,
      height: `${size.y}px`,
      strokeWidth: `${thickness ?? 0}px`,
      strokeLinecap: "butt",
      ...control === null ? {} : boxStyleOf(control)
    };
  }

  // Where the control is in the window, as the page's getBoundingClientRect says it.
  function boundingRect(node: MotionNode) {
    const control = controlOf(stateFor(node));
    const hasLayout = control !== null && isCallable(read(control, "transformToVisual"));
    const origin = hasLayout ? layoutOrigin(control) : {
      x: 0,
      y: 0
    };
    const width = control?.actualSize.x ?? 0;
    const height = control?.actualSize.y ?? 0;
    return {
      x: origin.x,
      y: origin.y,
      left: origin.x,
      top: origin.y,
      right: origin.x + width,
      bottom: origin.y + height,
      width,
      height
    };
  }

  function layoutOrigin(control: MotionControl) {
    const updateLayout = read(control, "updateLayout");
    if (isCallable(updateLayout)) {
      updateLayout.call(control);
    }

    const transform = read(control, "transformToVisual");
    const toWindow = isCallable(transform) ? transform.call(control, null) : null;
    const transformPoint = read(toWindow, "transformPoint");
    const point = isCallable(transformPoint) ? transformPoint.call(toWindow, {
      x: 0,
      y: 0
    }) : null;
    return {
      x: numberOf(read(point, "x")) ?? 0,
      y: numberOf(read(point, "y")) ?? 0
    };
  }

  function totalLength(node: MotionNode) {
    return shapeLength({
      name: node.name,
      control: node.native.control
    });
  }

  return {
    isInert,
    setInert,
    computedStyle,
    boundingRect,
    totalLength
  };
}
