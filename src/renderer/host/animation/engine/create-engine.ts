import type { AnimateOptions, EngineOptions, MotionNode, MotionState } from "./motion-types.ts";
import { createFrames } from "./frames.ts";
import { provided } from "./motion-types.ts";
import type { Keyframe } from "#src/renderer/host/animation/keyframes.js";
import { startAnimation } from "./start-animation.ts";
import { createFlow, createMeasures } from "./layout.ts";

// The keyframes' own time runs on the engine's clock; the engine steps what
// is running on each frame, and stops the clock when nothing is.
/** Creates the engine that runs element animations. */
export function createEngine({ clock, onFrame, warn, createDashes, isMotionReduced, setBlur }: EngineOptions) {
  const states = new WeakMap<object, MotionState>();
  const warned = new Set<string>();
  const frames = createFrames({
    clock,
    onFrame
  });
  let lastOrder = 0;
  function nextOrder() {
    return ++lastOrder;
  }

  function stateFor(node: MotionNode) {
    const existing = states.get(node);
    const isKnown = existing !== undefined;
    if (isKnown) {
      return existing;
    }

    const created: MotionState = {
      node,
      createDashes,
      setBlur: input => (setBlur ?? provided.blur)?.(input),
      layers: [],
      base: {},
      composed: new Map(),
      baseCenter: null,
      isInert: false,
      isHitTestVisibleBefore: true,
      flowLayer: null,
      stylePosition: ""
    };
    states.set(node, created);
    return created;
  }

  function warnOnce(properties: string[]) {
    const fresh = properties.filter(property => !warned.has(property));
    const isNothingNew = fresh.length === 0;
    if (isNothingNew) {
      return;
    }

    for (const property of fresh) {
      warned.add(property);
    }

    warn(`${fresh.join(", ")} cannot be animated on a WinUI control (opacity, translate, scale, rotate, transform with translate, scale and rotate, the size, margin, padding and border of a side, a shape's dashes and, with winui-svelte/element-effects, filter: blur() can); ignored`);
  }

  function animate({ node, keyframes, options }: {
    node: MotionNode;
    keyframes: Keyframe[];
    options: AnimateOptions;
  }) {
    return startAnimation({
      state: stateFor(node),
      node,
      keyframes,
      options,
      clock,
      frames,
      isMotionReduced,
      hasBlur: (setBlur ?? provided.blur) !== null,
      warnOnce,
      nextOrder
    });
  }

  function animations(node: MotionNode) {
    return stateFor(node).layers.flatMap(layer => layer.animation === null ? [] : [layer.animation]);
  }

  return {
    animate,
    animations,
    ...createMeasures(stateFor),
    ...createFlow({
      stateFor,
      frames,
      nextOrder
    }),
    requestFrame: frames.requestFrame,
    cancelFrame: frames.cancelFrame
  };
}
