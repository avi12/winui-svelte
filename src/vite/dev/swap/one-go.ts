import { hasInvoke, isCompiled } from "#src/vite/dev/swap/current-code.js";
import { SwappableEvaluator } from "#src/vite/hot-swap/swapping-runner.js";
import type { ModuleRunner } from "vite/module-runner";

/**
 * Evaluates many modules with nothing of the app running in between. A runner
 * asks the server for each module as it comes to it, and while it waits the
 * thread goes on: a timer or an event then runs into a graph that is half new
 * and half old, whose halves may not fit (a rebuild of the package changes many
 * modules at once). Here every module's code is fetched first, and what the
 * runner asks for while it evaluates is answered from it, so the whole lot
 * evaluates as one run of microtasks.
 */
const FETCH_MODULE = "fetchModule";
const IMPORTED = /__vite_ssr_import__\((?<url>"(?:[^"\\]|\\.)*")/gu;

function importsOf(code: string) {
  return [...code.matchAll(IMPORTED)].map(({ groups }) => String(JSON.parse(groups?.["url"] ?? "\"\"")));
}

function keyOf({ url, importer }: {
  url: unknown;
  importer: unknown;
}) {
  return JSON.stringify([url, importer]);
}

function wantsCached(options: unknown) {
  return typeof options === "object" && options !== null && "cached" in options && options.cached === true;
}

/**
 * Fetches `targets` and whatever they import that is not loaded, then calls
 * `run`, whose imports are answered with it. A module that could not be fetched
 * is left for the evaluation to ask for, which reports it.
 *
 * @throws What a target failed to be fetched with, when `isWhole`; nothing has run then.
 */
export async function inOneGo<TResult>({ runner, targets, isWhole = false, run }: {
  runner: ModuleRunner;
  /** The urls or ids that `run` imports. */
  targets: readonly string[];
  /** Whether `run` needs every target: one that cannot be fetched ends it before it starts. */
  isWhole?: boolean;
  run: () => Promise<TResult>;
}) {
  const connected: unknown = runner;
  if (!hasInvoke(connected)) {
    return run();
  }

  const { transport } = connected;
  const { invoke } = transport;
  const { startOffset } = new SwappableEvaluator();
  const wanted = new Set(targets);
  const asked = new Set<string>();
  const answers = new Map<string, unknown>();

  async function fetchTree({ url, importer }: {
    url: string;
    importer: string | undefined;
  }) {
    const key = keyOf({
      url,
      importer
    });
    const isLoaded = !wanted.has(url) && runner.evaluatedModules.getModuleByUrl(url)?.meta !== undefined;
    const isKnown = asked.has(key) || isLoaded;
    if (isKnown) {
      return;
    }

    asked.add(key);
    const answer = await invoke(FETCH_MODULE, [url, importer, {
      cached: false,
      startOffset
    }]).catch((error: unknown) => {
      const isNeeded = isWhole && wanted.has(url);
      if (isNeeded) {
        throw error;
      }

      return null;
    });
    if (answer === null) {
      return;
    }

    answers.set(key, answer);

    if (isCompiled(answer)) {
      await Promise.all(
        importsOf(answer.code).map(dependency => fetchTree({
        url: dependency,
        importer: answer.file ?? answer.id
      }))
      );
    }
  }

  await Promise.all(
    targets.map(url => fetchTree({
    url,
    importer: undefined
  }))
  );
  // By module id: each is handed over once, since an answer may tell the runner to drop what it evaluated
  const given = new Set<string>();
  transport.invoke = async (name, data) => {
    if (name !== FETCH_MODULE) {
      return invoke(name, data);
    }

    const [url, importer, options] = data;
    const answer = answers.get(
                     keyOf({
      url,
      importer
    })
                   );
    const isGiven = answer === undefined || (isCompiled(answer) && given.has(answer.id));
    const isHeld = isGiven && wantsCached(options);
    if (isHeld) {
      return { cache: true };
    }

    if (isCompiled(answer)) {
      given.add(answer.id);
    }

    return answer ?? invoke(name, data);
  };
  try {
    return await run();
  } finally {
    transport.invoke = invoke;
  }
}
