import { setContext } from "./observers/context.ts";
import type { ObserversContext } from "./observers/context.ts";
import type { ObservedBox, ObservedControl, ObserverTimer } from "./observers/geometry.ts";
import { IntersectionObserver, IntersectionObserverEntry } from "./observers/intersection.ts";
import { MutationObserver } from "./observers/mutation.ts";
import { ResizeObserver, ResizeObserverEntry } from "./observers/resize.ts";
import { createVisibilityCheck } from "./observers/visibility-native.ts";
import { defineProperty } from "./install.ts";
import { dispatch } from "#src/scheduling.js";
import { startTimer } from "#src/window/timers.js";

export type { ObservedBox, ObservedControl, ObservedRectangle, ObserverTimer, ViewportChange } from "./observers/geometry.ts";
export { IntersectionObserver, IntersectionObserverEntry } from "./observers/intersection.ts";
export type { IntersectionObserverInit } from "./observers/intersection.ts";
export { MutationObserver, MutationRecordType } from "./observers/mutation.ts";
export type { MutationObserverInit, MutationRecord } from "./observers/mutation.ts";
export { ResizeObserver, ResizeObserverBox, ResizeObserverEntry } from "./observers/resize.ts";
export type { ResizeObserverOptions, ResizeObserverSize } from "./observers/resize.ts";

/** What `installObservers` takes. */
export interface ObserversInstallOptions {
  /** Runs work after the current event: default, the UI thread's dispatcher; the tests run it by hand. */
  readonly schedule?: (work: () => void) => void;
  /** The clock an `IntersectionObserver`'s `delay` is kept by: default, the UI thread's timers. */
  readonly timer?: ObserverTimer;
  /**
   * What `trackVisibility` asks, of the part of an element that intersects:
   * is it certainly seen as it is? Default: WinUI's tree and the window stack.
   */
  readonly isUnobscured?: (options: {
    control: ObservedControl;
    box: ObservedBox;
  }) => boolean;
}

const uiTimer = {
  now: () => performance.now(),
  after: ({ milliseconds, work }) => startTimer({
    milliseconds,
    onTick: work,
    isRepeating: false
  })
} satisfies ObserverTimer;

/**
 * Defines `ResizeObserver`, `IntersectionObserver` and `MutationObserver` on
 * the global scope, over the tree's WinUI elements: a size is the control's
 * `SizeChanged`, an intersection is measured against the window, the effective
 * viewport of its scrolling ancestors (`EffectiveViewportChanged`) or a
 * `root` element, and a mutation is a change to the tree the renderer keeps
 * (children, attributes and text). The target is an element of the tree (what
 * `bind:this` and `@attach` give) or a control. A browser's page
 * zoom and CSS boxes do not exist here: `border-box` and `content-box` are
 * both the control's `ActualWidth` by `ActualHeight`. Records and entries
 * arrive after the current event, on the UI thread's dispatcher.
 *
 * @param options - Where deferred work runs, the clock of a `delay` and the visibility check.
 * @returns A function that removes the three classes and the tree hooks.
 */
export function installObservers(options: ObserversInstallOptions = {}) {
  const installed: ObserversContext = {
    schedule: options.schedule ?? dispatch,
    hooked: new Map(),
    mutationObservers: new Set(),
    timer: options.timer ?? uiTimer,
    isUnobscured: options.isUnobscured ?? createVisibilityCheck(),
    waits: new Set()
  };
  setContext(installed);
  const restores = [
    defineProperty({
      name: "ResizeObserver",
      value: ResizeObserver
    }),
    defineProperty({
      name: "ResizeObserverEntry",
      value: ResizeObserverEntry
    }),
    defineProperty({
      name: "IntersectionObserver",
      value: IntersectionObserver
    }),
    defineProperty({
      name: "IntersectionObserverEntry",
      value: IntersectionObserverEntry
    }),
    defineProperty({
      name: "MutationObserver",
      value: MutationObserver
    })
  ];
  return () => {
    for (const cancelWait of installed.waits) {
      cancelWait();
    }

    for (const unhook of installed.hooked.values()) {
      unhook();
    }

    installed.hooked.clear();
    installed.mutationObservers.clear();
    for (const restore of restores.reverse()) {
      restore();
    }

    setContext();
  };
}
