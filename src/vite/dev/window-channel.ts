import { runnerListeners } from "./hot-channel.ts";
import { LiveEvent } from "./live/events.ts";
import type { SwapEvent } from "./swap/state/swap-state.ts";
import { SwapEventKind } from "./swap/state/swap-state.ts";
import { ATTACH_WORKER_TYPE } from "./workers/link.ts";
import { MessagePort } from "node:worker_threads";
import type { HotChannel, HotChannelClient, HotPayload } from "vite";

const APPLYING_PAYLOADS = new Set<string>(["update", "full-reload"]);

function isAttachMessage(message: unknown): message is {
  type: typeof ATTACH_WORKER_TYPE;
  port: MessagePort;
} {
  return typeof message === "object" && message !== null && "type" in message && message.type === ATTACH_WORKER_TYPE && "port" in message && message.port instanceof MessagePort;
}

type Subscribe = (port: MessagePort) => void;

/**
 * The window environment's runners: the port of `startDev`'s own window, when
 * there is one, and each thread of an app the OS started that attached over
 * the dev run's pipe (`loadThreadModule`). It outlives a channel, since a
 * server that restarts itself opens a new channel on the same runners.
 *
 * @param first - The window thread's port, or `undefined` when the dev run opens no window.
 * @returns The runners.
 */
export function windowClients(first: MessagePort | undefined) {
  const ports = new Set<MessagePort>(first === undefined ? [] : [first]);
  let subscribe: Subscribe | undefined;
  return {
    ports,
    /** Whether a listener on `port` may keep the process alive: only `startDev`'s own window's may. */
    isHeld: (port: MessagePort) => port === first,
    /** Serves one more runner on `port`, until the port closes; it does not keep the process alive. */
    attach(port: MessagePort) {
      ports.add(port);
      port.once("close", () => ports.delete(port));
      subscribe?.(port);
    },
    post(message: unknown) {
      for (const port of ports) {
        port.postMessage(message);
      }
    },
    /** The channel that listens now; it hears each runner that attaches after. */
    follow(next: Subscribe | undefined) {
      subscribe = next;
    }
  };
}

type WindowClients = ReturnType<typeof windowClients>;

/**
 * Vite's hot channel for the window environment: what a runner sends arrives
 * as custom events (module fetches among them) and is answered to that
 * runner; an update goes to every runner.
 *
 * @param options - The runners, how to name an unnamed reload, what to do on a (re)listen, where swaps are reported,
 *   and where a window's request for a worker line goes.
 * @returns The channel.
 */
export function windowChannel({ clients, named, onListen, dispatch, attachWorker }: {
  readonly clients: WindowClients;
  readonly onListen: () => void;
  readonly dispatch: (event: SwapEvent) => void;
  readonly attachWorker: (port: MessagePort) => void;
  readonly named: (payload: HotPayload) => HotPayload;
}) {
  const listeners = runnerListeners();
  const receivers = new Map<MessagePort, (message: unknown) => void>();
  function subscribe(port: MessagePort) {
    const client: HotChannelClient = {
      send: payload => port.postMessage(payload)
    };
    function receive(message: unknown) {
      if (isAttachMessage(message)) {
        attachWorker(message.port);
        return;
      }

      listeners.receive({
        message,
        client
      });
    }

    receivers.set(port, receive);
    port.on("message", receive);
    port.once("close", () => receivers.delete(port));

    if (!clients.isHeld(port)) {
      port.unref();
    }
  }

  const channel: HotChannel = {
    // Only this process can reach the window's port, and through the pipe only this user's processes.
    skipFsCheck: true,
    send(payload) {
      const isApplying = APPLYING_PAYLOADS.has(payload.type) || payload.type === "custom" && payload.event === LiveEvent.REVALIDATE;
      if (isApplying) {
        dispatch({ kind: SwapEventKind.STARTED });
      }

      clients.post(named(payload));
    },
    on: listeners.on,
    off: listeners.off,
    listen() {
      for (const port of clients.ports) {
        subscribe(port);
      }

      clients.follow(subscribe);
      onListen();
    },
    // A server that restarts itself (a changed config) closes the old channel and
    // opens a new one on the same runners, so closing only stops listening. The
    // ports are their owners' to close.
    close() {
      clients.follow(undefined);
      for (const [port, receive] of receivers) {
        port.off("message", receive);
      }

      receivers.clear();
    }
  };
  return channel;
}
