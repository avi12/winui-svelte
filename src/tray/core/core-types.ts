import type { TrayPointerEvent } from "#src/tray/events/click-detector.js";
import type { ScreenRect, TrayNative } from "#src/tray/native.js";
import type { TrayExtra } from "#src/tray/icon/tray-extras.js";
import type { ImageOf } from "#src/tray/icon/tray-extras.js";
import type { PictureSource, TaskbarPictures } from "#src/winrt/picture-source.js";

/** The picture of a tray icon: one .ico path, or one for each taskbar theme. */
export type TrayIconImage = PictureSource<TaskbarPictures>;

/** Starts a repeating timer; returns what stops it. */
export type TrayScheduler = (options: {
  milliseconds: number;
  onTick: () => void;
}) => () => void;

/** The icon beside a balloon's title. */
export const TrayBalloonIcon = {
  NONE: "none",
  INFO: "info",
  WARNING: "warning",
  ERROR: "error"
} as const;

/** One of `TrayBalloonIcon`'s values. */
export type TrayBalloonIcon = (typeof TrayBalloonIcon)[keyof typeof TrayBalloonIcon];

/** The text of a balloon `notify` shows. */
export interface BalloonOptions {
  readonly title: string;
  readonly body?: string;
  readonly icon?: TrayBalloonIcon;
  readonly isSilent?: boolean;
}

/** What can change on a live tray icon. */
export interface TrayIconChanges {
  /** The icon of the tray button. */
  readonly icon?: TrayIconImage | undefined;
  /** The text shown when the pointer rests on the tray icon. */
  readonly tooltip?: string | undefined;
  /** Whether the icon shows in the tray. */
  readonly isVisible?: boolean | undefined;
}

/** What `createTrayIcon` takes. */
export interface TrayIconOptions extends TrayIconChanges {
  readonly icon: TrayIconImage;

  /**
   * Keeps the icon in the same place in the tray across runs, so the user's
   * "always show" choice sticks: a GUID that is yours alone and never changes.
   * The shell also ties it to the program's path, so a moved or unsigned
   * build can lose it.
   */
  readonly guid?: string | undefined;

  /** Told of a left click. */
  readonly onclick?: ((event: TrayPointerEvent) => void) | undefined;

  /** Told of a double click (after the second click's own `onclick`). */
  readonly ondoubleclick?: ((event: TrayPointerEvent) => void) | undefined;

  /** Told of a right click; the coordinates are where to put a menu. */
  readonly oncontextmenu?: ((event: TrayPointerEvent) => void) | undefined;

  /** Told of a middle click. */
  readonly onmiddleclick?: ((event: TrayPointerEvent) => void) | undefined;

  /** Told when Enter or Space selects the focused icon (the shell's NIN_KEYSELECT). */
  readonly onkeyselect?: ((event: TrayNotificationEvent) => void) | undefined;

  /** Told of a button press on the icon; `button` says which. */
  readonly onpointerdown?: ((event: TrayNotificationEvent) => void) | undefined;

  /** Told of a button release on the icon; `button` says which. */
  readonly onpointerup?: ((event: TrayNotificationEvent) => void) | undefined;

  /** Told while the pointer moves over the icon. */
  readonly onpointermove?: ((event: TrayNotificationEvent) => void) | undefined;

  /** Told when the pointer rests on the icon long enough for the shell to open its rich tooltip. */
  readonly onpointerenter?: ((event: TrayNotificationEvent) => void) | undefined;

  /** Told when the shell closes that rich tooltip because the pointer left. */
  readonly onpointerleave?: ((event: TrayNotificationEvent) => void) | undefined;

  /** Told when a balloon from `notify` appears. */
  readonly onballoonshow?: ((event: TrayNotificationEvent) => void) | undefined;

  /** Told when a balloon goes away unclicked. */
  readonly onballoontimeout?: ((event: TrayNotificationEvent) => void) | undefined;

  /** Told when the user clicks a balloon. */
  readonly onballoonclick?: ((event: TrayNotificationEvent) => void) | undefined;
}

/** The mouse button an event concerns. */
export type TrayEventButton = "left" | "right" | "middle";

/** The option a tray gesture is handled by. */
export type TrayEventHandlerName =
  | "onkeyselect" | "onpointerdown" | "onpointerup" | "onpointermove" | "onpointerenter"
  | "onpointerleave" | "onballoonshow" | "onballoontimeout" | "onballoonclick";

/** What the shell's notification messages tell: the pointer in screen pixels and the button, if any. */
export interface TrayNotificationEvent {
  readonly x: number;
  readonly y: number;
  readonly button: TrayEventButton | null;
}

/** The live tray icon `createTrayIcon` returns. */
export interface TrayIconHandle {
  /** Changes the picture, the tooltip or whether the icon shows. */
  update(changes: TrayIconChanges): void;

  /** Shows a balloon over the icon. Its events arrive as `onballoonshow`, `onballoontimeout` and `onballoonclick`. */
  notify(balloon: BalloonOptions): void;

  /** Takes the icon out of the tray and frees what it held. Safe to call twice. */
  remove(): void;

  /** The shell has the icon now. */
  readonly isRegistered: boolean;

  /** Where the shell draws the icon, in screen pixels; null when it does not. */
  bounds(): ScreenRect | null;
}

/** The tray icon's options, with its Win32 layer and clock. */
export interface CoreOptions<Extras extends readonly TrayExtra[]> extends Omit<TrayIconOptions, "icon"> {
  readonly icon: ImageOf<Extras>;
  readonly extras: Extras;
  readonly native: TrayNative;
  readonly schedule: TrayScheduler;
  readonly now: () => number;
}
