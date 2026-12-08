import { type NotificationInvocation, registerNotifier } from "#src/app/notifications/notify.js";
import {
  ACTION_ARGUMENT,
  currentPermission,
  type NotificationContext,
  TOKEN_ARGUMENT
} from "#src/web-apis/notifications/notification/context.js";
import { NotificationPermission } from "#src/web-apis/notifications/notification/types.js";
import { announcePermissionChange, PermissionName } from "#src/web-apis/system/permissions.js";
import { joinAppUserModel } from "#src/window/native.js";

/**
 * Asks for the notification permission once and answers what it is.
 *
 */
export async function resolvePermission(known: NotificationContext) {
  const current = currentPermission(known);
  const isDecided = current !== NotificationPermission.DEFAULT;
  if (isDecided) {
    return current;
  }

  const { backend } = known;
  const isUsable = backend.isSupported() && backend.isEnabled();
  known.permission = NotificationPermission.DENIED;

  if (isUsable) {
    try {
      const { appUserModelId } = known;
      const isNamed = appUserModelId !== undefined;
      if (isNamed) {
        joinAppUserModel(appUserModelId);
      }

      registerNotifier({
        source: backend,
        state: known.state,
        identity: known.identity,
        onInvoked: invocation => routeActivation({
          known,
          invocation
        })
      });
      known.permission = NotificationPermission.GRANTED;
    } catch {
      known.permission = NotificationPermission.DENIED;
    }
  }

  announcePermissionChange(PermissionName.NOTIFICATIONS);
  return known.permission;
}

function routeActivation({ known, invocation }: {
  known: NotificationContext;
  invocation: NotificationInvocation;
}) {
  const token = invocation.arguments.get(TOKEN_ARGUMENT);
  const notification = token === undefined ? undefined : known.live.get(token);
  const isUnknown = notification === undefined;
  if (isUnknown) {
    return;
  }

  const encodedAction = invocation.arguments.get(ACTION_ARGUMENT) ?? "";
  notification.activate({
    action: decodeURIComponent(encodedAction),
    readInput: invocation.readInput
  });
}
