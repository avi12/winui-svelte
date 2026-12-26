import type { ModuleNode } from "./swapping-modules.ts";

const IMPORT_CALL = /const (__vite_ssr_import_\d+__) = await __vite_ssr_import__\(("(?:[^"\\]|\\.)*")(?:, (\{[^}]*\}))?\)/gu;

/**
 * The export names the older evaluation had that the newer one does not.
 * @param options The exports objects of both evaluations.
 */
function removedExports({ stale, current }: {
  stale: object;
  current: object;
}) {
  const kept = new Set(Object.keys(current));
  return Object.keys(stale).filter(name => !kept.has(name));
}

function namesImportedBy(metadata: string | undefined) {
  if (metadata === undefined) {
    return [];
  }

  const parsed: unknown = JSON.parse(metadata);
  const names = typeof parsed === "object" && parsed !== null && "importedNames" in parsed ? parsed.importedNames : [];
  return Array.isArray(names) ? names.map(String) : [];
}

function isMemberRead({ code, local, name }: {
  code: string;
  local: string;
  name: string;
}) {
  return code.includes(`${local}.${name}`) || code.includes(`${local}[${JSON.stringify(name)}]`);
}

/**
 * Which of `names` an importer's transformed code still binds from the module
 * at `source`: named in its import, or read from the namespace it holds.
 * @param options The importer's code, the importee's url and the names.
 */
function stillBound({ code, source, names }: {
  code: string;
  source: string;
  names: readonly string[];
}) {
  const bound = new Set<string>();
  for (const [, local = "", specifier = "", metadata] of code.matchAll(IMPORT_CALL)) {
    if (JSON.parse(specifier) !== source) {
      continue;
    }

    const imported = namesImportedBy(metadata);
    for (const name of names) {
      if (imported.includes(name) || isMemberRead({
        code,
        local,
        name
      })) {
        bound.add(name);
      }
    }
  }

  return [...bound];
}

/** A swap refused because the new code dropped an export its importers still read. */
export class RemovedExportError extends Error {
  override readonly name = "RemovedExportError";
}

/**
 * The exports the new code dropped or renamed that an importer still reads:
 * what it made before the swap would read them as undefined, so such a swap
 * is refused and the module keeps the code it had (a save that is read before
 * it is written out looks the same: every export gone).
 */
export function stillReadRemovedExports({ mod, stale, current, codeOf }: {
  mod: ModuleNode;
  stale: readonly object[];
  current: object;
  /** The code an importer runs, or is about to in the same swap, by its id. */
  codeOf: (importerId: string) => string | undefined;
}) {
  const names = new Set(stale.flatMap(older => removedExports({
    stale: older,
    current
  })));
  if (names.size === 0) {
    return [];
  }

  return [...mod.importers].flatMap(importerId => {
    const code = codeOf(importerId);
    const bound = code === undefined ? [] : stillBound({
      code,
      source: mod.url,
      names: [...names]
    });
    return bound.map(name => `${name}, which ${importerId} still reads`);
  });
}
