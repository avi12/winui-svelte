import { type ImportStatement, readImportStatement } from "./import-statement.ts";
import { type ProblemsOf, supportsHolds } from "#src/css/conditions/supports/supports.js";
import type { AtRuleBlock, Block } from "#src/css/parse/syntax/parser.js";
import { BlockKind, CssSyntaxError, parseCss } from "#src/css/parse/syntax/parser.js";
import type { SourcePosition } from "#src/css/translate/types.js";

// The stylesheets an `@import` names, written in its place by the build: a
// window has one stylesheet, the importing one, with the imported rules at its
// top. Each line of the joined text remembers the file and the line it is from.

/** A stylesheet an `@import` names, as the build read it. */
export interface ImportedFile {
  /** Names the file in messages: its path from the root of the app. */
  readonly id: string;
  /** The file's own path, which its own imports are relative to. */
  readonly file: string;
  /** The way to its folder from the folder of the stylesheet that imports first, ending with a slash. */
  readonly base: string;
  readonly css: string;
}

/** Finds the stylesheets the imports of one stylesheet name. */
export interface ImportReader {
  /** The path of the stylesheet whose imports these are. */
  readonly file: string;
  /** The stylesheet `specifier` names in the file `importer`; null when there is none. */
  read(input: {
    specifier: string;
    importer: string;
  }): ImportedFile | null;
}

/** An `@import` whose stylesheet stands in its place. */
export interface InlinedImport extends ImportedFile {
  readonly statement: ImportStatement;
}

/** Where a position of the joined text was written: `source` is the imported file, null for the importing one. */
export interface ImportPosition {
  readonly source: ImportedFile | null;
  readonly at: SourcePosition;
}

/** Something wrong with an `@import`, at the place that says it. */
interface ImportProblem extends ImportPosition {
  readonly message: string;
}

interface LineOrigin {
  readonly source: ImportedFile | null;
  readonly line: number;
  /** How far the line was written to the right of where it stands now. */
  readonly shift: number;
}

interface Piece {
  readonly text: string;
  readonly origins: readonly LineOrigin[];
}

const NEWLINE = "\n";
const WEB_ADDRESS = /^(?:[a-z][a-z\d+.-]*:)?\/\//iu;
// The rules the build itself puts at the top of a component's style
const GENERATED_RULE = /^:where\(\.wsc-/u;
const BEFORE_IMPORTS: ReadonlySet<string> = new Set(["charset", "import", "layer"]);
const IMPORT = "import";
const AT_IMPORT = "@import";

// The part of a file from `start` to `end`, each line with where it was written.
function pieceOf({ css, source, start, end }: {
  css: string;
  source: ImportedFile | null;
  start: number;
  end: number;
}) {
  const before = css.slice(0, start).split(NEWLINE);
  const firstLine = before.length;
  const shift = before.at(-1)?.length ?? 0;
  const text = css.slice(start, end);
  return {
    text,
    origins: text.split(NEWLINE).map((_, i) => ({
      source,
      line: firstLine + i,
      shift: i === 0 ? shift : 0
    }))
  } satisfies Piece;
}

function joined(pieces: readonly Piece[]) {
  return {
    text: pieces.map(({ text }) => text).join(NEWLINE),
    origins: pieces.flatMap(({ origins }) => origins)
  } satisfies Piece;
}

// An `@import` after another rule does nothing in a browser either.
function isLate({ block, blocks }: {
  block: AtRuleBlock;
  blocks: readonly Block[];
}) {
  return blocks.slice(0, blocks.indexOf(block)).some(earlier => {
    const isRule = earlier.kind === BlockKind.RULE;
    if (isRule) {
      return !GENERATED_RULE.test(earlier.selector);
    }

    const isLayerBlock = earlier.name === "layer" && earlier.children !== null;
    return isLayerBlock || !BEFORE_IMPORTS.has(earlier.name);
  });
}

function refusalOf({ statement, block, blocks }: {
  statement: ImportStatement | null;
  block: AtRuleBlock;
  blocks: readonly Block[];
}) {
  const isUnreadable = statement === null;
  if (isUnreadable) {
    return `@import ${block.prelude}: write the file, such as @import "./theme.css";`;
  }

  const isRemote = WEB_ADDRESS.test(statement.specifier);
  if (isRemote) {
    return `@import ${statement.specifier}: a stylesheet is a file of the app, not a web address: save it beside the component, and a web font as a file for @font-face`;
  }

  return isLate({
    block,
    blocks
  }) ? `@import ${statement.specifier} must come before every other rule: only @charset and the names of @layer may be above it` : null;
}

function importsIn(css: string) {
  const isImporting = css.toLowerCase().includes(AT_IMPORT);
  if (!isImporting) {
    return {
      blocks: [],
      imports: []
    };
  }

  try {
    const blocks = parseCss(css);
    return {
      blocks,
      imports: blocks.filter(block => block.kind === BlockKind.AT_RULE && block.name === IMPORT)
        .flatMap(block => (block.kind === BlockKind.AT_RULE ? [block] : []))
    };
  } catch (error) {
    if (!(error instanceof CssSyntaxError)) {
      throw error;
    }

    // The reader of the whole text reports it, at the same place
    return {
      blocks: [],
      imports: []
    };
  }
}

/**
 * Writes every `@import` of a stylesheet, and of the stylesheets it brings, as
 * `@import <index> { <the stylesheet> }`, where `index` is its place among
 * `imports`. A file on the way to itself is not brought again, as in CSS; the
 * `supports()` of an import is answered here, and one that does not hold brings
 * nothing. One that cannot be read is a problem, and stays as it is.
 */
export function inlineImports({ css, reader, problemsOf }: {
  css: string;
  reader: ImportReader;
  problemsOf: ProblemsOf;
}) {
  const imports: InlinedImport[] = [];
  const problems: ImportProblem[] = [];

  function answer({ statement, importer }: {
    statement: ImportStatement;
    importer: ImportedFile | null;
  }) {
    const isHeld = statement.supports === "" ? true : supportsHolds({
      condition: statement.supports,
      problemsOf
    });
    const isUnreadable = isHeld === null;
    if (isUnreadable) {
      return {
        found: null,
        message: `@import supports(${statement.supports}) is not a condition: write supports(display: grid)`
      };
    }

    const found = isHeld ? reader.read({
      specifier: statement.specifier,
      importer: importer?.file ?? reader.file
    }) : null;
    const isMissing = isHeld && found === null;
    return {
      found,
      message: isMissing ? `@import ${statement.specifier}: there is no such file beside ${importer?.id ?? "this stylesheet"}` : null
    };
  }

  function inlineFile({ css: text, source, chain }: {
    css: string;
    source: ImportedFile | null;
    /** The files this one was imported through, itself included. */
    chain: readonly string[];
  }) {
    const { blocks, imports: statements } = importsIn(text);
    const pieces: Piece[] = [];
    let written = 0;
    for (const block of statements) {
      const statement = readImportStatement(block.prelude);
      const refusal = refusalOf({
        statement,
        block,
        blocks
      });
      const { found, message } = refusal !== null || statement === null ? {
        found: null,
        message: refusal
      } : answer({
        statement,
        importer: source
      });
      const isProblem = message !== null;
      if (isProblem) {
        problems.push({
          message,
          source,
          at: block.at
        });
      }

      pieces.push(
        pieceOf({
          css: text,
          source,
          start: written,
          end: block.start
        })
      );
      written = block.end;
      const isBrought = found !== null && statement !== null && !chain.includes(found.file);
      if (!isBrought) {
        continue;
      }

      const { origins: [opening] } = pieceOf({
        css: text,
        source,
        start: block.start,
        end: block.start
      });
      imports.push({
        ...found,
        statement
      });
      pieces.push(
        {
          text: `${AT_IMPORT} ${imports.length - 1} {`,
          origins: opening === undefined ? [] : [opening]
        },
        inlineFile({
          css: found.css,
          source: found,
          chain: [...chain, found.file]
        }),
        {
          text: "}",
          origins: opening === undefined ? [] : [opening]
        }
      );
    }

    pieces.push(
      pieceOf({
        css: text,
        source,
        start: written,
        end: text.length
      })
    );
    return joined(pieces);
  }
  const { text, origins } = inlineFile({
    css,
    source: null,
    chain: [reader.file]
  });
  return {
    css: text,
    imports,
    problems,
    /** Where a position of the joined text was written. */
    originOf({ line, column }: SourcePosition) {
      const { source = null, line: written = line, shift = 0 } = origins[line - 1] ?? {};
      return {
        source,
        at: {
          line: written,
          column: column + shift
        }
      } satisfies ImportPosition;
    }
  };
}
