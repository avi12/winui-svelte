import { balloons } from "#src/tray/icon/balloons.js";
import { bounds } from "#src/tray/events/bounds.js";
import type { ButtonSample, NotifyData, NotifyOperation, PointerSample, ScreenRect, TrayIdentity, TrayMessage, TrayNative } from "#src/tray/native.js";
import { NotifyOperation as Operation } from "#src/tray/native.js";
import { createTrayCore } from "#src/tray/tray-core.js";
import type { TrayIconOptions } from "#src/tray/tray-core.js";
import type { ThemedIconExtra } from "#src/tray/icon/tray-extras.js";

// The tray against a fake Win32 layer: no shell, no input. The fake records
// every call and answers from fields a test sets.
export 
const OWNER = 77n;

export const ICON_RECT: ScreenRect = {
  left: 100,
  top: 100,
  right: 132,
  bottom: 132
};

export const MAINTENANCE_TICKS = 33;

export const RELEASED: ButtonSample = {
  isDown: false,
  wasPressed: false
};

export const DOWN: ButtonSample = {
  isDown: true,
  wasPressed: true
};

class FakeNative implements TrayNative {
  readonly calls: string[] = [];
  readonly notifications: {
    operation: NotifyOperation;
    data: NotifyData;
  }[] = [];
  rect: ScreenRect | null = ICON_RECT;
  isLight = false;
  size = 16;
  isShellAlive = true;
  pointer: PointerSample = {
    x: 0,
    y: 0,
    left: RELEASED,
    right: RELEASED,
    middle: RELEASED,
    isOnTray: false
  };
  messages: TrayMessage[] = [];
  isReceivingMessages = false;
  private nextIcon = 1n;

  readMessages(owner: bigint) {
    this.calls.push(`readMessages ${owner}`);
    const taken = this.messages;
    this.messages = [];
    return taken;
  }

  createOwnerWindow() {
    this.calls.push("createOwnerWindow");
    return OWNER;
  }

  destroyWindow(hwnd: bigint) {
    this.calls.push(`destroyWindow ${hwnd}`);
  }

  loadIcon({ path, size }: {
    path: string;
    size: number;
  }) {
    this.calls.push(`loadIcon ${path} ${size}`);
    return this.nextIcon++;
  }

  destroyIcon(icon: bigint) {
    this.calls.push(`destroyIcon ${icon}`);
  }

  iconSize() {
    return this.size;
  }

  notify({ operation, data }: {
    operation: NotifyOperation;
    data: NotifyData;
  }) {
    this.notifications.push({
      operation,
      data
    });
    const isAdd = operation === Operation.add;
    if (isAdd) {
      this.rect = ICON_RECT;
    }

    return this.isShellAlive || isAdd;
  }

  iconRect(_identity: TrayIdentity) {
    return this.rect;
  }

  readPointer() {
    return this.pointer;
  }

  focusWindow(hwnd: bigint) {
    this.calls.push(`focusWindow ${hwnd}`);
    return true;
  }

  allowForeground() {
    this.calls.push("allowForeground");
  }

  operations() {
    return this.notifications.map(({ operation }) => operation);
  }
}

function noop() {}

/** A tray core over the fake Win32 layer. */
export function start(options: Partial<TrayIconOptions> = {}) {
  const native = new FakeNative();
  const clock = { time: 0 };
  const themedIcon: ThemedIconExtra = {
    kind: "themedIcon",
    createReader: () => () => native.isLight
  };
  let tick = noop;
  let isStopped = false;
  const intervals: number[] = [];
  let stops = 0;
  const handle = createTrayCore({
    icon: "a.ico",
    ...options,
    extras: [balloons, bounds, themedIcon],
    native,
    now: () => clock.time,
    schedule({ onTick, milliseconds }) {
      tick = onTick;
      intervals.push(milliseconds);
      return () => {
        isStopped = true;
        stops += 1;
      };
    }
  });
  return {
    native,
    clock,
    handle,
    tick: () => tick(),
    isStopped: () => isStopped,
    intervals,
    stops: () => stops
  };
}
