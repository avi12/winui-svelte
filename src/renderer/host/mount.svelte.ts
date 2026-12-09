import {
  releaseFragment,
  renderer,
  rootControl,
  swapControl,
  unwatchRoot,
  watchRoot
} from "./host.ts";
import { mountOnTree } from "#src/renderer/tree/document.js";
import { flush } from "#src/runtime/scheduling.js";
import { onTeardown } from "#src/window/host/teardown.js";
import type { FrameworkElement } from "#src/winui.js";
import type { Component } from "svelte";
import { unmount } from "svelte";

// A .svelte component mounted on WinUI: its root control, to put in the page,
// and set(), which changes some of its props; Svelte then updates only what
// reads them. Updates are flushed at once, since WinUI's loop holds the
// thread and Node's microtasks are not a place to wait for them.

/** A component mounted on WinUI, and what to do with it. */
export interface Mounted<Props> {
  readonly root: FrameworkElement;
  set(changes: Partial<Props>): void;
  // Told the new root when the component's root control changes (a hot
  // update, a root inside {#if}). The page has the new one in the old one's
  // place by then when it holds it in a panel's children, a border's child or
  // a content control's content; one that holds it where that cannot be found
  // (a window's content) puts it there itself.
  onRootChange(listener: (root: FrameworkElement) => void): void;
  // Ends the component's effects (attachment cleanups included) and lets go
  // of the controls it made, except the ones the app placed in it. The root
  // control is left where the page has it, for the page to drop.
  unmount(): void;
}

/**
 * Mounts a Svelte component on WinUI.
 *
 * @param options - The component to mount, its props, and `intro`: whether its
 *   global `in:` and `transition:` directives play on this first render (Svelte's default: they do).
 * @returns The component's root control, and `set`, `onRootChange` and `unmount` to drive it.
 */
export function mountControl<Props extends object>({ component, props: initial, intro: isIntro }: {
  component: Component<Props>;
  props: Props;
  intro?: boolean | undefined;
}) {
  const props = $state(initial);
  const fragment = renderer.createFragment();
  const instance = mountOnTree({
    component,
    renderer,
    target: fragment,
    props,
    intro: isIntro
  });
  flush();
  let root = rootControl(fragment);
  // Plain bookkeeping read by the renderer, not state a component reacts to.
  const rootListeners = new Set<(root: FrameworkElement) => void>();
  // A new root (a hot update, or a root inside {#if}) takes the old one's
  // place in the page, which holds the old control by then.
  watchRoot({
    fragment,
    onChange(control) {
      const isReplaced = control !== null && control !== root;
      if (isReplaced) {
        swapControl({
          previous: root,
          next: control
        });
        root = control;
        for (const listener of rootListeners) {
          listener(control);
        }
      }
    }
  });
  // The component's handlers on WinUI's events (layout, size, theme) end with
  // its effects; a mounted tree the application ends with would otherwise keep
  // them for WinUI to call as the Node environment closes.
  function end() {
    // Before Svelte removes the nodes, so the page is not told of a root
    // that is going.
    unwatchRoot(fragment);
    void unmount(instance);
    releaseFragment(fragment);
  }

  const forgetTeardown = onTeardown(end);
  return {
    get root() {
      return root;
    },
    onRootChange(listener) {
      rootListeners.add(listener);
    },
    set(changes) {
      Object.assign(props, changes);
      flush();
    },
    unmount() {
      // The application's teardown may have ended it before its owner does.
      if (forgetTeardown()) {
        end();
      }
    }
  } satisfies Mounted<Props>;
}
