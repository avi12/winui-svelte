import type { NotificationControlKind } from "#src/app/notifications/notification-content.js";
import type {
  NotificationButtonStyle,
  NotificationChoice,
  NotificationProgress,
  NotificationScenario,
  NotificationSound
} from "#src/app/notifications/notify.js";
import type { PictureSource } from "#src/winrt/picture-source.js";

/** The three values of `Notification.permission`. */
export const NotificationPermission = {
  DEFAULT: "default",
  GRANTED: "granted",
  DENIED: "denied"
} as const;

/** One of the values of `NotificationPermission`. */
export type NotificationPermission = (typeof NotificationPermission)[keyof typeof NotificationPermission];

/** When a scheduled notification shows: milliseconds since 1970, as `Date.now()` counts. */
export class TimestampTrigger {
  readonly timestamp: number;

  constructor(timestamp: number) {
    this.timestamp = timestamp;
  }
}

/** A button of the standard `actions` list. */
export interface NotificationAction {
  readonly action: string;
  readonly title: string;
  readonly icon?: PictureSource;
}

/**
 * A control beyond the standard `actions`: a button with a style, a text box
 * or a selection. WinUI-only; a browser ignores the option.
 */
export type NotificationButton =
  | {
    readonly type?: typeof NotificationControlKind.BUTTON;
    readonly action: string;
    readonly title: string;
    readonly style?: NotificationButtonStyle;
    readonly tooltip?: string;
    readonly icon?: PictureSource;

    /** The `id` of a `text-input` or `selection`; the button then sends what it holds. */
    readonly inputId?: string;
  }
  | {
    readonly type: typeof NotificationControlKind.TEXT_INPUT;
    readonly id: string;
    readonly placeholder?: string;
    readonly title?: string;
  }
  | {
    readonly type: typeof NotificationControlKind.SELECTION;
    readonly id: string;
    readonly title?: string;
    readonly items: readonly NotificationChoice[];
    readonly selectedItem?: string;
  };

/**
 * What Windows adds to the standard `NotificationOptions`. Every member is
 * optional and a browser ignores it; the standard behaviour is the same when
 * none is given. They autocomplete only where this module is imported.
 */
export interface NotificationExtras {
  /** Controls beyond `actions`; all of them come after the `actions` buttons. */
  readonly buttons?: readonly NotificationButton[];

  /** A progress bar; change it later with `notification.update`. Needs a tag, which is made up when you give none. */
  readonly progress?: NotificationProgress;

  /** How urgent it is; `requireInteraction` alone means `reminder`. */
  readonly scenario?: NotificationScenario;

  /** When Windows removes it from the notification center, as a `Date` or milliseconds since 1970. */
  readonly expiration?: Date | number;

  /** With `tag`, the collection a notification replaces within; `web` by default. */
  readonly group?: string;

  /** A wide picture across the top; `image` is the one inside. */
  readonly hero?: string;

  /** A system sound; `silent: true` wins. */
  readonly audio?: NotificationSound;

  /** Small text naming the source, at the bottom. */
  readonly attribution?: string;

  /**
   * Shows the notification at a moment, even if the app has exited by then
   * (`new TimestampTrigger(Date.now() + 60_000)`). Only a process with package
   * identity can schedule; without it the constructor throws `NotSupportedError`.
   */
  readonly showTrigger?: TimestampTrigger;
}

/** The standard options of `new Notification(title, options)`, with the extras. */
export interface NotificationInit extends NotificationExtras {
  readonly body?: string;
  readonly tag?: string;
  readonly icon?: PictureSource;
  readonly image?: PictureSource;
  readonly badge?: string;
  readonly data?: unknown;
  readonly dir?: "auto" | "ltr" | "rtl";
  readonly lang?: string;
  readonly renotify?: boolean;
  readonly silent?: boolean | null;
  readonly requireInteraction?: boolean;
  readonly timestamp?: number;
  readonly vibrate?: number | readonly number[];
  readonly actions?: readonly NotificationAction[];
}
