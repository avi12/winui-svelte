import { COMMON_JS_EXPORTS } from "./module-type.ts";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

/**
 * A CommonJS module imported once more, in another version, as an ES module
 * over what `require` gives for it. Node's own import of one reads the names
 * it re-exports first and leaves those modules in the cache unloaded; a
 * `require` of a path it has resolved before then takes such a module for one
 * in a circle, and hands out an empty object (Node 26).
 */
const HOLDER_PREFIX = "winui-svelte:renewed-common-js:";
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/u;
const DEFAULT = "default";

function namesOf(exports: unknown) {
  const isObject = typeof exports === "function" || typeof exports === "object" && exports !== null;
  return isObject ? Object.keys(exports).filter(name => name !== DEFAULT && IDENTIFIER.test(name)) : [];
}

/** Loads the CommonJS module of a versioned url and gives the source of an ES module that exports what it does. */
export function renewedSource(url: string) {
  const file = fileURLToPath(url);
  const exports: unknown = createRequire(file)(file);
  const holder = `${HOLDER_PREFIX}${url}`;
  Object.assign(globalThis, { [Symbol.for(holder)]: exports });
  const names = namesOf(exports).map((name, iName) => `const name${iName} = exports.${name};\nexport { name${iName} as ${name} };\n`);
  return `const exports = globalThis[Symbol.for(${JSON.stringify(holder)})];
export default exports;
export { exports as ${JSON.stringify(COMMON_JS_EXPORTS)} };
${names.join("")}`;
}
