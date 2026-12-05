import { serveClass } from "./link.ts";
import { roInitialize } from "@microsoft/dynwinrt";
import { BackgroundTaskBuilder } from "#winui/windows/application-model/background/BackgroundTaskBuilder";
import { BackgroundTaskRegistration } from "#winui/windows/application-model/background/BackgroundTaskRegistration";
import { TimeTrigger } from "#winui/windows/application-model/background/TimeTrigger";

const VERB_TASK = "task";

/**
 * Runs the app's background task when Windows asks, starting the app with the
 * manifest's `parameters` if it is closed; call this during startup. The task
 * ends when `run`'s promise settles. Calling it again for the same class
 * replaces `run`, so a hot swap needs no restart.
 *
 * @param options - The `id` of the manifest's `background-task` extension, and the work.
 * @returns A handle whose `close` stops answering.
 */
export function serveBackgroundTask({ classId, run }: {
  classId: string;
  run: (name: string) => void | Promise<void>;
}) {
  return serveClass({
    classId,
    async answer([verb, name]) {
      const isTask = verb === VERB_TASK && name !== undefined;
      if (!isTask) {
        throw new Error(`unknown request: ${verb}`);
      }

      await run(name);
      return "ok";
    }
  });
}

/**
 * Registers a timed task with Windows for this packaged app (it needs a package
 * identity). The registration outlives the process: keep its `id` for
 * `unregisterBackgroundTask` rather than registering again on every start.
 *
 * @param options - The class, a name `run` is given, and how often: every
 *   `minutes` (15 or more), or once after them with `isOneShot`.
 * @returns The registration's `id` and `unregister`.
 */
export function registerBackgroundTask({ classId, name, minutes, isOneShot = false }: {
  classId: string;
  name: string;
  minutes: number;
  isOneShot?: boolean;
}) {
  roInitialize();
  const builder = new BackgroundTaskBuilder();
  builder.name = name;
  builder.setTrigger(TimeTrigger.create(minutes, isOneShot));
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
