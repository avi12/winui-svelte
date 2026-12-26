import path from "node:path";

/**
 * Which loaded binding files must evaluate again for a change. A class is
 * adopted in place, so the files that only call into it follow it; those that
 * take a value out of the changed file when they load (`const { X } = require`)
 * hold a copy of it, so they run again.
 */
const STATIC_REQUIRE = /^(?:(?:const|let|var)\s+[^=\n]+=\s*)?require\(\s*'([^']+)'\s*\)/gmu;

/** The files a binding takes values from as it loads (the lazy `__load_` requires are no part of it). */
export function staticRequiresOf({ file, source }: {
  readonly file: string;
  readonly source: string;
}) {
  return [...source.matchAll(STATIC_REQUIRE)].map(([, specifier = ""]) => path.resolve(path.dirname(file), specifier));
}

/** The changed files and, transitively, the loaded files that take a value from one of them as they load. */
export function reevaluationSet({ changed, importersOf }: {
  readonly changed: Iterable<string>;
  readonly importersOf: (file: string) => Iterable<string>;
}) {
  const set = new Set(changed);
  const pending = [...set];
  for (const file of pending) {
    for (const importer of importersOf(file)) {
      if (!set.has(importer)) {
        set.add(importer);
        pending.push(importer);
      }
    }
  }

  return set;
}
