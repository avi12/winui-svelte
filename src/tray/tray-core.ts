import { TrayExtraKind } from "#src/tray/icon/tray-extras.js";
import { createClickDetector, TrayGesture } from "./events/click-detector.ts";
import type { TrayPointerEvent } from "./events/click-detector.ts";
import { NotifyOperation } from "./native.ts";
import type { Balloon, PointerSample, TrayIdentity, TrayMessage } from "./native.ts";
import type { ThemedIconExtra, TrayChanges, TrayContext, TrayExtra, TrayHandle } from "./icon/tray-extras.ts";
import type { CoreOptions, TrayIconImage } from "#src/tray/core/core-types.js";
import { BLOCKING_MILLISECONDS, DISMISSAL_ECHO_MILLISECONDS, DOUBLE_CLICK_MILLISECONDS, FAST_POLL_MILLISECONDS, FIRST_ID, GESTURE_OF_NOTIFICATION, guidSchema, HANDLER_OF_GESTURE, MAINTENANCE_MILLISECONDS, MESSAGE_ECHO_MILLISECONDS, NO_ICON, NOTIFICATION_EVENTS, SLOW_POLL_MILLISECONDS } from "#src/tray/core/core-timing.js";

export { DISMISSAL_ECHO_MILLISECONDS } from "#src/tray/core/core-timing.js";

export { TrayBalloonIcon } from "#src/tray/core/core-types.js";
export type { BalloonOptions, TrayEventButton, TrayIconChanges, TrayIconHandle, TrayIconImage, TrayIconOptions, TrayNotificationEvent, TrayScheduler } from "#src/tray/core/core-types.js";

let nextId = FIRST_ID;

// The icons alive in this process, so the process can remove them all.
const liveIcons = new Set<() => void>();

/** Removes every tray icon this process made: for process exit, so none is left as a ghost. */
export function removeAllTrayIcons() {
  for (const remove of liveIcons) {
    remove();
  }
}

function pathOf({ image, isLight }: {
  image: TrayIconImage;
  isLight: boolean;
}) {
  const isSingle = typeof image === "string";
  if (isSingle) {
    return image;
  }

  return isLight ? image.forLightTaskbar : image.forDarkTaskbar;
}

function isThemedIcon(extra: TrayExtra): extra is ThemedIconExtra {
  return extra.kind === TrayExtraKind.THEMED_ICON;
}

/**
 * The tray icon with its Win32 layer and its clock handed in, and only the extras given: `balloons`
 * adds `notify`, `bounds` adds `bounds`, `themedIcon` lets `icon` follow the taskbar theme. Use
 * `createTrayIcon` in an app (it has all three); a test calls this with fakes.
 */
export function createTrayCore<const Extras extends readonly TrayExtra[]>(options: CoreOptions<Extras>) {
  const { native } = options;
  const readIsLight = options.extras.find(isThemedIcon)?.createReader() ?? (() => false);
  const guid = options.guid === undefined ? null : guidSchema.parse(options.guid);
  const identity: TrayIdentity = {
    owner: native.createOwnerWindow(),
    id: nextId++,
    guid
  };
  let image: TrayIconImage = options.icon;
  let tooltip = options.tooltip ?? "";
  let isVisible = options.isVisible ?? true;
  let isLight = readIsLight();
  let iconSize = native.iconSize();
  let icon = NO_ICON;
  let isRegistered = false;
  let isRemoved = false;
  let tick = 0;
  let pollMilliseconds = SLOW_POLL_MILLISECONDS;
  const polledAt = new Map<TrayGesture, number>();
  let menuClosedAt = -DISMISSAL_ECHO_MILLISECONDS;
  let pendingMessages: TrayMessage[] = [];
  const detector = createClickDetector({
    now: options.now,
    doubleClickMilliseconds: DOUBLE_CLICK_MILLISECONDS,
    onGesture(event) {
      const isMenu = event.gesture === TrayGesture.contextMenu;
      const isLeftToTheShell = isMenu && native.isReceivingMessages === true;
      if (isLeftToTheShell) {
        return;
      }

      polledAt.set(event.gesture, options.now());

      if (!isMenu) {
        native.allowForeground();
      }

      handle(event);
    }
  });

  // A handler can block (a popup menu is modal), and what the shell sent and the buttons pressed meanwhile
  // belong to the interaction it was handling: the click that opened the menu and the one that dismissed it.
  // Delivered afterwards they open the menu again, so they are read and dropped. A handler that returns at
  // once left nothing behind, and what arrives next is a new click.
  function handle(event: TrayPointerEvent) {
    const startedAt = options.now();
    options[HANDLER_OF_GESTURE[event.gesture]]?.(event);
    const isBlocked = options.now() - startedAt >= BLOCKING_MILLISECONDS;
    if (!isBlocked) {
      return false;
    }

    native.readMessages(identity.owner);
    native.readPointer();
    pendingMessages = [];
    menuClosedAt = options.now();
    return true;
  }

  function loadCurrent() {
    return native.loadIcon({
      path: pathOf({
        image,
        isLight
      }),
      size: iconSize
    });
  }

  function send({ operation, balloon = null }: {
    operation: NotifyOperation;
    balloon?: Balloon | null;
  }) {
    return native.notify({
      operation,
      data: {
        identity,
        icon,
        tooltip,
        balloon
      }
    });
  }

  function add() {
    icon = loadCurrent();
    isRegistered = send({ operation: NotifyOperation.add });

    if (isRegistered) {
      send({ operation: NotifyOperation.setVersion });
    }
  }

  function take() {
    send({ operation: NotifyOperation.remove });
    isRegistered = false;
  }

  function swapIcon() {
    const previous = icon;
    icon = loadCurrent();
    send({ operation: NotifyOperation.modify });

    const isReplacing = previous !== NO_ICON;
    if (isReplacing) {
      native.destroyIcon(previous);
    }
  }

  function maintain() {
    const isNextLight = readIsLight();
    const nextSize = native.iconSize();
    const isThemed = typeof image !== "string" && isNextLight !== isLight;
    const isResized = nextSize !== iconSize;
    isLight = isNextLight;
    iconSize = nextSize;

    if (!isVisible) {
      return;
    }

    const isGone = isRegistered && native.iconRect(identity) === null && !send({
      operation: NotifyOperation.modify
    });
    if (isGone) {
      isRegistered = false;
    }

    if (!isRegistered) {
      add();
      return;
    }

    const isStale = isThemed || isResized;
    if (isStale) {
      swapIcon();
    }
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
    stopTimer();
    stopTimer = startTimer();
  }

  function isEchoOf(gesture: TrayGesture) {
    const now = options.now();
    const polled = polledAt.get(gesture);
    const isPolledEcho = polled !== undefined && now - polled < MESSAGE_ECHO_MILLISECONDS;
    const isDismissalEcho = gesture === TrayGesture.contextMenu && now - menuClosedAt < DISMISSAL_ECHO_MILLISECONDS;
    return isPolledEcho || isDismissalEcho;
  }

  function announce({ notification, x, y }: TrayMessage) {
    const described = NOTIFICATION_EVENTS.get(notification);
    if (described === undefined) {
      return;
    }

    options[described.handler]?.({
      x,
      y,
      button: described.button
    });
  }

  // One handler of the app that throws must not cost the others their events, the menu above all.
  function deliverMessages() {
    const messages = pendingMessages;
    pendingMessages = native.readMessages(identity.owner);
    const failures: unknown[] = [];
    for (const message of messages) {
      try {
        announce(message);
      } catch (error) {
        failures.push(error);
      }
    }

    for (const { notification, x, y } of messages) {
      const gesture = GESTURE_OF_NOTIFICATION.get(notification);
      const isKnown = gesture !== undefined;
      if (!isKnown) {
        continue;
      }

      const isEcho = isEchoOf(gesture);
      if (isEcho) {
        continue;
      }

      native.allowForeground();
      const isBlocked = handle({
        gesture,
        x,
        y
      });
      if (isBlocked) {
        break;
      }
    }

    const [failure] = failures;
    if (failure !== undefined) {
      throw failure;
    }
  }

  function poll() {
    tick++;
    const isMaintenanceTick = tick % Math.ceil(MAINTENANCE_MILLISECONDS / pollMilliseconds) === 0;
    if (isMaintenanceTick) {
      maintain();
    }

    const sample = native.readPointer();
    const isLookingForIcon = isRegistered && sample.isOnTray;
    detector.feed({
      sample,
      rect: isLookingForIcon ? native.iconRect(identity) : null
    });
    deliverMessages();
    pace(sample);
  }

  function remove() {
    if (isRemoved) {
      return;
    }

    isRemoved = true;
    stopTimer();
    liveIcons.delete(remove);

    if (isRegistered) {
      take();
    }

    const hasIcon = icon !== NO_ICON;
    if (hasIcon) {
      native.destroyIcon(icon);
    }

    native.destroyWindow(identity.owner);
    native.stopReadingPointer?.();
  }

  if (isVisible) {
    add();
  }

  function noStop() {}

  function startTimer() {
    return options.schedule({
      milliseconds: pollMilliseconds,
      onTick: poll
    });
  }

  let stopTimer = isVisible ? startTimer() : noStop;
  liveIcons.add(remove);
  const context: TrayContext = {
    send,
    isRegistered: () => isRegistered,
    iconRect: () => native.iconRect(identity)
  };
  const base = {
    update(changes: TrayChanges<Extras>) {
      if (isRemoved) {
        return;
      }

      const isImageChanged = changes.icon !== undefined && changes.icon !== image;
      const isTooltipChanged = changes.tooltip !== undefined && changes.tooltip !== tooltip;
      const isVisibilityChanged = changes.isVisible !== undefined && changes.isVisible !== isVisible;
      image = changes.icon ?? image;
      tooltip = changes.tooltip ?? tooltip;
      isVisible = changes.isVisible ?? isVisible;

      if (isVisibilityChanged) {
        if (isVisible) {
          add();
          stopTimer = startTimer();
        } else {
          take();
          stopTimer();
          stopTimer = noStop;
        }

        return;
      }

      if (!isRegistered) {
        return;
      }

      if (isImageChanged) {
        swapIcon();
      } else if (isTooltipChanged) {
        send({ operation: NotifyOperation.modify });
      }
    },
    remove,
    get isRegistered() {
      return isRegistered;
    }
  };
  const added = options.extras.flatMap(extra => "extend" in extra ? [extra.extend(context)] : []);
  return Object.assign(base, ...added) as TrayHandle<Extras>;
}
