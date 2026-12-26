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
      configurable: true,
      get: () => exports[name]
    });
  }

  return complete;
}

// Each namespace a runner holds for an exports object, as the objects it was given (weakly: the runner owns them)
const followed = new Map<object, Set<WeakRef<Record<string, unknown>>>>();

/**
 * Remembers `namespace`, the one a runner holds for the CommonJS module `source`
 * was made from, so that `renewCommonJsNames` can point it at the module again.
 * Returns `namespace`.
 */
export function followCommonJsNames<T>({ namespace, source }: {
  readonly namespace: T;
  readonly source: unknown;
}) {
  const exports: unknown = isExportsObject(source) ? source[COMMON_JS_EXPORTS] : undefined;
  const isFollowable = isExportsObject(exports) && isExportsObject(namespace);
  if (!isFollowable) {
    return namespace;
  }

  const holders = followed.get(exports) ?? new Set();
  holders.add(new WeakRef(namespace));
  followed.set(exports, holders);
  return namespace;
}

const NAMESPACE_OWN = new Set<PropertyKey>(["default", COMMON_JS_EXPORTS, Symbol.toStringTag]);

/**
 * Points the namespaces held for these exports objects at what they have now:
 * a name added since is there, one that was removed is gone, and a constant
 * reads its new value (an adoption changes the exports object in place; the
 * namespace Node made of it was a copy of what it had then).
 */
export function renewCommonJsNames(adopted: Iterable<unknown>) {
  for (const exports of adopted) {
    const holders = isExportsObject(exports) ? followed.get(exports) : undefined;
    const isFollowed = isExportsObject(exports) && holders !== undefined;
    if (!isFollowed) {
      continue;
    }

    for (const holder of holders) {
      const namespace = holder.deref();
      if (namespace === undefined) {
        holders.delete(holder);
        continue;
      }

      renewNamespace({
        namespace,
        exports
      });
    }
  }
}

function renewNamespace({ namespace, exports }: {
  readonly namespace: Record<string, unknown>;
  readonly exports: Record<string, unknown>;
}) {
  const names = Object.keys(exports);
  for (const name of names) {
    Object.defineProperty(namespace, name, {
      enumerable: true,
      configurable: true,
      get: () => exports[name]
    });
  }

  for (const name of Object.getOwnPropertyNames(namespace)) {
    const isGone = !names.includes(name) && !NAMESPACE_OWN.has(name);
    if (isGone) {
      delete namespace[name];
    }
  }
}
