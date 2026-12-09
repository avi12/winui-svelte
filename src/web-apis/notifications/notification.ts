import { windowsNotificationSource } from "#src/app/notifications/notification-source.js";
import { notifierState } from "#src/app/notifications/notify.js";
import { defineProperty } from "#src/web-apis/install.js";
import {
  context,
  currentPermission,
  type NotificationContext,
  type NotificationInstallOptions,
  requireContext,
  setContext
} from "#src/web-apis/notifications/notification/context.js";
import { Notification } from "#src/web-apis/notifications/notification/instance.js";
import {
  type NotificationExtras,
  NotificationPermission,
  TimestampTrigger
} from "#src/web-apis/notifications/notification/types.js";
import { PermissionName, PermissionStateName, registerPermission } from "#src/web-apis/system/permissions.js";

export type {
  NotificationAction,
  NotificationButton,
  NotificationExtras,
  NotificationInit,
} from "#src/web-apis/notifications/notification/types.js";
export { NotificationPermission, TimestampTrigger } from "#src/web-apis/notifications/notification/types.js";
export type { NotificationInstallOptions } from "#src/web-apis/notifications/notification/context.js";
export { NotificationClickEvent } from "#src/web-apis/notifications/notification/click-event.js";
export { Notification } from "#src/web-apis/notifications/notification/instance.js";

declare global {
  // The extras join the standard options wherever this module is imported.
  interface NotificationOptions extends NotificationExtras {}
}

/**
 * The notification members of a `ServiceWorkerRegistration`, for code that
 * lists the notifications it showed. There is no service worker here:
 * `notificationRegistration()` is the object to hand such code.
 */
export class NotificationRegistration {
  /**
   * The notifications this run showed that Windows still holds (on screen or
   * in the notification center), so one the user dismissed is not listed.
   * One an earlier run showed is not listed either: `Notification.closeAll()`
   * removes those. A scheduled notification is listed once it has shown, which
   * only the platform knows, so it is not listed here.
   *
   * @param filter - Only the notifications with this `tag`.
   * @returns The notifications.
   */
  async getNotifications(filter: { tag?: string } = {}) {
    const known = requireContext();
    const listed = await known.backend.list();
    const ids = new Set(listed.map(item => item.id));
    return [...known.live.values()].filter(notification => {
      const isTagMatch = filter.tag === undefined || filter.tag === "" || notification.tag === filter.tag;
      return isTagMatch && notification.isListedIn(ids);
    });
  }
}

/**
 * The registration that lists the notifications; needs `installNotification()`.
 *
 * @returns The registration.
 */
export function notificationRegistration() {
  requireContext();
  return new NotificationRegistration();
}

/**
 * Defines `globalThis.Notification` and `TimestampTrigger`, and answers the Permissions API's
 * `notifications`. Nothing is defined until this is called; call it on the
 * thread the app's code runs on.
 *
 * @param options - The app's identity for Windows, and test stand-ins.
 * @returns The function that takes it away again.
 */
export function installNotification(options: NotificationInstallOptions = {}) {
  const previousContext = context;
  const installed: NotificationContext = {
    backend: options.backend ?? windowsNotificationSource(),
    state: options.state ?? notifierState,
    identity: options.identity ?? {},
    appUserModelId: options.appUserModelId,
    live: new Map(),
    byTag: new Map(),
    permission: NotificationPermission.DEFAULT,
    nextToken: 1
  };
  setContext(installed);
  const uninstallNotification = defineProperty({
    name: "Notification",
    value: Notification
  });
  const uninstallTrigger = defineProperty({
    name: "TimestampTrigger",
    value: TimestampTrigger
  });
  const unregister = registerPermission({
    name: PermissionName.NOTIFICATIONS,
    provider: {
      state() {
        const permission = currentPermission(installed);
        const isUndecided = permission === NotificationPermission.DEFAULT;
        if (isUndecided) {
          return PermissionStateName.PROMPT;
        }

        return permission;
      }
    }
  });
  return () => {
    unregister();
    uninstallTrigger();
    uninstallNotification();
    setContext(previousContext);
  };
}
