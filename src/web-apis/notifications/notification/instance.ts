import { NotificationControlKind } from "#src/app/notifications/notification-content.js";
import {
  type NotificationControl,
  type NotificationProgress,
  type NotificationScenario,
  scheduleNotification,
  showNotification
} from "#src/app/notifications/notify.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import { NotificationClickEvent } from "#src/web-apis/notifications/notification/click-event.js";
import {
  ACTION_ARGUMENT,
  currentPermission,
  DEFAULT_GROUP,
  iconField,
  MAX_ACTIONS,
  millisecondsOf,
  type NotificationContext,
  optionalAddress,
  requireContext,
  TOKEN_ARGUMENT,
  withStandardDefaults
} from "#src/web-apis/notifications/notification/context.js";
import { resolvePermission } from "#src/web-apis/notifications/notification/permission.js";
import {
  type NotificationAction,
  type NotificationButton,
  type NotificationExtras,
  type NotificationInit,
  NotificationPermission
} from "#src/web-apis/notifications/notification/types.js";

/**
 * The web `Notification` over Windows app notifications. Events are
 * `show`, `click`, `close` and `error`. Windows reports no dismissal by the
 * user, so `close` fires for `close()` and for a replacement by `tag` only.
 */
export class Notification extends HandlerEventTarget {
  /** How many buttons are shown. */
  static readonly maxActions = MAX_ACTIONS;

  readonly title: string;
  readonly body: string;
  readonly tag: string;
  readonly icon: string;
  readonly image: string;
  readonly badge: string;
  readonly data: unknown;
  readonly dir: "auto" | "ltr" | "rtl";
  readonly lang: string;
  readonly renotify: boolean;
  readonly silent: boolean | null;
  readonly requireInteraction: boolean;
  readonly timestamp: number;
  readonly vibrate: readonly number[];
  readonly actions: readonly NotificationAction[];
  readonly buttons: readonly NotificationButton[];
  readonly scenario: NotificationScenario | undefined;
  readonly group: string;
  private readonly known: NotificationContext;
  private readonly token: string;
  private readonly wireTag: string;
  private readonly extras: NotificationExtras;
  private currentProgress: NotificationProgress | undefined;
  private sequence = 1;
  private platformId: number | undefined;
  private scheduled: { cancel(): void } | undefined;
  private isClosed = false;

  /**
   * Shows a notification once the permission is granted; before that an
   * `error` event fires. Ask with `Notification.requestPermission()` first.
   *
   * @param title - The first line.
   * @param options - The standard options and the WinUI extras.
   * @throws {TypeError} When `renotify` is set without a `tag`.
   */
  constructor(title: string, options: NotificationInit = {}) {
    super();
    this.known = requireContext();
    const { known } = this;
    this.token = String(known.nextToken);
    known.nextToken += 1;
    const standard = withStandardDefaults(options);
    this.title = title;
    this.body = standard.body;
    this.tag = standard.tag;
    this.icon = standard.icon;
    this.image = standard.image;
    this.badge = standard.badge;
    this.data = standard.data;
    this.dir = standard.dir;
    this.lang = standard.lang;
    this.renotify = standard.renotify;
    this.silent = standard.silent;
    this.requireInteraction = standard.requireInteraction;
    this.timestamp = standard.timestamp;
    this.vibrate = standard.vibrate;
    this.actions = standard.actions;
    this.buttons = options.buttons ?? [];
    this.group = options.group ?? DEFAULT_GROUP;
    this.scenario = options.scenario ?? (this.requireInteraction ? "reminder" : undefined);
    this.extras = options;
    this.currentProgress = options.progress;
    this.wireTag = this.tag === "" ? `web-${this.token}` : this.tag;
    const isRenotifyWithoutTag = this.renotify && this.tag === "";
    if (isRenotifyWithoutTag) {
      throw new TypeError("Notification: renotify requires a tag");
    }

    const isUnschedulable = options.showTrigger !== undefined && !known.backend.canSchedule();
    if (isUnschedulable) {
      throw domException({
        name: DomErrorName.NOT_SUPPORTED,
        message: "Notification: showTrigger needs a process with package identity"
      });
    }

    known.live.set(this.token, this);
    queueMicrotask(() => this.present());
  }

  /** The permission: `default` until `requestPermission`, then `granted` or `denied`. */
  static get permission() {
    return currentPermission(requireContext());
  }

  /**
   * Asks for the right to show notifications: registers the app with Windows
   * and reports `granted`, or `denied` when Windows refuses (notifications
   * unsupported for the process, switched off by the user or policy, or an
   * unpackaged app without an identity).
   *
   * @param callback - The old callback form; the promise is the current one.
   * @returns The permission.
   */
  static async requestPermission(callback?: (permission: NotificationPermission) => void) {
    const permission = await resolvePermission(requireContext());
    callback?.(permission);
    return permission;
  }

  /**
   * Removes every notification of this app from the screen and the
   * notification center, including ones an earlier run showed, and fires
   * `close` on those this run still holds. WinUI-only.
   */
  static async closeAll() {
    const known = requireContext();
    for (const notification of known.live.values()) {
      notification.close();
    }

    await known.backend.removeAll();
  }

  get onclick() {
    return this.getHandler("click");
  }

  set onclick(handler: EventListener | null) {
    this.setHandler({
      type: "click",
      handler
    });
  }

  get onshow() {
    return this.getHandler("show");
  }

  set onshow(handler: EventListener | null) {
    this.setHandler({
      type: "show",
      handler
    });
  }

  get onclose() {
    return this.getHandler("close");
  }

  set onclose(handler: EventListener | null) {
    this.setHandler({
      type: "close",
      handler
    });
  }

  get onerror() {
    return this.getHandler("error");
  }

  set onerror(handler: EventListener | null) {
    this.setHandler({
      type: "error",
      handler
    });
  }

  /** The progress bar as it stands now, if the notification has one. */
  get progress() {
    return this.currentProgress;
  }

  get [Symbol.toStringTag]() {
    return "Notification";
  }

  /** Removes the notification from the screen and the notification center, then fires `close`. */
  close() {
    if (this.isClosed) {
      return;
    }

    this.isClosed = true;
    this.forget();
    this.scheduled?.cancel();
    const { platformId } = this;
    const hasPlatformId = platformId !== undefined;
    if (hasPlatformId) {
      this.known.backend.remove(platformId).catch(() => undefined);
    }

    queueMicrotask(() => this.dispatchEvent(new Event("close")));
  }

  /**
   * Changes the progress bar in place, without showing the notification again.
   * WinUI-only; needs the notification to have been made with `progress`.
   *
   * @param changes - The fields of the bar to change.
   * @throws {DOMException} `InvalidStateError` without a bar or when closed, `NotFoundError` when Windows lost it.
   */
  async update(changes: { progress: NotificationProgress }) {
    const isUpdatable = this.currentProgress !== undefined && !this.isClosed;
    if (!isUpdatable) {
      throw domException({
        name: DomErrorName.INVALID_STATE,
        message: "Notification.update needs an open notification made with progress"
      });
    }

    const merged = {
      ...this.currentProgress,
      ...changes.progress
    };
    this.sequence += 1;
    const isFound = await this.known.backend.updateProgress({
      tag: this.wireTag,
      group: this.group,
      sequence: this.sequence,
      progress: merged
    });
    if (!isFound) {
      throw domException({
        name: DomErrorName.NOT_FOUND,
        message: "Windows no longer has this notification"
      });
    }

    this.currentProgress = merged;
  }

  /** Whether Windows still holds this notification, given the ids it listed; not for apps. */
  isListedIn(ids: ReadonlySet<number>) {
    const { platformId } = this;
    return platformId !== undefined && ids.has(platformId);
  }

  /** Called with a click on the notification; not for apps. */
  activate({ action, readInput }: {
    action: string;
    readInput: (id: string) => string | undefined;
  }) {
    const userInput: Record<string, string> = {};
    for (const id of this.inputIds()) {
      const value = readInput(id);
      const hasValue = value !== undefined;
      if (hasValue) {
        userInput[id] = value;
      }
    }

    this.isClosed = true;
    this.forget();
    this.dispatchEvent(
      new NotificationClickEvent("click", {
        notification: this,
        action,
        userInput
      })
    );
  }

  private inputIds() {
    return this.buttons.flatMap(button => {
      const hasInput = button.type === NotificationControlKind.TEXT_INPUT || button.type === NotificationControlKind.SELECTION;
      return hasInput ? [button.id] : [];
    });
  }

  private forget() {
    const { known } = this;
    known.live.delete(this.token);
    const isCurrent = this.tag !== "" && known.byTag.get(this.tagKey()) === this;
    if (isCurrent) {
      known.byTag.delete(this.tagKey());
    }
  }

  private tagKey() {
    return `${this.group}/${this.tag}`;
  }

  private argumentsFor(action: string | undefined) {
    const pairs = new Map([[TOKEN_ARGUMENT, this.token]]);
    const hasAction = action !== undefined;
    if (hasAction) {
      pairs.set(ACTION_ARGUMENT, encodeURIComponent(action));
    }

    return pairs;
  }

  private controls() {
    const standard = this.actions.map<NotificationControl>(item => ({
      kind: NotificationControlKind.BUTTON,
      title: item.title,
      arguments: this.argumentsFor(item.action),
      ...iconField(item.icon)
    }));
    const extra = this.buttons.map<NotificationControl>(button => {
      const isTextInput = button.type === NotificationControlKind.TEXT_INPUT;
      if (isTextInput) {
        return {
          kind: NotificationControlKind.TEXT_INPUT,
          id: button.id,
          ...button.placeholder === undefined ? {} : { placeholder: button.placeholder },
          ...button.title === undefined ? {} : { title: button.title }
        };
      }

      const isSelection = button.type === NotificationControlKind.SELECTION;
      if (isSelection) {
        return {
          kind: NotificationControlKind.SELECTION,
          id: button.id,
          items: button.items,
          ...button.title === undefined ? {} : { title: button.title },
          ...button.selectedItem === undefined ? {} : { selectedItem: button.selectedItem }
        };
      }

      return {
        kind: NotificationControlKind.BUTTON,
        title: button.title,
        arguments: this.argumentsFor(button.action),
        ...button.style === undefined ? {} : { style: button.style },
        ...button.tooltip === undefined ? {} : { tooltip: button.tooltip },
        ...button.inputId === undefined ? {} : { inputId: button.inputId },
        ...iconField(button.icon)
      };
    });
    return [...standard, ...extra];
  }

  private present() {
    if (this.isClosed) {
      return;
    }

    const { known } = this;
    const isAllowed = currentPermission(known) === NotificationPermission.GRANTED;
    if (!isAllowed) {
      this.dispatchEvent(new Event("error"));
      return;
    }

    this.replacePrevious();
    const trigger = this.extras.showTrigger;
    const isScheduled = trigger !== undefined && trigger.timestamp > Date.now();
    if (isScheduled) {
      this.schedule(trigger.timestamp);
      return;
    }

    try {
      this.platformId = showNotification({
        source: known.backend,
        state: known.state,
        notification: this.spec()
      });
    } catch {
      this.forget();
      this.isClosed = true;
      this.dispatchEvent(new Event("error"));
      return;
    }

    this.dispatchEvent(new Event("show"));
  }

  private schedule(showAt: number) {
    try {
      this.scheduled = scheduleNotification({
        source: this.known.backend,
        state: this.known.state,
        notification: this.spec(),
        showAt
      });
    } catch {
      this.forget();
      this.isClosed = true;
      this.dispatchEvent(new Event("error"));
    }
  }

  private replacePrevious() {
    const hasTag = this.tag !== "";
    if (!hasTag) {
      return;
    }

    const { byTag } = this.known;
    const previous = byTag.get(this.tagKey());
    byTag.set(this.tagKey(), this);

    const isReplaced = previous !== undefined && previous !== this;
    if (isReplaced) {
      previous.isClosed = true;
      previous.known.live.delete(previous.token);
      previous.dispatchEvent(new Event("close"));
    }
  }

  private spec() {
    const { extras } = this;
    const image = optionalAddress(this.image);
    const hero = optionalAddress(extras.hero);
    const expiration = extras.expiration;
    const controls = this.controls();
    return {
      title: this.title,
      arguments: Object.fromEntries(this.argumentsFor(undefined)),
      tag: this.wireTag,
      group: this.group,
      timestamp: this.timestamp,
      ...this.body === "" ? {} : { body: this.body },
      ...iconField(this.icon),
      ...image === undefined ? {} : { imageUri: image.value },
      ...hero === undefined ? {} : { heroUri: hero.value },
      ...extras.attribution === undefined ? {} : { attribution: extras.attribution },
      ...expiration === undefined ? {} : { expiration: millisecondsOf(expiration) },
      ...this.scenario === undefined ? {} : { scenario: this.scenario },
      ...this.silent === true ? { isSilent: true } : {},
      ...extras.audio === undefined ? {} : { sound: extras.audio },
      ...this.currentProgress === undefined ? {} : { progress: this.currentProgress },
      ...controls.length === 0 ? {} : { controls }
    };
  }
}
