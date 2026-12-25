import type { RunnerLine } from "#src/vite/dev/swap/hmr-hooks.js";
import { z } from "zod";

// A module runner's line to a "server" whose answers a test changes: every module is answered as it is now, also to a runner that has it already.

const INVOKE_EVENT = "vite:invoke";
const RESPONSE_PREFIX = "response:";
const SEND_PREFIX = "send:";

const callSchema = z.object({
  event: z.literal(INVOKE_EVENT),
  data: z.object({
    name: z.string(),
    id: z.string(),
    data: z.array(z.unknown())
  })
});

/** A module that exports `read()`, which returns what its `value` is. */
export function valueModule({ id, value }: { readonly id: string; readonly value: string }) {
  return {
    code: `const value = ${JSON.stringify(value)};\nconst read = () => value;\n__vite_ssr_exportName__("read", () => read);\n`,
    id,
    file: id,
    url: id,
    invalidate: true
  };
}

/** A module that imports `dependency` and exports `read()`, which returns what the dependency's `read()` does. */
export function importingModule({ id, dependency }: { readonly id: string; readonly dependency: string }) {
  return {
    code: `const held = await __vite_ssr_import__(${JSON.stringify(dependency)}, {"importedNames":["read"]});\nconst read = () => held.read();\n__vite_ssr_exportName__("read", () => read);\n`,
    id,
    file: id,
    url: id,
    invalidate: true
  };
}

/** The line to a server that answers from `served`, by url. */
export function changingLine(served: Map<string, object>) {
  let handler: ((message: unknown) => void) | undefined;
  return {
    send(payload) {
      const invoke = callSchema.safeParse(payload);
      if (!invoke.success) {
        return;
      }

      const { id, name, data } = invoke.data.data;
      const isBuiltins = name === "getBuiltins";
      queueMicrotask(() => handler?.({
        type: "custom",
        event: INVOKE_EVENT,
        data: {
          id: `${RESPONSE_PREFIX}${id.slice(SEND_PREFIX.length)}`,
          data: {
             result: isBuiltins ? [] : { ...served.get(String(data[0])) } 
          }
        }
      }));
    },
    listen(listener) {
      handler = listener;
    }
  } satisfies RunnerLine;
}

/** What a module made by `valueModule` or `importingModule` exports. */
export function isReadable(value: unknown): value is { read: () => string } {
  return typeof value === "object" && value !== null && "read" in value && typeof value.read === "function";
}
