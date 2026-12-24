import { isUsingKind } from "./module-source.ts";
import { templateAst } from "#src/css/parse/syntax/template-ast.js";
import { frameOf, positionAt } from "#src/css/validate/diagnostic.js";
import type { ValidationPosition } from "#src/css/validate/diagnostic.js";
import { spanOf } from "#src/vite/entrypoints/tray/node-span.js";

const USING_TEXT = /\busing\b/u;
const VARIABLE_DECLARATION = "VariableDeclaration";
const CODE = "winui-svelte/instance-using";
const DEFAULT_FILENAME = "component.svelte";

/**
 * A `using` at the top level of a component's instance script. JavaScript
 * disposes it when its block ends, and that block is the component's setup:
 * the resource would be gone before the first paint. It has the fields of
 * Svelte's own compile errors, so the dev server, the build, `svelte-check`
 * and the editor show it as they show those.
 */
export class InstanceUsingError extends Error {
  readonly code: string;
  readonly filename: string;
  readonly start: ValidationPosition;
  readonly end: ValidationPosition;
  readonly frame: string;

  constructor({ source, filename, kind, start, end }: {
    source: string;
    filename: string;
    kind: string;
    start: number;
    end: number;
  }) {
    const from = positionAt({
      source,
      character: start
    });
    super(
      `\`${kind}\` at the top level of a component is disposed as soon as the component is set up (line ${from.line}): make the resource in an $effect that returns its cleanup, or write \`${kind}\` inside the function that needs it`
    );
    this.name = "InstanceUsingError";
    this.code = CODE;
    this.filename = filename;
    this.start = from;
    this.end = positionAt({
      source,
      character: end
    });
    this.frame = frameOf({
      source,
      start: this.start,
      end: this.end
    });
  }
}

/**
 * Refuses a component whose instance script declares a `using` at its top
 * level. One in a block, a loop head, a function or `<script module>` is
 * JavaScript's own and stays.
 *
 * @param component - The component's source, and its path for the message.
 * @throws {InstanceUsingError} At the declaration.
 */
export function refuseInstanceUsing({ source, filename = DEFAULT_FILENAME }: {
  source: string;
  filename?: string | undefined;
}) {
  if (!USING_TEXT.test(source)) {
    return;
  }

  for (const statement of templateAst(source).instance?.content.body ?? []) {
    const isUsing = statement.type === VARIABLE_DECLARATION && isUsingKind(statement.kind);
    if (!isUsing) {
      continue;
    }

    throw new InstanceUsingError({
      source,
      filename,
      kind: statement.kind,
      ...spanOf(statement)
    });
  }
}
