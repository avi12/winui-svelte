import type { RunnerClients } from "./hot-channel.ts";
import { runnerChannel } from "./hot-channel.ts";
import { LiveEvent } from "./live/events.ts";
import type { SwapEvent } from "./swap/state/swap-state.ts";
import { SwapEventKind } from "./swap/state/swap-state.ts";
import { ATTACH_WORKER_TYPE } from "./workers/link.ts";
import { MessagePort } from "node:worker_threads";
import type { HotPayload } from "vite";

const APPLYING_PAYLOADS = new Set<string>(["update", "full-reload"]);

function isAttachMessage(message: unknown): message is {
  type: typeof ATTACH_WORKER_TYPE;
  port: MessagePort;
} {
  return typeof message === "object" && message !== null && "type" in message && message.type === ATTACH_WORKER_TYPE && "port" in message && message.port instanceof MessagePort;
}

/**
 * Vite's hot channel for the window environment, whose runners are the thread
 * of `startDev`'s own window, when there is one, and each thread of an app the
 * OS started that attached over the dev run's pipe (`loadThreadModule`).
 *
 * @param options - The runners, how to name an unnamed reload, what to do on a (re)listen, where swaps are reported,
 *   and where a window's request for a worker line goes.
 * @returns The channel.
 */
export function windowChannel({ clients, named, onListen, dispatch, attachWorker }: {
  readonly clients: RunnerClients;
  readonly onListen: () => void;
  readonly dispatch: (event: SwapEvent) => void;
  readonly attachWorker: (port: MessagePort) => void;
  readonly named: (payload: HotPayload) => HotPayload;
}) {
  return runnerChannel({
    clients,
    onListen,
    isTaken(message) {
      if (!isAttachMessage(message)) {
        return false;
      }

      attachWorker(message.port);
      return true;
    },
    send(payload) {
      const isApplying = APPLYING_PAYLOADS.has(payload.type) || payload.type === "custom" && payload.event === LiveEvent.REVALIDATE;
      if (isApplying) {
        dispatch({ kind: SwapEventKind.STARTED });
      }

      clients.post(named(payload));
    }
  });
}
