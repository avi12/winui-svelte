const { installNotification } = await import("#src/web-apis/notifications/notification.js");
const { ChromeNotifications } = await import("#src/chrome/notifications/chrome-notifications.js");

type Backend = NonNullable<Parameters<typeof installNotification>[0]>["backend"];

type Spec = Parameters<NonNullable<Backend>["show"]>[0];

type Invocation = Parameters<Parameters<NonNullable<Backend>["onInvoked"]>[0]>[0];

/**
 *
 */
export function fakeBackend({ isEnabled = true } = {}) {
  const shown: Spec[] = [];
  const removed: number[] = [];
  const updates: { progress: unknown }[] = [];
  const state = { isFound: true };
  let invoked: ((invocation: Invocation) => void) | undefined;
  const backend = {
    isSupported: () => true,
    isEnabled: () => isEnabled,
    register: () => undefined,
    show(spec) {
      shown.push(spec);
      return shown.length;
    },
    remove(id) {
      removed.push(id);
      return Promise.resolve();
    },
    list: () => Promise.resolve([]),
    removeAll: () => Promise.resolve(),
    canSchedule: () => false,
    schedule: () => ({ cancel: () => undefined }),
    updateProgress(update) {
      updates.push({ progress: update.progress });
      return Promise.resolve(state.isFound);
    },
    onInvoked(callback) {
      invoked = callback;
      return () => undefined;
    }
  } satisfies NonNullable<Backend>;
  return {
    backend,
    removed,
    shown,
    state,
    updates,
    click({ index, action }: {
      index: number;
      action?: string;
    }) {
      const pairs = new Map(shown[index]?.arguments);
      const hasAction = action !== undefined;
      if (hasAction) {
        pairs.set("action", encodeURIComponent(action));
      }

      invoked?.({
        argument: "",
        arguments: pairs,
        readInput: () => undefined
      });
    }
  };
}

/**
 *
 */
export async function withChrome({ fake, run }: {
  fake: ReturnType<typeof fakeBackend>;
  run: (notifications: InstanceType<typeof ChromeNotifications>) => Promise<void>;
}) {
  const uninstall = installNotification({
    backend: fake.backend,
    state: {
      isRegistered: false
    }
  });
  try {
    await run(new ChromeNotifications());
  } finally {
    uninstall();
  }
}

/**
 *
 */
export function tick() {
  return new Promise<void>(resolve => {
    setImmediate(resolve);
  });
}
