import { DEV_MODULE_SERVER_ENV } from "#src/dev/attach/dev-variables.js";
import type { MessagePort } from "node:worker_threads";
import { connectModulePipe, ModuleEnvironmentName } from "./module-pipe.ts";

/**
 * One end of the line between a dev worker (a thread or a child process) and
 * the thread that started it, which relays the line to the dev module server.
 */
export interface Peer {
  send(message: unknown): void;

  /** Calls `handler` for each message; it does not keep the thread or process alive (`hold` does). */
  listen(handler: (message: unknown) => void): void;

  /** Keeps the thread or process alive while the runner waits for the server's answer, and lets it go after. */
  hold(isHeld: boolean): void;
}

/** The message a thread sends the module server, with a port of its own, to open a line for a dev worker. */
export const ATTACH_WORKER_TYPE = "winui:attach-worker";

/** The key of a dev worker thread's `workerData` that carries its line to the owner; the entry's own `workerData` sits under `user`. */
export const DEV_LINK_KEY = "winui:dev-link";

/** The environment variable that tells a dev child process its IPC channel is the line to its owner. */
export const DEV_LINK_ENV = "WINUI_DEV_LINK";

/** The key of a dev worker thread's `workerData` that carries its bundled entry (`url` or `source`), which it runs when its source does not load. */
export const DEV_BUNDLED_KEY = "winui:dev-bundled";

/** The environment variable that carries a dev child process's bundled file, which it runs when its source does not load. */
export const DEV_BUNDLED_ENV = "WINUI_DEV_BUNDLED";

/** How long a dev worker waits for the dev module server's first answer before it runs its bundled entry instead. */
export const WORKER_LINK_TIMEOUT_MILLISECONDS = 5000;

/** What a dev worker tells its owner beyond Vite's own protocol. */
export const WorkerEvent = {
  SWAPPED: "winui:worker-swapped",
  ROLLED_BACK: "winui:worker-rolled-back",
  /** The worker's source did not load, so it runs its bundled entry; the data says why. */
  FELL_BACK: "winui:worker-fell-back",
  /** From the owner: the line to the dev module server closed (its pipe is gone). */
  LINK_CLOSED: "winui:worker-link-closed"
} as const;

const LINK_SLOT = Symbol.for("winui-svelte.dev.worker-link");

type OpenLink = () => MessagePort;

function isOpenLink(value: unknown): value is OpenLink {
  return typeof value === "function";
}

/**
 * Makes the dev module server reachable from this thread: `openWorkerLink`
 * hands each dev worker it starts a line to the server's worker environment.
 * The thread that runs the server publishes it directly; a window thread
 * publishes a line that the server's end of the window's own port attaches.
 *
 * @param open - Opens one new line to the server; the server holds the other end.
 * @returns A function that withdraws it.
 */
export function publishWorkerLink(open: OpenLink) {
  Object.defineProperty(globalThis, LINK_SLOT, {
    value: open,
    configurable: true
  });
  return () => {
    const isCurrent = Object.getOwnPropertyDescriptor(globalThis, LINK_SLOT)?.value === open;
    if (isCurrent) {
      Object.defineProperty(globalThis, LINK_SLOT, {
        value: undefined,
        configurable: true
      });
    }
  };
}

/**
 * Opens a line to the dev module server for one dev worker: the one this
 * process runs, or else the one whose pipe the dev run published to an app
 * it did not start (`WINUI_DEV_MODULE_SERVER`).
 *
 * @returns The line's port, or `undefined` when this thread cannot reach a dev module server.
 */
export function openWorkerLink() {
  const open: unknown = Object.getOwnPropertyDescriptor(globalThis, LINK_SLOT)?.value;
  if (isOpenLink(open)) {
    return open();
  }

  const pipe = process.env[DEV_MODULE_SERVER_ENV];
  return pipe === undefined ? undefined : connectModulePipe({
    name: pipe,
    environment: ModuleEnvironmentName.WORKER
  });
}
