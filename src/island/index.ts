// WinUI content inside a window someone else made (XAML Islands): the HWND of
// a Tauri, Electron or Win32 app, in this process or another.
import { createIslandWindow } from "./native.ts";
import type { IslandBounds } from "./native.ts";
import { ContentSizePolicy } from "#winui/microsoft/ui/content/ContentSizePolicy";
import { DesktopWindowXamlSource } from "#winui/microsoft/ui/xaml/hosting/DesktopWindowXamlSource";
import { mountControl } from "#src/renderer/host/mount.svelte.js";
import { holderOf } from "#src/window/host/component-holder.js";
import { onTeardown } from "#src/window/host/teardown.js";
import type { Component } from "svelte";

export type { IslandBounds };

/** What `createXamlIsland` takes. */
export interface XamlIslandOptions<Props extends object> {
  /** The handle of the window the content goes into. */
  readonly hwnd: bigint;
  readonly component: Component<Props>;
  readonly props: Props;

  /** Where the content sits; without it, it fills the window and follows its size. */
  readonly bounds?: IslandBounds;
}

/**
 * Mounts a component into an existing window, of this process or another (the
 * island closes by itself when that window is destroyed). Call it on the UI thread, from
 * `runWindow`'s `onStart` or later. The window stays its owner's: closing the
 * island leaves it open. The application does not end when the window goes, so
 * call `exitApplication` (or `exitWhenHostEnds`) when the host is done.
 *
 * @param options - The window, the component, its props and where it sits.
 * @returns The mounted component, the native `DesktopWindowXamlSource` (focus,
 *     backdrop), `moveAndResize` and `close`.
 */
export function createXamlIsland<Props extends object>({ hwnd, component, props, bounds }: XamlIslandOptions<Props>) {
  const child = createIslandWindow({
    host: hwnd,
    bounds,
    onHostDestroyed: () => close()
  });
  const source = new DesktopWindowXamlSource();
  source.initialize({ value: child.hwnd });
  child.embed();
  const mounted = mountControl({
    component,
    props
  });
  source.content = holderOf(mounted);
  const { siteBridge } = source;
  siteBridge.resizePolicy = ContentSizePolicy.ResizeContentToParentWindow;
  siteBridge.show();

  function end() {
    mounted.unmount();
    source.close();
    child.destroy();
  }

  const forgetTeardown = onTeardown(end);
  function close() {
    if (forgetTeardown()) {
      end();
    }
  }

  return {
    mounted,
    source,
    /** Puts the content somewhere else in the window, and stops following its size. */
    moveAndResize(next: IslandBounds) {
      child.moveAndResize(next);
    },
    /** Unmounts the component and takes the content out of the window. */
    close
  };
}
