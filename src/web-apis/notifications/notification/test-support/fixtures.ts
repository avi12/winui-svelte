const { installNotification } = await import("#src/web-apis/notifications/notification.js");

type Backend = NonNullable<Parameters<typeof installNotification>[0]>["backend"];

/**
 *
 */
export function fakeBackend({ isEnabled = true, isSupported = true, isRegisterFailing = false, canSchedule = false } = {}) {
  const calls: string[] = [];
  const shown: {
    id: number;
    spec: Parameters<NonNullable<Backend>["show"]>[0];
  }[] = [];
  const updates: unknown[] = [];
  const scheduled: {
    showAt: number;
    isCancelled: boolean;
  }[] = [];
  const dismissed = new Set<number>();
  let invoked: ((invocation: Parameters<Parameters<NonNullable<Backend>["onInvoked"]>[0]>[0]) => void) | undefined;
  const backend = {
    isSupported: () => isSupported,
    isEnabled: () => isEnabled,
    register() {
      calls.push("register");

      if (isRegisterFailing) {
        throw new Error("no package identity");
      }
    },
    show(spec) {
      shown.push({
        id: shown.length + 1,
        spec
      });
      calls.push(`show ${spec.title}`);
      return shown.length;
    },
    remove(id) {
      calls.push(`remove ${id}`);
      return Promise.resolve();
    },
    list() {
      return Promise.resolve(
        shown.filter(item => !dismissed.has(item.id)).map(item => ({
          id: item.id,
          tag: item.spec.tag ?? "",
          group: item.spec.group ?? ""
        }))
      );
    },
    removeAll() {
      calls.push("removeAll");
      return Promise.resolve();
    },
    canSchedule: () => canSchedule,
    schedule({ spec, showAt }) {
      const entry = {
        showAt,
        isCancelled: false
      };
      scheduled.push(entry);
      calls.push(`schedule ${spec.title}`);
      return {
        cancel() {
          entry.isCancelled = true;
        }
      };
    },
    updateProgress(update) {
      updates.push(update);
      return Promise.resolve(true);
    },
    onInvoked(callback) {
      invoked = callback;
      return () => undefined;
    }
  } satisfies NonNullable<Backend>;
  return {
    backend,
    calls,
    dismissed,
    scheduled,
    shown,
    updates,
    click({ token, action, input = {} }: {
      token: string;
      action?: string;
      input?: Record<string, string>;
    }) {
      const pairs = new Map([["webNotification", token]]);
      const hasAction = action !== undefined;
      if (hasAction) {
        pairs.set("action", encodeURIComponent(action));
      }

      invoked?.({
        argument: "",
        arguments: pairs,
        readInput: id => input[id]
      });
    }
  };
}

/**
 *
 */
export function withNotification({ fake, run }: {
  fake: ReturnType<typeof fakeBackend>;
  run: () => Promise<void>;
}) {
  const uninstall = installNotification({
    backend: fake.backend,
    state: {
      isRegistered: false
    }
  });
  return run().finally(uninstall);
}

/**
 *
 */
export function tick() {
  return new Promise<void>(resolve => {
    setImmediate(resolve);
  });
}
