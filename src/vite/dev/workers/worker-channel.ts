import type { MessagePort } from "node:worker_threads";
import type { HotChannel, HotChannelClient } from "vite";
import { runnerListeners } from "#src/vite/dev/hot-channel.js";

/**
 * Vite's hot channel for the dev workers' environment: every worker thread and
 * child process the app started is a client, attached with the port its owner
 * relays. An update goes to all of them; a runner ignores a file it never loaded.
 */
export function workerChannel() {
  const ports = new Set<MessagePort>();
  const listeners = runnerListeners();
  const channel: HotChannel = {
    // Only this process can reach the ports, and through the worker pipe only this user's processes.
    skipFsCheck: true,
    send(payload) {
      for (const port of ports) {
        port.postMessage(payload);
      }
    },
    on: listeners.on,
    off: listeners.off,
    listen() {
      // Clients attach themselves
    },
    close() {
      for (const port of ports) {
        port.close();
      }

      ports.clear();
    }
  };
  return {
    channel,
    /** Serves the module runner of one dev worker on `port`, until the port closes. */
    attach(port: MessagePort) {
      const client: HotChannelClient = {
        send: payload => port.postMessage(payload)
      };
      port.on("message", message => listeners.receive({
        message,
        client
      }));
      port.once("close", () => ports.delete(port));
      // The app's own work keeps the process alive, never a dev worker's line
      port.unref();
      ports.add(port);
    }
  };
}
