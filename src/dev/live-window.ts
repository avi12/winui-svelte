import type { DevWindowChrome } from "./dev-window.ts";
import { mountControl } from "#src/renderer/host/mount.svelte.js";
import { createWindow } from "#src/window/host/create-window.js";
import { Grid } from "#src/winui.js";
import type { Component } from "svelte";

/**
 * The dev window, whose component, props and chrome the host's edits change
 * while it stays open. Loaded through the dev server, like the app itself.
 */
export interface LiveView {
  readonly component: Component<Record<string, unknown>>;
  readonly props: Record<string, unknown>;
  readonly window: DevWindowChrome;
}

function mountIn({ holder, view }: {
  holder: Grid;
  view: LiveView;
}) {
  const mounted = mountControl({
    component: view.component,
    props: {
       ...view.props 
    }
  });
  holder.children.clear();
  holder.children.append(mounted.root);
  mounted.onRootChange(root => {
    holder.children.clear();
    holder.children.append(root);
  });
  return mounted;
}

/** Opens the window; the returned function applies a newer view to it. */
export function openLiveWindow(initial: LiveView) {
  const holder = new Grid();
  let view = initial;
  let mounted = mountIn({
    holder,
    view
  });
  const appWindow = createWindow({
    ...view.window,
    control: holder
  });

  return (next: LiveView) => {
    // `isBackground` is read only as the window opens.
    const { size, isBackground, ...chrome } = next.window;
    Object.assign(appWindow.chrome, chrome);
    const isResized = size !== undefined && JSON.stringify(size) !== JSON.stringify(view.window.size);
    if (isResized) {
      appWindow.handle.appWindow.resize(size);
    }

    const isSameComponent = next.component === view.component;
    view = next;

    if (isSameComponent) {
      mounted.set(next.props);
      return;
    }

    const previous = mounted;
    mounted = mountIn({
      holder,
      view
    });
    previous.unmount();
  };
}
