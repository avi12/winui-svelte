/**
 * Timers a module starts belong to it: when nothing imports the module any
 * more (Vite prunes it) they are cancelled, so a removed module's interval
 * does not go on calling closures over exports that are gone. A re-evaluated
 * module keeps its timers: a `const` it made by a call is kept by the swap
 * with the handle, and its callbacks already run the newest code.
 */
const TIMER_NAMES = ["setInterval", "setTimeout"] as const;

interface PruneHot {
  prune?: (callback: () => void) => void;
}

/** The module's own `setInterval`, `setTimeout` and their `clear` pair, which remember what they started. */
export function ownedTimers(hot: PruneHot | undefined) {
  const intervals = new Set<Parameters<typeof clearInterval>[0]>();
  const timeouts = new Set<Parameters<typeof clearTimeout>[0]>();
  hot?.prune?.(() => {
    for (const handle of intervals) {
      clearInterval(handle);
    }

    for (const handle of timeouts) {
      clearTimeout(handle);
    }

    intervals.clear();
    timeouts.clear();
  });
  return {
    setInterval(handler: (...parameters: unknown[]) => void, delay?: number, ...parameters: unknown[]) {
      const handle = setInterval(() => handler(...parameters), delay);
      intervals.add(handle);
      return handle;
    },
    setTimeout(handler: (...parameters: unknown[]) => void, delay?: number, ...parameters: unknown[]) {
      const handle = setTimeout(() => {
        timeouts.delete(handle);
        handler(...parameters);
      }, delay);

      timeouts.add(handle);
      return handle;
    },
    clearInterval(handle?: Parameters<typeof clearInterval>[0]) {
      intervals.delete(handle);
      clearInterval(handle);
    },
    clearTimeout(handle?: Parameters<typeof clearTimeout>[0]) {
      timeouts.delete(handle);
      clearTimeout(handle);
    }
  };
}

function isUsed({ code, name }: {
  code: string;
  name: string;
}) {
  const isCalled = new RegExp(`(?<![\\w$.])${name}\\s*\\(`, "u").test(code);
  const isDeclared = new RegExp(`(?:\\b(?:const|let|var|function|class|import)\\s+|[{,]\\s*)${name}\\b(?!\\s*[:(])`, "u").test(code);
  return isCalled && !isDeclared;
}

/**
 * Gives a module that calls `setInterval` or `setTimeout` its own, from the
 * runtime, on the first line so that no line moves. Null when it calls none.
 */
export function ownTimers({ code, runtimeImport }: {
  code: string;
  runtimeImport: string;
}) {
  const names = TIMER_NAMES.filter(name => isUsed({
    code,
    name
  }));
  if (names.length === 0) {
    return null;
  }

  const clears = names.map(name => name.replace("set", "clear"));
  const own = [...names, ...clears].join(", ");
  return {
    code: `import { ownedTimers as __ownedTimers } from ${JSON.stringify(runtimeImport)}; const { ${own} } = __ownedTimers(import.meta.hot); ${code}`,
    map: null
  };
}

