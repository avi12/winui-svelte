const IMPORT_CALL = /const (__vite_ssr_import_\d+__) = await __vite_ssr_import__\(("(?:[^"\\]|\\.)*")(?:, (\{[^}]*\}))?\)/gu;

/**
 * The export names the older evaluation had that the newer one does not.
 * @param options The exports objects of both evaluations.
 */
export function removedExports({ stale, current }: {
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
export function stillBound({ code, source, names }: {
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
