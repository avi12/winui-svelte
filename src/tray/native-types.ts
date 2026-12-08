import type { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import type { PointerButton } from "#src/win32/win32-key-state.js";

/** The Shell_NotifyIcon operations. */
export const NotifyOperation = {
  add: 0,
  modify: 1,
  remove: 2,
  setVersion: 4
} as const;

/** One of `NotifyOperation`'s values. */
export type NotifyOperation = typeof NotifyOperation[keyof typeof NotifyOperation];

/** The icon in a balloon's title. */
export const BalloonIcon = {
  none: 0,
  info: 1,
  warning: 2,
  error: 3
} as const;

/** One of `BalloonIcon`'s values. */
export type BalloonIcon = typeof BalloonIcon[keyof typeof BalloonIcon];

/** How the shell tells one tray icon from another: the owner window and an id, or a GUID. */
export interface TrayIdentity {
  readonly owner: bigint;
  readonly id: number;
  readonly guid: string | null;
}

/** A balloon the shell shows over the tray icon. */
export interface Balloon {
  readonly title: string;
  readonly body: string;
  readonly icon: BalloonIcon;
  readonly isSilent: boolean;
}

/** Writes the balloon fields of a NOTIFYICONDATAW; the `balloons` extra supplies it. */
export type BalloonWriter = (options: {
  memory: DynComRawMemory;
  balloon: Balloon;
}) => void;

/** What one Shell_NotifyIcon call carries. */
export interface NotifyData {
  readonly identity: TrayIdentity;
  readonly icon: bigint;
  readonly tooltip: string;
  readonly balloon: Balloon | null;
}

/** The shell's notification codes in the low word of a version 4 callback message. */
export const TrayNotification = {
  select: 0x400,
  keySelect: 0x401,
  contextMenu: 0x7b,
  balloonShow: 0x402,
  balloonTimeout: 0x404,
  balloonUserClick: 0x405,
  popupOpen: 0x406,
  popupClose: 0x407,
  mouseMove: 0x200,
  leftDown: 0x201,
  leftUp: 0x202,
  rightDown: 0x204,
  rightUp: 0x205,
  middleDown: 0x207,
  middleUp: 0x208
} as const;

/** One callback message the shell posted for the icon: its code and the anchor in screen pixels. */
export interface TrayMessage {
  readonly notification: number;
  readonly x: number;
  readonly y: number;
}

/** A rectangle in screen pixels. */
export interface ScreenRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** One mouse button as read by polling. */
export interface ButtonSample {
  /** Held down now. */
  readonly isDown: boolean;

  /** Pressed since the last read, even if already released (a click shorter than the poll). */
  readonly wasPressed: boolean;
}

/** The pointer and its buttons at one moment. */
export interface PointerSample extends Readonly<Record<PointerButton, ButtonSample>> {
  readonly x: number;
  readonly y: number;

  /** The pointer is over the taskbar or the overflow flyout, where tray icons live. */
  readonly isOnTray: boolean;
}

/**
 * Every Win32 call the tray makes, behind one interface so the rest of the
 * tray is pure logic that a test drives with a fake. It only reads the
 * pointer and the buttons; nothing here sends input.
 */
export interface TrayNative {
  /** A hidden top-level window that owns the icon. */
  createOwnerWindow(): bigint;
  destroyWindow(hwnd: bigint): void;

  /** Loads an .ico file at `size` pixels square; 0n when it cannot. */
  loadIcon(options: {
    path: string;
    size: number;
  }): bigint;
  destroyIcon(icon: bigint): void;

  /** Pixels of a tray icon at the system scale. */
  iconSize(): number;
  notify(options: {
    operation: NotifyOperation;
    data: NotifyData;
  }): boolean;

  /** Where the shell draws the icon; null when it has none (not added, hidden, or the shell restarted). */
  iconRect(identity: TrayIdentity): ScreenRect | null;
  readPointer(): PointerSample;

  /** Takes the callback messages the shell posted to `owner` since the last call. */
  readMessages(owner: bigint): TrayMessage[];

  /**
   * True when `readMessages` hears the shell's own messages for the icon. The shell sends the context-menu
   * message when a menu may open, after it has handled the click, so that is when a menu is shown;
   * without it the menu opens from the polled right click.
   */
  readonly isReceivingMessages?: boolean;

  /** Leaves the pointer reading that icons of one process share; `readPointer` is not called after. */
  stopReadingPointer?(): void;

  /**
   * Makes `hwnd` the foreground window. A process that was not just given the
   * foreground (a tray click it polled for rather than received) is refused by
   * a plain SetForegroundWindow, so this joins the foreground thread's input
   * state for the call. It sends no input.
   *
   * @returns True when `hwnd` ended in front. A popup menu needs it: a menu
   * whose owner is not in front is not dismissed by a click elsewhere.
   */
  focusWindow(hwnd: bigint): boolean;

  /**
   * Lets any process take the foreground until the next input event, so the
   * process a click starts or signals (the window of the app) is not refused
   * by Windows' foreground lock. Only a process that itself may take the
   * foreground can grant it: the one that received a menu pick.
   */
  allowForeground(): void;
}

/** What the tray menu needs to place its window: the work area of a monitor. */
export interface TrayWorkArea {
  /** The work area (the display less the taskbar) of the monitor nearest the point. */
  workAreaAt(point: {
    x: number;
    y: number;
  }): ScreenRect;
}
