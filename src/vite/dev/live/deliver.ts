import { finishOf, startOf } from "./dependencies/install-messages.ts";
import type { InstallStart } from "./dependencies/install-messages.ts";
import { LiveEvent } from "./events.ts";
import { resourceLine } from "./resources/pri-follow.ts";
import type { installLiveNode } from "./node.ts";
import { errorOf } from "#src/vite/compile/diagnostics.js";
import type { SwapLog } from "#src/vite/dev/swap/swap-log.js";
import type { SwapResult } from "#src/vite/dev/swap/state/swap-result.js";
import { SwapResultKind } from "#src/vite/dev/swap/state/swap-result.js";
import type { HotPayload } from "vite";

const FULL_RELOAD = "full-reload";

/** Whether a message from the dev server is one of Vite's hot payloads, or an event sent as one. */
export function isHotPayload(value: unknown): value is HotPayload {
  return typeof value === "object" && value !== null && "type" in value;
}

/** What a window does with each message of the dev server; revalidations and reloads run one after another. */
export function createDelivery({ log, live, revalidate, supersedeInstall, finishInstall, reloadInPlace, reportResult, reportFailure, handle }: {
  readonly log: SwapLog;
  readonly live: ReturnType<typeof installLiveNode>;
  /** Takes what the server answers differently; with a start (`install-messages.ts`), as part of a change that every thread keeps or none does. */
  readonly revalidate: (start: InstallStart | undefined) => Promise<void>;
  /** Ends the wait for a decision of any transaction but this one's: the server that would have decided it is gone. */
  readonly supersedeInstall: (start: InstallStart) => void;
  /** Takes the server's decision on a transaction. */
  readonly finishInstall: (finish: NonNullable<ReturnType<typeof finishOf>>) => void;
  readonly reloadInPlace: (triggeredBy: string | undefined) => Promise<void>;
  readonly reportResult: (result: SwapResult) => void;
  readonly reportFailure: (error: Error) => void;
  /** Gives Vite's own payloads to the module runner. */
  readonly handle: (payload: HotPayload) => void;
}) {
  let reloads = Promise.resolve();

  function queue(task: () => Promise<void>) {
    reloads = reloads.then(task).catch((error: unknown) => reportFailure(errorOf(error)));
  }

  function revalidateOn(data: unknown) {
    const start = startOf(data);
    // At once, not in the queue: the revalidation that waits for that decision is what the queue waits for
    if (start !== undefined) {
      supersedeInstall(start);
    }

    queue(() => revalidate(start));
  }

  function replaceLibrary(file: string) {
    try {
      const isReplaced = live.replaceLibrary(file);
      log(`${file} was rebuilt: ${isReplaced ? "its controls are made again" : "no loaded library has that name, so nothing changes until the app is restarted"}`);
      reportResult({ kind: SwapResultKind.APPLIED });
    } catch (error) {
      reportFailure(errorOf(error));
    }
  }

  return (message: unknown) => {
    if (!isHotPayload(message)) {
      return;
    }

    const isRevalidation = message.type === "custom" && message.event === LiveEvent.REVALIDATE;
    if (isRevalidation) {
      revalidateOn(message.type === "custom" ? message.data : undefined);
      return;
    }

    const isDecision = message.type === "custom" && message.event === LiveEvent.INSTALL_FINISH;
    const finish = isDecision ? finishOf(message.data) : undefined;
    if (finish !== undefined) {
      finishInstall(finish);
      return;
    }

    const isAsset = message.type === "custom" && message.event === LiveEvent.ASSET;
    if (isAsset) {
      const count = live.reloadAsset(String(message.data));
      log(`${String(message.data)} changed: ${count} image(s) read it again`);
      reportResult({ kind: SwapResultKind.APPLIED });
      return;
    }

    const isResource = message.type === "custom" && message.event === LiveEvent.RESOURCE;
    if (isResource) {
      log(resourceLine(String(message.data)));
      reportResult({ kind: SwapResultKind.APPLIED });
      return;
    }

    const isRebuilt = message.type === "custom" && message.event === LiveEvent.DOTNET;
    if (isRebuilt) {
      replaceLibrary(String(message.data));
      return;
    }

    const isFullReload = message.type === FULL_RELOAD;
    if (isFullReload) {
      queue(() => reloadInPlace(message.triggeredBy));
      return;
    }

    handle(message);
  };
}
