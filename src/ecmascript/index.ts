import { install, isPresent } from "./built-in.ts";
import { builtIns } from "./catalogue.ts";

export type * from "./types.ts";

/**
 * Gives the running engine the finished built-ins of ECMAScript it does not
 * have yet, so an app can write today's JavaScript on every runtime this
 * package supports: `Map` and `WeakMap` `getOrInsert` and
 * `getOrInsertComputed`, `Iterator.concat`, `zip` and `zipKeyed`, the
 * iterator methods `chunks`, `windows`, `join` and `includes`,
 * `Math.sumPrecise`, and the base64 and hexadecimal methods of `Uint8Array`.
 * One the engine has is never replaced, so a newer runtime uses its own.
 *
 * Built-ins belong to a thread: call it first in each entrypoint that needs
 * them (`entrypoints/main.ts`, `entrypoints/window.ts`, a worker).
 *
 *   import { installBuiltIns } from "winui-svelte/ecmascript";
 *   installBuiltIns();
 *
 * `Temporal` is not among them: use a runtime that has it, or the
 * `temporal-polyfill` package.
 *
 * @returns What was missing and is now there, as `Map.prototype.getOrInsert`.
 */
export function installBuiltIns() {
  const missing = builtIns().filter(builtIn => !isPresent(builtIn));
  for (const builtIn of missing) {
    install(builtIn);
  }

  return missing.map(({ owner, name }) => `${owner}.${name}`);
}
