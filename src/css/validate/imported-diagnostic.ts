import { frameOf, positionAt, type ValidationDiagnostic } from "./diagnostic.ts";

const IMPORT_STATEMENT = /@import\b[^;]*;?/iu;

/**
 * A problem of a stylesheet a component imports as an editor can show it: an
 * editor marks the file it has open, so the mark is on the component's
 * `@import` and the message says the other file and its line. A problem of the
 * component itself is as it was.
 */
export function atImport({ diagnostic, source, filename }: {
  diagnostic: ValidationDiagnostic;
  source: string;
  filename: string;
}) {
  const statement = diagnostic.filename === filename ? null : IMPORT_STATEMENT.exec(source);
  const isOwn = statement === null;
  if (isOwn) {
    return diagnostic;
  }

  const start = positionAt({
    source,
    character: statement.index
  });
  const end = positionAt({
    source,
    character: statement.index + statement[0].length
  });
  const { line, column } = diagnostic.start;
  return {
    ...diagnostic,
    filename,
    message: `${diagnostic.filename}:${line}:${column + 1}: ${diagnostic.message}`,
    start,
    end,
    frame: frameOf({
      source,
      start,
      end
    })
  } satisfies ValidationDiagnostic;
}
