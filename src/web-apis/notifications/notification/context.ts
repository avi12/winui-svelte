import type { NotificationBackend, NotificationIdentity } from "#src/app/notifications/notify.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import type { Notification } from "#src/web-apis/notifications/notification/instance.js";
import { type NotificationInit, NotificationPermission } from "#src/web-apis/notifications/notification/types.js";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const TOKEN_ARGUMENT = "webNotification";

export const ACTION_ARGUMENT = "action";

export const DEFAULT_GROUP = "web";

export const MAX_ACTIONS = 5;

const ADDRESS_PATTERN = /^(?:https?|file|ms-appx|ms-appdata):/iu;

/** What `installNotification` takes. */
export interface NotificationInstallOptions {
  /** The name and icon file Windows shows for an unpackaged app; both or none. */
  readonly identity?: NotificationIdentity;

  /** The id `runWindow` and the window take, so the app's toasts are not Node's. */
  readonly appUserModelId?: string;

  /** Stands in for the Windows App SDK; the tests give one. */
  readonly backend?: NotificationBackend;

  /** The registration state to share with `notify`; the tests give their own. */
  readonly state?: { isRegistered: boolean };
}

/**
 * The state of the installed Notification API.
 *
 */
export interface NotificationContext {
  readonly backend: NotificationBackend;
  readonly state: { isRegistered: boolean };
  readonly identity: Partial<NotificationIdentity>;
  readonly appUserModelId: string | undefined;
  readonly live: Map<string, Notification>;
  readonly byTag: Map<string, Notification>;
  permission: NotificationPermission;
  nextToken: number;
}

export let context: NotificationContext | undefined;

/** Replaces this module's `context`. */
export function setContext(value: NotificationContext | undefined) {
  context = value;
}

/**
 * The installed state; throws before the install.
 *
 */
export function requireContext() {
  if (!context) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "Notification is not installed: call installNotification() first"
    });
  }

  return context;
}

function addressOf(reference: string) {
  const isAddress = ADDRESS_PATTERN.test(reference);
  return isAddress ? reference : pathToFileURL(path.resolve(reference)).href;
}

/**
 * The address of an optional resource.
 *
 */
export function optionalAddress(reference: string | undefined) {
  const isGiven = reference !== undefined && reference !== "";
  return isGiven ? { value: addressOf(reference) } : undefined;
}

/**
 * The options with the defaults of the specification.
 *
 */
export function withStandardDefaults(options: NotificationInit) {
  return {
    body: options.body ?? "",
    tag: options.tag ?? "",
    icon: options.icon ?? "",
    image: options.image ?? "",
    badge: options.badge ?? "",
    data: options.data ?? null,
    dir: options.dir ?? "auto",
    lang: options.lang ?? "",
    renotify: options.renotify ?? false,
    silent: options.silent ?? null,
    requireInteraction: options.requireInteraction ?? false,
    timestamp: options.timestamp ?? Date.now(),
    vibrate: [options.vibrate ?? []].flat(),
    actions: options.actions?.slice(0, MAX_ACTIONS) ?? []
  };
}

/**
 * The icon fields of a toast.
 *
 */
export function iconField(reference: string | undefined) {
  const address = optionalAddress(reference);
  return address === undefined ? {} : { iconUri: address.value };
}

/**
 * A timestamp in milliseconds.
 *
 */
export function millisecondsOf(moment: Date | number) {
  return moment instanceof Date ? moment.getTime() : moment;
}

/**
 * The permission as it stands, without asking.
 *
 */
export function currentPermission(known: NotificationContext) {
  const isRegisteredElsewhere = known.permission === NotificationPermission.DEFAULT && known.state.isRegistered;
  return isRegisteredElsewhere ? NotificationPermission.GRANTED : known.permission;
}
