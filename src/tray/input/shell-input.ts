import type { TrayInput } from "./tray-input.ts";
import { TrayGesture } from "#src/tray/click-detector.js";
import { TrayNotification } from "#src/tray/native.js";
import type { TrayMessage, TrayNative } from "#src/tray/native.js";
import { TrayShellChange } from "#src/tray/owner/tray-owner.js";
import type { TrayScheduler } from "#src/tray/tray-core.js";

// Only an icon the shell refused is retried on a timer: nothing announces when it would accept one.
const RETRY_MILLISECONDS = 1000;
const GESTURES_OF_NOTIFICATION: ReadonlyMap<number, readonly TrayGesture[]> = new Map([
  [TrayNotification.keySelect, [TrayGesture.doubleClick]],
  [TrayNotification.contextMenu, [TrayGesture.contextMenu]],
  [TrayNotification.middleUp, [TrayGesture.middleClick]]
]);

/** Input told by the shell's own messages as they arrive: nothing is polled while the icon is registered. */
export function createShellInput({ native, listen, owner, schedule, isMissing, forget, maintain, deliver }: {
  readonly native: TrayNative;
  readonly listen: NonNullable<TrayNative["listen"]>;
  readonly owner: bigint;
  readonly schedule: TrayScheduler;

  /** The icon should be in the tray and is not. */
  readonly isMissing: () => boolean;

  /** The shell restarted, so it has no icon. */
  readonly forget: () => void;
  readonly maintain: () => void;
  readonly deliver: (messages: readonly TrayMessage[]) => void;
}) {
  let stopRetrying: (() => void) | null = null;
  let isDoubleClick = false;

  function stop() {
    stopRetrying?.();
    stopRetrying = null;
  }

  function settle() {
    if (!isMissing()) {
      stop();
      return;
    }

    stopRetrying ??= schedule({
      milliseconds: RETRY_MILLISECONDS,
      onTick: maintain
    });
  }

  listen(owner, {
    onMessage: message => deliver([message]),
    onShellChange(change) {
      const isRestart = change === TrayShellChange.TASKBAR_CREATED;
      if (isRestart) {
        forget();
      }

      maintain();
    }
  });

  const input: TrayInput = {
    start: settle,
    stop,
    settle,
    discard() {
      native.readMessages(owner);
    },
    gesturesOf({ notification }) {
      // The shell says a press was the second of a double click before it says the click.
      const isSecondPress = notification === TrayNotification.leftDoubleClick;
      if (isSecondPress) {
        isDoubleClick = true;
        return [];
      }

      const isSelect = notification === TrayNotification.select;
      if (!isSelect) {
        return GESTURES_OF_NOTIFICATION.get(notification) ?? [];
      }

      const gestures = isDoubleClick ? [TrayGesture.click, TrayGesture.doubleClick] : [TrayGesture.click];
      isDoubleClick = false;
      return gestures;
    },
    isReported: () => false
  };
  return input;
}
