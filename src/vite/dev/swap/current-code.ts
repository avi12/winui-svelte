import { isSameCode } from "#src/vite/dev/live/compiled-code.js";
import type { RevalidationOptions } from "#src/vite/dev/live/revalidate.js";
import type { ModuleRunner } from "vite/module-runner";

/**
 * Makes a runner take a changed module whichever thread the server compiled it
 * for first. Vite's server knows whether it has compiled a module, not which
 * code each runner was given: with several on one server (an app's windows and
 * threads, its workers) the first to ask for a changed module got it, and one
 * that asked after that compile was told to keep what it had, for good.
 */
const FETCH_MODULE = "fetchModule";

type Invoke = (name: string, data: unknown[]) => Promise<unknown>;

/** The runner's line to the server, which is not in its public type. */
interface Connected {
  readonly transport: {
    invoke: Invoke;
  };
}

/** Whether a runner lets its line to the server be called and replaced. */
export function hasInvoke(value: unknown): value is Connected {
  return typeof value === "object" && value !== null && "transport" in value && typeof value.transport === "object" && value.transport !== null && "invoke" in value.transport && typeof value.transport.invoke === "function";
}

interface CompiledModule {
  readonly id: string;
  readonly code: string;
  readonly file?: string | null;
  readonly invalidate?: boolean;
  /** When a save last changed the module or what it imports, 0 for none since the server started (`ModuleEnvironment.fetchModule`). */
  readonly changedAt?: number;
}

/** Whether the server's answer is a module it compiled, rather than an external one or "keep what you have". */
export function isCompiled(value: unknown): value is CompiledModule {
  return typeof value === "object" && value !== null && "id" in value && typeof value.id === "string" && "code" in value && typeof value.code === "string";
}

function isOptions(value: unknown): value is RevalidationOptions {
  return typeof value === "object" && value !== null;
}

// The server says `invalidate` to the first that asks only, be it another thread or this one as it compared its modules
// with a new server; and code that names a changed import by the same url is the same code
function isCurrent({ answer, held }: {
  readonly answer: CompiledModule;
  readonly held: CompiledModule;
}) {
  const isImportChanged = (answer.changedAt ?? 0) > (held.changedAt ?? 0);
  return !isImportChanged && isSameCode({
    code: answer.code,
    held: held.code
  });
}

/** What the runner is told of a module, beside what it was given of it last. */
function answerBeside({ answer, held, isCached }: {
  readonly answer: CompiledModule;
  readonly held: CompiledModule | undefined;
  /** Whether the runner has the module, and can be told to keep it. */
  readonly isCached: boolean;
}) {
  const isNew = answer.invalidate === true || held === undefined;
  if (isNew) {
    return answer;
  }

  const isKept = isCurrent({
    answer,
    held
  });
  if (!isKept) {
    return {
      ...answer,
      invalidate: true
    };
  }

  return isCached ? { cache: true } : answer;
}

/** Has `runner` compare what the server answers with what it was last given, on every module it asks for. */
export function takeCurrentCode(runner: ModuleRunner) {
  const connected: unknown = runner;
  if (!hasInvoke(connected)) {
    return;
  }

  // By module id. Not what the runner runs: a module whose new code failed keeps the old, and is not tried at each import
  const given = new Map<string, CompiledModule>();
  const { transport } = connected;
  const invoke = transport.invoke.bind(transport);
  transport.invoke = async (name, data) => {
    const [url, importer, options] = data;
    const isAsked = name === FETCH_MODULE && isOptions(options) && options.isRevalidation !== true;
    if (!isAsked) {
      return invoke(name, data);
    }

    const answer = await invoke(name, [url, importer, {
      ...options,
      cached: false
    }]);
    if (!isCompiled(answer)) {
      return answer;
    }

    const evaluated: unknown = runner.evaluatedModules.getModuleById(answer.id)?.meta;
    const held = given.get(answer.id) ?? (isCompiled(evaluated) ? evaluated : undefined);
    given.set(answer.id, answer);
    return answerBeside({
      answer,
      held,
      isCached: options.cached === true
    });
  };
}
