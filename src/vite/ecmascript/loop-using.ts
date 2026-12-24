import { isUsingKind } from "./module-source.ts";
import type { ModuleSource } from "./module-source.ts";
import { EditBuffer } from "#src/vite/hot-swap/edit-buffer.js";
import { nodesOf } from "#src/vite/hot-swap/syntax.js";
import type { Plugin } from "vite";
import { z } from "zod";

/**
 * `for (using file = open(); condition; step)`. V8 gives every round of such a
 * loop its own copy of the variable, as it must for a `let`, and disposes each
 * copy: one resource is disposed once a round and once more at the end. The
 * declaration is put in a block around the loop, where it means the same and
 * is disposed once.
 */
const PLUGIN_NAME = "winui-svelte:loop-using";
const LOOP_TEXT = /\bfor\s*\(\s*(?:await\s+)?using\b/u;

const spanSchema = z.looseObject({
  start: z.number(),
  end: z.number()
});
const loopSchema = z.looseObject({
  type: z.literal("ForStatement"),
  init: spanSchema.extend({ kind: z.unknown() })
});
const labelSchema = spanSchema.extend({
  type: z.literal("LabeledStatement"),
  body: spanSchema
});

/** The module with those declarations before their loops; null when it has none. */
export function lowerLoopUsing({ code, program, id }: ModuleSource) {
  const output = new EditBuffer(code);
  const nodes = nodesOf(program);
  // A label must stay on its loop, for a `continue` that names it
  const labels = new Map(nodes.flatMap(node => {
    const { data } = labelSchema.safeParse(node);
    return data === undefined ? [] : [[data.body.start, data.start]];
  }));
  let isChanged = false;
  for (const node of nodes) {
    const init = loopSchema.safeParse(node).data?.init;
    const isUsing = init !== undefined && isUsingKind(init.kind);
    if (!isUsing) {
      continue;
    }

    let { start } = node;
    for (let outer = labels.get(start); outer !== undefined; outer = labels.get(start)) {
      start = outer;
    }

    isChanged = true;
    output.appendLeft({
      position: start,
      text: `{ ${code.slice(init.start, init.end)}; `
    });
    output.remove({
      start: init.start,
      end: init.end
    });
    output.appendLeft({
      position: node.end,
      text: " }"
    });
  }

  return isChanged ? output.result(id) : null;
}

/** The plugin that does it, in the dev server and in a build. */
export function loopUsing() {
  return {
    name: PLUGIN_NAME,
    transform(code, id) {
      return LOOP_TEXT.test(code) ? lowerLoopUsing({
        code,
        program: this.parse(code),
        id
      }) : null;
    }
  } satisfies Plugin;
}
