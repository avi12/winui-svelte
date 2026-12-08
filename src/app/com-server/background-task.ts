import { serveClass } from "./link.ts";
import { TriggerDetailKind, triggerDetailsOf } from "./trigger-details.ts";
import type { BackgroundTriggerDetails } from "./trigger-details.ts";
import { roInitialize } from "@microsoft/dynwinrt";
import { BackgroundTaskBuilder } from "#winui/windows/application-model/background/BackgroundTaskBuilder";
import { BackgroundTaskRegistration } from "#winui/windows/application-model/background/BackgroundTaskRegistration";
import { PushNotificationTrigger } from "#winui/windows/application-model/background/PushNotificationTrigger";
import { SystemCondition } from "#winui/windows/application-model/background/SystemCondition";
import { SystemConditionType } from "#winui/windows/application-model/background/SystemConditionType";
import { SystemTrigger } from "#winui/windows/application-model/background/SystemTrigger";
import { SystemTriggerType } from "#winui/windows/application-model/background/SystemTriggerType";
import { TimeTrigger } from "#winui/windows/application-model/background/TimeTrigger";
import { ToastNotificationActionTrigger } from "#winui/windows/application-model/background/ToastNotificationActionTrigger";
import { ToastNotificationHistoryChangedTrigger } from "#winui/windows/application-model/background/ToastNotificationHistoryChangedTrigger";

const VERB_TASK = "task";

export { ToastHistoryChange, TriggerDetailKind } from "./trigger-details.ts";
export type { BackgroundTriggerDetails } from "./trigger-details.ts";

/** What can start a background task, besides a time; the ones Windows accepts from a desktop app. */
export const BackgroundTrigger = {
  INTERNET_AVAILABLE: "internet-available",
  ...TriggerDetailKind
} as const;
/** One of `BackgroundTrigger`. */
export type BackgroundTrigger = (typeof BackgroundTrigger)[keyof typeof BackgroundTrigger];

/** What must hold for Windows to start a registered task. */
export const BackgroundCondition = {
  USER_PRESENT: "user-present",
  USER_NOT_PRESENT: "user-not-present",
  INTERNET_AVAILABLE: "internet-available",
  INTERNET_NOT_AVAILABLE: "internet-not-available",
  SESSION_CONNECTED: "session-connected",
  SESSION_DISCONNECTED: "session-disconnected",
  FREE_NETWORK_AVAILABLE: "free-network-available",
  BACKGROUND_WORK_COST_NOT_HIGH: "background-work-cost-not-high"
} as const;
/** One of `BackgroundCondition`. */
export type BackgroundCondition = (typeof BackgroundCondition)[keyof typeof BackgroundCondition];

/** When a task starts: after `minutes`, or on a `trigger`. */
export type BackgroundSchedule =
  | {
    minutes: number;
    isOneShot?: boolean;
    trigger?: never;
  }
  | {
    trigger: typeof BackgroundTrigger.INTERNET_AVAILABLE;
    isOneShot?: boolean;
    minutes?: never;
  }
  | {
    trigger: Exclude<BackgroundTrigger, typeof BackgroundTrigger.INTERNET_AVAILABLE>;
    isOneShot?: never;
    minutes?: never;
  };

function triggerOf(schedule: BackgroundSchedule) {
  if (schedule.minutes !== undefined) {
    return TimeTrigger.create(schedule.minutes, schedule.isOneShot ?? false);
  }

  switch (schedule.trigger) {
    case BackgroundTrigger.INTERNET_AVAILABLE:
      return SystemTrigger.create(SystemTriggerType.InternetAvailable, schedule.isOneShot ?? false);
    case BackgroundTrigger.PUSH_NOTIFICATION:
      return PushNotificationTrigger.createDefault();
    case BackgroundTrigger.TOAST_ACTION:
      return ToastNotificationActionTrigger.createDefault();
    case BackgroundTrigger.TOAST_HISTORY_CHANGED:
      return ToastNotificationHistoryChangedTrigger.createDefault();
  }
}

function conditionTypeOf(condition: BackgroundCondition) {
  switch (condition) {
    case BackgroundCondition.USER_PRESENT:
      return SystemConditionType.UserPresent;
    case BackgroundCondition.USER_NOT_PRESENT:
      return SystemConditionType.UserNotPresent;
    case BackgroundCondition.INTERNET_AVAILABLE:
      return SystemConditionType.InternetAvailable;
    case BackgroundCondition.INTERNET_NOT_AVAILABLE:
      return SystemConditionType.InternetNotAvailable;
    case BackgroundCondition.SESSION_CONNECTED:
      return SystemConditionType.SessionConnected;
    case BackgroundCondition.SESSION_DISCONNECTED:
      return SystemConditionType.SessionDisconnected;
    case BackgroundCondition.FREE_NETWORK_AVAILABLE:
      return SystemConditionType.FreeNetworkAvailable;
    case BackgroundCondition.BACKGROUND_WORK_COST_NOT_HIGH:
      return SystemConditionType.BackgroundWorkCostNotHigh;
  }
}

/**
 * Runs the app's background task when Windows asks, starting the app with the
 * manifest's `parameters` if it is closed; call this during startup. `run` also
 * gets what a push or toast trigger carried. The task
 * ends when `run`'s promise settles. Calling it again for the same class
 * replaces `run`, so a hot swap needs no restart.
 *
 * @param options - The `id` of the manifest's `background-task` extension, and the work.
 * @returns A handle whose `close` stops answering.
 */
export function serveBackgroundTask({ classId, run }: {
  classId: string;
  run: (name: string, details?: BackgroundTriggerDetails) => void | Promise<void>;
}) {
  return serveClass({
    classId,
    async answer([verb, name, details]) {
      const isTask = verb === VERB_TASK && name !== undefined;
      if (!isTask) {
        throw new Error(`unknown request: ${verb}`);
      }

      await run(name, triggerDetailsOf(details));
      return "ok";
    }
  });
}

/**
 * Registers a task with Windows for this packaged app (it needs a package
 * identity). The registration outlives the process: keep its `id` for
 * `unregisterBackgroundTask` rather than registering again on every start.
 *
 * @param options - The class, a name `run` is given, when it starts (`minutes`,
 *   15 or more, or a `trigger`; `isOneShot` for once only) and the
 *   `conditions` that must all hold.
 * @returns The registration's `id` and `unregister`.
 */
export function registerBackgroundTask({ classId, name, conditions = [], ...schedule }: BackgroundSchedule & {
  classId: string;
  name: string;
  conditions?: readonly BackgroundCondition[];
}) {
  roInitialize();
  const builder = new BackgroundTaskBuilder();
  builder.name = name;
  builder.setTrigger(triggerOf(schedule));
  for (const condition of conditions) {
    builder.addCondition(SystemCondition.create(conditionTypeOf(condition)));
  }

  builder.setTaskEntryPointClsid(classId);
  const registration = builder.register();
  return {
    id: registration.taskId.toString(),
    unregister() {
      registration.unregister(true);
    }
  };
}

/**
 * Removes a registration of this app by its `id`, cancelling a running task.
 *
 * @param id - What `registerBackgroundTask` returned.
 * @returns Whether it was registered.
 */
export function unregisterBackgroundTask(id: string) {
  roInitialize();
  const tasks = BackgroundTaskRegistration.allTasks;
  const isRegistered = tasks?.hasKey(id) === true;
  if (isRegistered) {
    tasks.lookup(id).unregister(true);
  }

  return isRegistered;
}
