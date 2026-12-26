import { lookUp } from "#src/vite/dev/live/dependencies/package-identity.js";
import * as nodeModule from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * The packages a server generation loads from the folders the running threads
 * hold them in: svelte and esm-env cannot change in a running thread, and the
 * compiler of another Svelte makes code that thread's runtime cannot run; vite
 * is the version the threads' module runner speaks.
 */
export const HELD_ROOT_NAMES = ["svelte", "vite", "esm-env"] as const;

const captured: Record<string, string> = {};

/**
 * Where this thread loads each held package from, found by Node's own lookup:
 * from this file, and for esm-env, which only svelte depends on, from svelte.
 */
export function capturedRoots() {
  for (const name of HELD_ROOT_NAMES) {
    const isKnown = Object.hasOwn(captured, name);
    const svelte = captured["svelte"];
    const from = name === "esm-env" && svelte !== undefined ? path.join(svelte, "package.json") : import.meta.filename;
    const root = isKnown ? undefined : lookUp({
      from,
      name
    }) ?? lookUp({
      from: import.meta.filename,
      name
    });
    if (root !== null && root !== undefined) {
      captured[name] = root;
    }
  }

  return captured;
}

function heldNameOf({ specifier, roots }: {
  readonly specifier: string;
  readonly roots: Readonly<Record<string, string>>;
}) {
  return HELD_ROOT_NAMES.find(name => name in roots && (specifier === name || specifier.startsWith(`${name}/`)));
}

/**
 * Makes this thread resolve the held packages from `roots`, whatever imports
 * them: a server generation does it before it loads anything that does.
 *
 * @param roots - The folder of each held package.
 * @returns Whether the thread can (Node's module hooks; Bun has none).
 */
export function resolveFromHeldRoots(roots: Readonly<Record<string, string>>) {
  const hasHooks = typeof nodeModule.registerHooks === "function";
  const isHeldAny = Object.keys(roots).length > 0;
  if (!hasHooks || !isHeldAny) {
    return false;
  }

  nodeModule.registerHooks({
    resolve(specifier, context, nextResolve) {
      const name = heldNameOf({
        specifier,
        roots
      });
      const root = name === undefined ? undefined : roots[name];
      if (root === undefined) {
        return nextResolve(specifier, context);
      }

      return nextResolve(specifier, {
        ...context,
        parentURL: pathToFileURL(path.join(root, "package.json")).href
      });
    }
  });
  return true;
}
