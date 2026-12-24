import { isUsingKind, UsingKind } from "./module-source.ts";
import type { ModuleSource } from "./module-source.ts";
import { EditBuffer } from "#src/vite/hot-swap/edit-buffer.js";
import type { ESTree, Plugin } from "vite";

/**
 * A `using` at the top level of a module, in a build. JavaScript disposes the
 * resource when that module has run; a bundle has no such moment, since
 * the bundler joins the modules into one: the resource would live until the
 * whole app had started, or, in a module that loads later, would never be
 * disposed. So the build writes the disposal where the module ends. The dev
 * server runs each module by itself and needs none of this.
 */
const PLUGIN_NAME = "winui-svelte:module-using";
const USING_TEXT = /\busing\b/u;
const STACK = "__winuiUsing";

function topLevelUsing(program: ESTree.Program) {
  return program.body.flatMap(statement => statement.type === "VariableDeclaration" && isUsingKind(statement.kind) ? [statement] : []);
}

// What takes a resource into the stack. A `using` beside an `await using` is still disposed by its own
// Symbol.dispose, which an asynchronous stack would pass over for a Symbol.asyncDispose
function holderOf({ kind, hasAsync }: {
  kind: string;
  hasAsync: boolean;
}) {
  const isSyncAmongAsync = hasAsync && kind !== UsingKind.ASYNC;
  return isSyncAmongAsync ? `${STACK}.adopt(new DisposableStack(), held => held.dispose())` : STACK;
}

/**
 * The module with its top-level `using` declarations held by a
 * `DisposableStack` that is disposed where the module ends; null when it has
 * none. The order, the errors and `null` resources are the stack's, which are
 * the declaration's own. A module that throws while it runs leaves its
 * resources open, as nothing after the throw runs.
 */
export function lowerModuleUsing({ code, program, id }: ModuleSource) {
  const statements = topLevelUsing(program);
  if (statements.length === 0) {
    return null;
  }

  const output = new EditBuffer(code);
  const hasAsync = statements.some(statement => statement.kind === UsingKind.ASYNC);
  for (const { start, kind, declarations } of statements) {
    output.overwrite({
      start,
      end: declarations[0]?.start ?? start,
      text: "const "
    });
    const holder = holderOf({
      kind,
      hasAsync
    });
    for (const { init } of declarations) {
      if (init === null) {
        continue;
      }

      output.appendLeft({
        position: init.start,
        text: `${holder}.use((`
      });
      output.appendLeft({
        position: init.end,
        text: "))"
      });
    }
  }

  output.prepend(`const ${STACK} = new ${hasAsync ? "AsyncDisposableStack" : "DisposableStack"}();\n`);
  output.append(hasAsync ? `\nawait ${STACK}.disposeAsync();\n` : `\n${STACK}.dispose();\n`);
  return output.result(id);
}

/** The plugin that does it, for every module a build bundles. */
export function moduleUsing() {
  return {
    name: PLUGIN_NAME,
    apply: "build",
    transform(code, id) {
      return USING_TEXT.test(code) ? lowerModuleUsing({
        code,
        program: this.parse(code),
        id
      }) : null;
    }
  } satisfies Plugin;
}
