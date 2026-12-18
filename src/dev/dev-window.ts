import type * as LiveWindowModule from "./live-window.ts";
import type * as InspectorModule from "./inspector/server/window.ts";
import type { Json } from "#src/messaging/json.js";
import type * as StateModule from "#src/state/index.js";
import { createWindowModuleRunner } from "#src/vite/dev/runner.js";
import type { WindowOptions } from "#src/window/host/create-window.js";
import type * as WindowModule from "#src/window/index.js";
import { runOnUiThread } from "#src/window/bootstrap/thread.js";
import path from "node:path";
import type { MessagePort } from "node:worker_threads";

/** The window's chrome `startDev` takes: what `createWindow` takes besides the content and the owner. */
export type DevWindowChrome = Omit<Extract<WindowOptions<object>, { component: unknown }>, "component" | "owner" | "props">;

/** What a swapped host entry changes in the open window. */
export interface DevWindowUpdate {
  component: string;
  props: Record<string, Json>;
  window: DevWindowChrome;
  /** The app's root or Vite config changed, so every module is fetched again. */
  isServerChanged: boolean;
}

// Loaded through the dev server, from source (.ts) or the published package (.js).
const LIVE_WINDOW_MODULE = path.join(import.meta.dirname, `live-window${path.extname(import.meta.filename)}`);

/** What the dev window's thread is started with. */
export interface DevWindowData {
  modules: MessagePort;
  /** Where a swapped host entry's `DevWindowUpdate` arrives. */
  control: MessagePort;
  /** The host's end of the link, when the app has one: the component then gets a `channel` prop. */
  link: MessagePort | null;
  /** The inspector server's end, when `startDev` was asked for one. */
  inspector: MessagePort | null;
  component: string;
  props: Record<string, Json>;
  window: DevWindowChrome;
}

/**
 * The window's side of `startDev`: enters the apartment, loads the component
 * through the module server (so a saved file updates the open window) and
 * opens it in a window.
 */
export async function runDevWindow(data: DevWindowData) {
  await runOnUiThread(async () => {
    const modules = createWindowModuleRunner(data.modules);
    const { runner } = modules;
    const { exitWhenHostEnds, runWindow } = await runner.import<typeof WindowModule>("winui-svelte/window");
    // Before the component loads, so every element it makes is followed.
    if (data.inspector !== null) {
      const { serveInspection } = await runner.import<typeof InspectorModule>("winui-svelte/dev/inspector/window");
      serveInspection(data.inspector);
    }

    const { openLiveWindow } = await runner.import<typeof LiveWindowModule>(LIVE_WINDOW_MODULE.replaceAll("\\", "/"));
    const { default: component } = await runner.import(data.component);
    const { createHostChannel, createMessagePortTransport } = await runner.import<typeof StateModule>(
      "winui-svelte/state"
    );
    const { link } = data;
    await runWindow({
      onStart() {
        const channel = link === null ? null : createHostChannel({
          transport: createMessagePortTransport({ port: link })
        });
        if (channel !== null) {
          exitWhenHostEnds({ link: channel });
        }

        const linked = channel === null ? {} : { channel };
        const update = openLiveWindow({
          component,
          props: {
            ...data.props,
            ...linked
          },
          window: data.window
        });
        data.control.on("message", async (next: DevWindowUpdate) => {
          if (next.isServerChanged) {
            await modules.revalidate();
          }

          // The runner of now: a rebuilt module graph (`recovery.ts`) has a new one.
          const { default: nextComponent } = await modules.runner.import(next.component);
          update({
            component: nextComponent,
            props: {
              ...next.props,
              ...linked
            },
            window: next.window
          });
        });
        data.control.unref();
      }
    });
  });
}
