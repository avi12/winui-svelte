import { hotStore } from "./closures/hot-store.ts";
import type { StoreHost } from "./closures/hot-store.ts";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Timers an app's module starts belong to it (`timer-calls.ts` makes the calls
 * come here): once nothing imports the module any more (Vite prunes it) they
 * are cancelled, so that they do not go on calling closures over exports that
 * are gone. They are kept in the module's hot data, which outlives each
 * evaluation, as the timers do: a `const` made by `setInterval` is kept by the
 * swap with its handle. They are held weakly (the thread holds a timer that
 * will fire), so it does not matter who cleared one, or how, and one that is
 * refreshed after it fired is still there.
 */
interface ModuleTimers {
  readonly path: string | undefined;
  readonly references: Set<WeakRef<Timer>>;
  readonly collected: FinalizationRegistry<WeakRef<Timer>>;
  isRemoved: boolean;
}

interface ModuleHot extends StoreHost {
  /** The path Vite names the module by when it prunes it; a private field in its types. */
  readonly ownerPath?: string;
  readonly on: (event: string, listener: (payload: { readonly paths: readonly unknown[] }) => void) => void;
}

type Timer = ReturnType<typeof setTimeout>;
type Handler = (this: unknown, ...values: unknown[]) => unknown;
type TimerParameters = [handler: Handler, delay?: number, ...values: unknown[]];

const STORE_KEY = "winui-svelte:timers";
const BEFORE_PRUNE_EVENT = "vite:beforePrune";

// Whose timer the code that runs comes from, over its awaits too
const ticking = new AsyncLocalStorage<ModuleTimers>();

function isModuleTimers(value: unknown): value is ModuleTimers {
  return typeof value === "object" && value !== null && "references" in value && value.references instanceof Set;
}

function timersOf(hot: ModuleHot | undefined) {
  return hotStore({
    hot,
    key: STORE_KEY,
    isStore: isModuleTimers,
    create() {
      const references = new Set<WeakRef<Timer>>();
      const timers: ModuleTimers = {
        path: hot?.ownerPath,
        references,
        collected: new FinalizationRegistry(reference => references.delete(reference)),
        isRemoved: false
      };
      return timers;
    }
  });
}

function startTimer({ hot, start, parameters: [handler, delay, ...values] }: {
  hot: ModuleHot | undefined;
  start: (...parameters: TimerParameters) => Timer;
  parameters: TimerParameters;
}) {
  const timers = timersOf(hot);
  function tick() {
    ticking.run(timers, () => handler.apply(timer, values));
  }

  // What is not a function is the timer's own to refuse
  const timer = start(typeof handler === "function" ? tick : handler, delay);
  const source = ticking.getStore();
  const isAfterRemoval = source?.isRemoved === true && source.path === timers.path;
  if (isAfterRemoval) {
    // The last tick of a removed module, which was waiting when it was removed, starts no other
    clearTimeout(timer);
    return timer;
  }

  const reference = new WeakRef(timer);
  timers.references.add(reference);
  timers.collected.register(timer, reference);
  return timer;
}

/** `setTimeout` and `setInterval` for the module whose `import.meta.hot` is `hot`: the thread's own, whose timers end with the module. */
export function ownTimers(hot: ModuleHot | undefined) {
  return {
    setTimeout: (...parameters: TimerParameters) => startTimer({
      hot,
      start: setTimeout,
      parameters
    }),
    setInterval: (...parameters: TimerParameters) => startTimer({
      hot,
      start: setInterval,
      parameters
    })
  };
}

/**
 * Cancels the module's timers once nothing imports it. Each evaluation asks
 * again, whether or not it starts timers: Vite drops the listeners of the one
 * before it. A listener rather than `hot.prune`, whose one callback is the
 * app's, and which runs after `dispose`, whose own timers are to run.
 */
export function endTimersOnRemoval(hot: ModuleHot | undefined) {
  hot?.on(BEFORE_PRUNE_EVENT, ({ paths }) => {
    if (!paths.includes(hot.ownerPath)) {
      return;
    }

    const timers = timersOf(hot);
    timers.isRemoved = true;
    for (const reference of timers.references) {
      clearTimeout(reference.deref());
    }
  });
}
