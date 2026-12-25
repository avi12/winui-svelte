import { COMMON_JS_EXPORTS } from "#src/vite/dev/live/module-type.js";

function isExportsObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "function" || typeof value === "object" && value !== null;
}

/**
 * A CommonJS module's namespace with every name of its exports object: Node
 * lists only the names it finds by reading the source, and a runner-format
 * build's copy (`runner-format/externals.ts`) none, so a name imported, or
 * read from a dynamic `import()`'s namespace, would be missing. A name reads
 * the exports object at each access, as a CommonJS importer would.
 */
export function withCommonJsNames(namespace: unknown) {
  if (!isExportsObject(namespace)) {
    return namespace;
  }

  const exports: unknown = namespace[COMMON_JS_EXPORTS];
  if (!isExportsObject(exports)) {
    return namespace;
  }

  const missing = Object.keys(exports).filter(name => !(name in namespace));
  if (missing.length === 0) {
    return namespace;
  }

  const complete: Record<string, unknown> = { ...namespace };
  for (const name of missing) {
    Object.defineProperty(complete, name, {
      enumerable: true,
      get: () => exports[name]
    });
  }

  return complete;
}
