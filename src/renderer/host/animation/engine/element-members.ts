import type { createEngine } from "./create-engine.ts";
import type { ElementNode } from "#src/renderer/tree/dom.js";
import type { AnimateOptions, MotionNode } from "./motion-types.ts";
import type { Keyframe } from "#src/renderer/host/animation/keyframes.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { listenersOf } from "#src/renderer/tree/tree.js";
import { isCallable } from "./motion-types.ts";

export const GET_COMPUTED_STYLE = "getComputedStyle";

export const REQUEST_FRAME = "requestAnimationFrame";

export const CANCEL_FRAME = "cancelAnimationFrame";

const TRANSITION_EVENTS = new Set(["introstart", "introend", "outrostart", "outroend"]);

// Defines `name` on `target` and returns what puts it back as it was.
/** Defines properties on a prototype and returns how to undo it. */
export function define({ target, name, descriptor }: {
  target: object;
  name: string;
  descriptor: PropertyDescriptor;
}) {
  const previous = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, {
    configurable: true,
    ...descriptor
  });
  return () => {
    if (previous) {
      Object.defineProperty(target, name, previous);
      return;
    }

    Object.defineProperty(target, name, {
      value: undefined,
      configurable: true
    });
  };
}

// What the engine gives an element the way the DOM does: methods that use `this`.
/** The members added to every element for animation. */
export function elementMembers({ engine, original }: {
  engine: ReturnType<typeof createEngine>;
  original: {
    style: (() => object) | undefined;
    addEventListener: ElementNode<unknown>["addEventListener"];
    removeEventListener: ElementNode<unknown>["removeEventListener"];
  };
}) {
  return {
    animate: {
      value(this: MotionNode, keyframes: Keyframe[], options: AnimateOptions | number = {}) {
        return engine.animate({
          node: this,
          keyframes,
          options: typeof options === "number" ? {
            duration: options
          } : options
        });
      }
    },
    getAnimations: {
      value(this: MotionNode) {
        return engine.animations(this);
      }
    },
    getBoundingClientRect: {
      value(this: MotionNode) {
        return engine.boundingRect(this);
      }
    },
    clientWidth: {
      get(this: MotionNode) {
        return engine.boundingRect(this).width;
      }
    },
    clientHeight: {
      get(this: MotionNode) {
        return engine.boundingRect(this).height;
      }
    },
    // The browser's page zoom, which `animate:` divides by.
    currentCSSZoom: {
      value: 1
    },
    getTotalLength: {
      value(this: MotionNode) {
        return engine.totalLength(this);
      }
    },
    style: {
      get(this: MotionNode) {
        return engine.styleOf({
          node: this,
          base: original.style?.call(this) ?? {}
        });
      }
    },
    // `introstart` and the like are Svelte's, not WinUI's events: a handler
    // for one is held by the element and never given to the control.
    addEventListener: {
      value(this: ElementNode<unknown>, type?: string, handler?: NativeValue) {
        const isLifecycle = type !== undefined && TRANSITION_EVENTS.has(type);
        if (!isLifecycle) {
          original.addEventListener.call(this, type, handler);
          return;
        }

        listenersOf({
          element: this,
          type
        }).set(handler, () => {});
      }
    },
    removeEventListener: {
      value(this: ElementNode<unknown>, type?: string, handler?: NativeValue) {
        const isLifecycle = type !== undefined && TRANSITION_EVENTS.has(type);
        if (!isLifecycle) {
          original.removeEventListener.call(this, type, handler);
          return;
        }

        this.listeners.get(type)?.delete(handler);
      }
    },
    // Svelte announces them with `dispatchEvent`; only handlers the element
    // holds for the type are called.
    dispatchEvent: {
      value(this: ElementNode<unknown>, event: { type: string }) {
        for (const handler of this.listeners.get(event.type)?.keys() ?? []) {
          const isHandler = isCallable(handler);
          if (isHandler) {
            handler.call(this, event);
          }
        }

        return true;
      }
    },
    inert: {
      get(this: MotionNode) {
        return engine.isInert(this);
      },
      set(this: MotionNode, isInert: boolean) {
        engine.setInert({
          node: this,
          isInert
        });
      }
    }
  } satisfies PropertyDescriptorMap;
}
