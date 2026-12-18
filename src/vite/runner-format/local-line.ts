import type { ThreadManifest } from "./manifest.ts";
import { requestKey } from "./manifest.ts";
import type { RunnerLine } from "#src/vite/dev/swap/hmr-hooks.js";
import { z } from "zod";

/**
 * The line a thread's module runner starts on in a runner-format build: it
 * answers the runner's requests from the build's files, as the dev server
 * would have, and drops what the runner tells the server (no server is
 * there); `switchableLine` hands the runner to a dev run's pipe later.
 */
const INVOKE_EVENT = "vite:invoke";
const SEND_PREFIX = "send:";
const RESPONSE_PREFIX = "response:";

const invokeSchema = z.object({
  type: z.literal("custom"),
  event: z.literal(INVOKE_EVENT),
  data: z.object({
    id: z.string(),
    name: z.string(),
    data: z.array(z.unknown())
  })
});

const fetchArgumentsSchema = z.tuple([
  z.string(),
  z.string().nullish(),
  z.object({ cached: z.boolean().optional() }).nullish()
]).rest(z.unknown());

function answerOf({ manifest, name, data }: { readonly manifest: ThreadManifest; readonly name: string; readonly data: unknown[] }) {
  if (name === "getBuiltins") {
    return { result: manifest.builtins };
  }

  const request = fetchArgumentsSchema.safeParse(data);
  const isFetch = name === "fetchModule" && request.success;
  if (!isFetch) {
    return {
       error: {
       message: `a runner-format build cannot answer ${name}` 
    } 
    };
  }

  const [specifier, importer, options] = request.data;
  const answer = manifest.requests[requestKey({
    specifier,
    importer: importer ?? undefined
  })];
  if (answer === undefined) {
    return {
       error: {
       message: `${specifier} is not in this thread's runner-format build; it is imported only where the build could not follow` 
    } 
    };
  }

  // As the server answers a module the runner has: it keeps what it has
  const isKept = typeof answer === "string" && options?.cached === true;
  if (isKept) {
    return {
       result: {
       cache: true 
    } 
    };
  }

  // A copy: the runner writes into the answer it keeps
  const fetched = typeof answer === "string" ? manifest.modules[answer] : answer;
  return {
     result: {
     ...fetched 
  } 
  };
}

/** The line that answers a thread's module runner from its manifest. */
export function localLine(manifest: ThreadManifest) {
  let handler: ((message: unknown) => void) | undefined;
  return {
    send(payload) {
      const invoke = invokeSchema.safeParse(payload);
      if (!invoke.success) {
        return;
      }

      const { id, name, data } = invoke.data.data;
      const reply = {
        type: "custom",
        event: INVOKE_EVENT,
        data: {
          id: `${RESPONSE_PREFIX}${id.slice(SEND_PREFIX.length)}`,
          data: answerOf({
            manifest,
            name,
            data
          })
        }
      };
      // As a server answers: after the call that asked
      queueMicrotask(() => handler?.(reply));
    },
    listen(listener) {
      handler = listener;
    }
  } satisfies RunnerLine;
}

/** A line whose other end can change: what the runner sends goes to the current one, and every line it was given reaches it. */
export function switchableLine(first: RunnerLine) {
  let current = first;
  let handler: ((message: unknown) => void) | undefined;
  return {
    line: {
      send(payload) {
        current.send(payload);
      },
      listen(listener) {
        handler = listener;
        current.listen(listener);
      }
    } satisfies RunnerLine,
    switchTo(next: RunnerLine) {
      current = next;

      if (handler !== undefined) {
        next.listen(handler);
      }
    }
  };
}
