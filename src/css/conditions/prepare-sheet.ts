import { type ImportPosition, type ImportReader, inlineImports } from "./imports/inline-imports.ts";
import { resolveSupports } from "./supports/resolve-supports.ts";
import type { ProblemsOf } from "./supports/supports.ts";
import type { PositionMapper } from "#src/css/parse/syntax/source-map.js";
import type { SourcePosition } from "#src/css/translate/types.js";

// What is settled before the rules of a stylesheet are read: the stylesheets
// it imports stand in it, and its `@supports` are answered.

/** Reads nothing: a stylesheet with no folder of its own has no file beside it. */
const NO_FILES: ImportReader = {
  file: "",
  read: () => null
};

/** A problem found on the way, at the place that says it; `file` is absent for the stylesheet itself. */
interface PreparedProblem {
  readonly message: string;
  readonly at: SourcePosition;
  readonly file?: string;
}

// The 1-based line and column of an offset.
function positionIn({ css, offset }: {
  css: string;
  offset: number;
}) {
  const lines = css.slice(0, offset).split("\n");
  return {
    line: lines.length,
    column: (lines.at(-1)?.length ?? 0) + 1
  } satisfies SourcePosition;
}

/**
 * Readies a stylesheet: `css` is its text with the imports written in and the
 * conditions answered, and `mapPosition` finds where a position of that text
 * was written, `fileOf` in which imported file.
 */
export function prepareSheet({ css, reader = NO_FILES, mapPosition, problemsOf }: {
  css: string;
  reader?: ImportReader | undefined;
  /** From a position of `css` to the author's. */
  mapPosition: PositionMapper;
  problemsOf: ProblemsOf;
}) {
  const inlined = inlineImports({
    css,
    reader,
    problemsOf
  });
  const resolved = resolveSupports({
    css: inlined.css,
    problemsOf
  });
  const files = new WeakMap<SourcePosition, string>();

  function written({ source, at }: ImportPosition) {
    const isImported = source !== null;
    if (!isImported) {
      return mapPosition(at);
    }

    files.set(at, source.id);
    return at;
  }

  const problems = [
    ...inlined.problems,
    ...resolved.problems.map(({ message, offset }) => ({
      message,
      ...inlined.originOf(
        positionIn({
          css: inlined.css,
          offset
        })
      )
    }))
  ];
  return {
    css: resolved.css,
    imports: inlined.imports,
    problems: problems.map(({ message, source, at }) => ({
      message,
      at: written({
        source,
        at
      }),
      ...source === null ? {} : { file: source.id }
    } satisfies PreparedProblem)),
    mapPosition: (position: SourcePosition) => written(inlined.originOf(position)),
    fileOf: (position: SourcePosition) => files.get(position)
  };
}
