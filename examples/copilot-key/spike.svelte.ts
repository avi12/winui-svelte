import { readKeyChoice } from "./key-choice.ts";
import { createHiddenWindow, observeWindow } from "./observe-window.ts";
import { ownAppId } from "./own-app-id.ts";
import { readLines, SpikeWindow, writeEntry } from "./spike-log.ts";
import type { SpikeEntry, SpikeLine, SpikeSettings } from "./spike-log.ts";
import { verdictOf } from "./verdict.ts";
import { requestCopilotKeyMessages, stopCopilotKeyMessages } from "#src/app/copilot-key/copilot-key.js";
import { release } from "node:os";
import { createWindowsRegistry } from "winui-svelte/app/activation";
import { startTimer } from "winui-svelte/window";

const REFRESH_MILLISECONDS = 500;

/**
 * Starts listening for the key and keeps what the log holds for the window.
 *
 * @param settings - What the script that started the app told it.
 * @returns The state the window shows, and what its buttons do.
 */
export function createSpike({ logFile, previousAppId }: SpikeSettings) {
  const appId = ownAppId();
  const registry = createWindowsRegistry();
  const hidden = createHiddenWindow();
  let lines = $state<SpikeLine[]>([]);
  let chosenAppId = $state<string | undefined>(undefined);
  let listening = $state<SpikeWindow>(SpikeWindow.HIDDEN);
  let visibleWindow = 0n;

  function report(entry: SpikeEntry) {
    writeEntry({
      logFile,
      entry
    });
  }

  report({
    kind: "started",
    pid: process.pid,
    windows: release(),
    appId
  });
  let stopObserving = observeWindow({
    hwnd: hidden.hwnd,
    window: SpikeWindow.HIDDEN,
    report
  });
  requestCopilotKeyMessages(hidden.hwnd);

  function refresh() {
    const current = readKeyChoice(registry);
    const isChanged = current !== chosenAppId;
    if (isChanged) {
      chosenAppId = current;
      report({
        kind: "choice",
        isSpike: current === appId,
        appId: current
      });
    }

    lines = readLines(logFile);
  }

  refresh();
  const stopTimer = startTimer({
    milliseconds: REFRESH_MILLISECONDS,
    onTick: refresh
  });
  return {
    hiddenWindow: hidden.hwnd,
    previousAppId,
    get lines() {
      return lines;
    },
    get verdict() {
      return verdictOf(lines.map(line => line.entry));
    },
    get isChosen() {
      return chosenAppId === appId;
    },
    get listening() {
      return listening;
    },
    setVisibleWindow(hwnd: bigint) {
      visibleWindow = hwnd;
    },
    // For the case that Windows does not talk to a window that is never shown
    listenHere() {
      stopObserving();
      stopCopilotKeyMessages(hidden.hwnd);
      listening = SpikeWindow.VISIBLE;
      stopObserving = observeWindow({
        hwnd: visibleWindow,
        window: SpikeWindow.VISIBLE,
        report
      });
      requestCopilotKeyMessages(visibleWindow);
      report({
        kind: "note",
        text: "now this window asks for the key instead of the hidden one"
      });
    },
    stop() {
      stopTimer();
      stopObserving();
      hidden.destroy();
    }
  };
}

/** The state of the spike, as its window gets it. */
export type Spike = ReturnType<typeof createSpike>;
