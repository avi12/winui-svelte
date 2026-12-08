import type { Notification } from "#src/web-apis/notifications/notification/instance.js";

/** A `click` on a notification or one of its buttons. */
export class NotificationClickEvent extends Event {
  /** The notification that was clicked. */
  readonly notification: Notification;

  /** The `action` of the button that was clicked, or an empty string for the notification itself. WinUI-only. */
  readonly action: string;

  /** What the user typed or chose, by input `id`. WinUI-only; empty without inputs. */
  readonly userInput: Readonly<Record<string, string>>;

  constructor(type: string, init: {
    notification: Notification;
    action: string;
    userInput: Readonly<Record<string, string>>;
  }) {
    super(type);
    this.notification = init.notification;
    this.action = init.action;
    this.userInput = init.userInput;
  }
}
