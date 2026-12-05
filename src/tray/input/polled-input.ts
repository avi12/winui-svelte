import type { TrayInput } from "./tray-input.ts";
import { createClickDetector, TrayGesture } from "#src/tray/click-detector.js";
import type { TrayPointerEvent } from "#src/tray/click-detector.js";
import { TrayNotification } from "#src/tray/native.js";
import type { PointerSample, TrayIdentity, TrayMessage, TrayNative } from "#src/tray/native.js";
import type { TrayScheduler } from "#src/tray/tray-core.js";

// The fallback where the owner window cannot have a procedure (not x64). The pointer is read fast while it
// is over the taskbar, where an icon can be clicked, and slowly elsewhere: a click needs the pointer to
// arrive first, and a press that happened between two slow reads is still reported by the next
// (ButtonSample.wasPressed). A timer that wakes the thread 33 times a second costs about 2% of a core.
const FAST_POLL_MILLISECONDS = 30;
const SLOW_POLL_MILLISECONDS = 250;
const MAINTENANCE_MILLISECONDS = 1000;
const DOUBLE_CLICK_MILLISECONDS = 500;
const MESSAGE_ECHO_MILLISECONDS = 500;
const GESTURE_OF_NOTIFICATION: ReadonlyMap<number, TrayGesture> = new Map([
  [TrayNotification.select, TrayGesture.click],
  [TrayNotification.keySelect, TrayGesture.doubleClick],
  [TrayNotification.contextMenu, TrayGesture.contextMenu]
]);

/** Input read from the pointer and the buttons on a timer, with the shell's posted messages. */
export function createPolledInput({
  native, identity, schedule, now, isRegistered, maintain, deliver, onGesture
}: {
  readonly native: TrayNative;
  readonly identity: TrayIdentity;
  readonly schedule: TrayScheduler;
  readonly now: () => number;
  readonly isRegistered: () => boolean;
  readonly maintain: () => void;
  readonly deliver: (messages: readonly TrayMessage[]) => void;
  readonly onGesture: (event: TrayPointerEvent) => void;
}) {
  let tick = 0;
  let pollMilliseconds = SLOW_POLL_MILLISECONDS;
  let stopTimer: (() => void) | null = null;
  let pendingMessages: TrayMessage[] = [];
  const polledAt = new Map<TrayGesture, number>();
  const detector = createClickDetector({
    now,
    doubleClickMilliseconds: DOUBLE_CLICK_MILLISECONDS,
    onGesture(event) {
      polledAt.set(event.gesture, now());
      onGesture(event);
    }
  });

  function startTimer() {
    return schedule({
      milliseconds: pollMilliseconds,
      onTick: poll
    });
  }

  function stop() {
    stopTimer?.();
    stopTimer = null;
  }

  function pace(sample: PointerSample) {
    const isButtonHeld = sample.left.isDown || sample.right.isDown || sample.middle.isDown;
    const isActive = sample.isOnTray || isButtonHeld;
    const wanted = isActive ? FAST_POLL_MILLISECONDS : SLOW_POLL_MILLISECONDS;
    const isChanged = wanted !== pollMilliseconds;
    if (!isChanged) {
      return;
    }

    pollMilliseconds = wanted;
    stop();
    stopTimer = startTimer();
  }

  function poll() {
    tick++;
    const isMaintenanceTick = tick % Math.ceil(MAINTENANCE_MILLISECONDS / pollMilliseconds) === 0;
    if (isMaintenanceTick) {
      maintain();
    }

    const sample = native.readPointer();
    const isLookingForIcon = isRegistered() && sample.isOnTray;
    detector.feed({
      sample,
      rect: isLookingForIcon ? native.iconRect(identity) : null
    });
    // A message waits one poll, so that the poll that saw the same click has reported it. The next
    // ones are taken first: a handler may block, and `discard` then drops what it left behind.
    const messages = pendingMessages;
    pendingMessages = native.readMessages(identity.owner);
    deliver(messages);
    pace(sample);
  }

  const input: TrayInput = {
    start() {
      stopTimer = startTimer();
    },
    stop,
    settle() {},
    discard() {
      native.readMessages(identity.owner);
      native.readPointer();
      pendingMessages = [];
    },
    gesturesOf({ notification }) {
      const gesture = GESTURE_OF_NOTIFICATION.get(notification);
      return gesture === undefined ? [] : [gesture];
    },
    isReported(gesture) {
      const polled = polledAt.get(gesture);
      return polled !== undefined && now() - polled < MESSAGE_ECHO_MILLISECONDS;
    }
  };
  return input;
}
