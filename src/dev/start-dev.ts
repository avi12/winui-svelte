import type { AttachDevOptions } from "./attach/attach-dev.ts";
import type { DevWindowChrome, DevWindowData, DevWindowUpdate } from "./dev-window.ts";
import { applyAllocatorDefaults } from "./allocator-defaults.ts";
import { swapHostEntry } from "./host-entry.ts";
import { isServerThreaded } from "./workers/publish-config.ts";
import { ClientKind } from "./kernel/protocol.ts";
import type { Json } from "#src/messaging/json.js";
import type { Transport } from "#src/state/host.js";
import { createStdioTransport, reserveStdout } from "#src/state/host.js";
import { modulePipeName } from "#src/vite/dev/workers/module-pipe.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { MessageChannel, Worker } from "node:worker_threads";

/** What `startDev` opens and where its modules come from. */
export interface DevOptions {
  /** The folder of the app's sources, which the dev server serves and watches. */
  root: string;

  /** The window's root component, as a path under `root` that starts with a slash (`"/App.svelte"`). */
  component: string;

  /** The component's props: JSON, since they cross to the window's thread. */
  props?: Record<string, Json>;

  /** The window's title, size, backdrop and the other chrome `createWindow` takes, besides its content and owner. */
  window?: DevWindowChrome;

  /**
   * The app's link to the framework that starts it (a Tauri core, an Electron
   * main process, a script): `"stdio"` when it started this process as a
   * sidecar and speaks JSON lines on its pipes, or a transport of its own
   * (`utilityProcess`'s parent port, say). The component then gets a
   * `channel` prop (`hostState`, `channel.send`), and the window closes when
   * the link ends.
   */
  host?: "stdio" | Transport;

  /** The app's Vite config, whose plugins should include `winuiSvelte()`; the plugin's defaults serve without one. */
  configFile?: string;

  /**
   * Lets a local tool read the running app's element tree and props
   * (`winui-svelte/dev/inspector`): a server on loopback with a token of this
   * run. Off by default.
   */
  inspector?: boolean;

  /** Modules Node loads itself rather than Vite: an app's own native modules. */
  isNative?: (file: string) => boolean;
}

// The window's thread is a worker that loads this package's dev-window module,
// from source (.ts) or from the published package (.js).
const WINDOW_MODULE = path.join(import.meta.dirname, `dev-window${path.extname(import.meta.filename)}`);
const WORKER_SOURCE = `const { workerData } = require("node:worker_threads");
import(workerData.moduleUrl).then(module => module.runDevWindow(workerData.data));`;

// The host's transport and the window's end of a MessageChannel, joined: what
// the host sends reaches the window, what the window sends reaches the host.
function linkTo(host: "stdio" | Transport) {
  const isStdio = host === "stdio";
  if (isStdio) {
    reserveStdout();
  }

  const transport = isStdio ? createStdioTransport() : host;
  const link = new MessageChannel();
  transport.listen({
    message: frame => link.port1.postMessage(frame),
    malformed: reason => process.stderr.write(
      `host: malformed message: ${reason}
`
    ),
    closed: () => link.port1.close()
  });
  link.port1.on("message", frame => transport.send(frame));
  return link;
}

// Loaded only when asked for, so an app without the inspector pays nothing.
async function openInspector(root: string) {
  const { startInspectorServer } = await import("./inspector/server/server.ts");
  const channel = new MessageChannel();
  const server = await startInspectorServer({
    port: channel.port1,
    root
  });
  return {
    server,
    window: channel.port2
  };
}

interface Session {
  update(options: DevOptions): Promise<void>;
  readonly code: Promise<number>;
}

let session: Session | null = null;

async function openSession(options: DevOptions) {
  const { component, props = {}, window = {}, host, inspector: isInspected = false, ...serverOptions } = options;
  const link = host === undefined ? null : linkTo(host);
  initWindowsAppSdk();
  // Where an app the OS started reaches this run's module server; the same pipe across server replacements
  const pipe = modulePipeName();
  const modules = new MessageChannel();
  const control = new MessageChannel();
  let current = options;
  applyAllocatorDefaults(process.env);
  // The kernel serves the pipe and publishes the dev run before any thread starts: each takes a copy of the environment,
  // and its workers find their entries there
  async function serve({ root, configFile, component: first }: DevOptions) {
    const { startHostKernel } = await import("./kernel/host-kernel.ts");
    const kernel = await startHostKernel({
      root,
      configFile,
      first,
      pipe,
      isInThread: !await isServerThreaded({ root }),
      isStdoutReserved: host === "stdio",
      ...options.isNative !== undefined && {
        // Read through the latest options, so a swapped host's test applies.
        isNative: file => current.isNative?.(file) === true
      }
    });
    kernel.addClient({
      port: modules.port1,
      environment: ClientKind.WINDOW
    });
    return kernel;
  }

  let server = await serve(options);
  const inspection = isInspected ? await openInspector(serverOptions.root) : null;
  const data: DevWindowData = {
    modules: modules.port2,
    control: control.port2,
    link: link?.port2 ?? null,
    inspector: inspection?.window ?? null,
    component,
    props,
    window
  };
  const isStdioHost = host === "stdio";
  const worker = new Worker(WORKER_SOURCE, {
    eval: true,
    workerData: {
      moduleUrl: pathToFileURL(WINDOW_MODULE).href,
      data
    },
    transferList: [modules.port2, control.port2, link?.port2, inspection?.window].filter(port => port !== undefined),
    // Over stdio, stdout is the host's protocol: what the window thread logs
    // (console.log goes to the thread's own stdout) is written to stderr instead
    stdout: isStdioHost
  });
  if (isStdioHost) {
    worker.stdout.pipe(process.stderr);
  }

  worker.on("error", error => {
    process.stderr.write(`${error.stack ?? String(error)}\n`);
    process.exitCode = 1;
  });
  const stopSwapping = swapHostEntry({
    entry: process.argv[1],
    report: line => process.stderr.write(line)
  });

  async function update(next: DevOptions) {
    const isServerChanged = next.root !== current.root || next.configFile !== current.configFile;
    current = next;

    if (isServerChanged) {
      await server.close();
      server = await serve(next);
    }

    control.port1.postMessage({
      component: next.component,
      props: next.props ?? {},
      window: next.window ?? {},
      isServerChanged
    } satisfies DevWindowUpdate);
  }

  async function closed() {
    const code = await new Promise<number>(resolve => {
      worker.on("exit", resolve);
    });
    stopSwapping();
    inspection?.server.close();
    await server.close();
    modules.port1.close();
    control.port1.close();
    return Number(process.exitCode ?? code);
  }

  return {
    update,
    code: closed()
  } satisfies Session;
}

/**
 * Opens the app in a window and keeps it live: a saved `.svelte` or `.ts`
 * file updates the open window without a restart. So does an edit of the file
 * that calls this: it runs again in the same process, and its call changes the
 * open window instead of opening one. It starts the Windows App
 * SDK, a Vite dev server for the app's modules and the window's thread, so the
 * host is one call:
 *
 * ```ts
 * import { startDev } from "winui-svelte/dev";
 *
 * process.exitCode = await startDev({
 *   root: import.meta.dirname,
 *   component: "/App.svelte",
 *   window: { title: "My app" }
 * });
 * ```
 *
 *
 * With `attach: true` it opens no window and starts nothing: it serves the
 * app's modules on a named pipe, keeps `dev.builds` building, and publishes
 * the dev run file, so the app the OS starts (an installed app a hotkey
 * opens) loads each thread from it (`loadThreadModule`) and swaps in place.
 *
 * @returns The exit code, once the window has closed (or the attached run is stopped) and the dev server has stopped.
 */
export async function startDev(options: DevOptions | AttachDevOptions) {
  if ("attach" in options) {
    const { startAttachedDev } = await import("./attach/attach-dev.ts");
    return startAttachedDev(options);
  }

  if (session !== null) {
    await session.update(options);
    return session.code;
  }

  session = await openSession(options);
  return session.code;
}
