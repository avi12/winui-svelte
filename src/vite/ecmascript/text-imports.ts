import type { ModuleSource } from "./module-source.ts";
import { EditBuffer } from "#src/vite/hot-swap/edit-buffer.js";
import { nodesOf } from "#src/vite/hot-swap/syntax.js";
import type { Plugin } from "vite";
import { z } from "zod";

/**
 * Text imports: `import text from "./a.txt" with { type: "text" }`, and
 * `import("./a.txt", { with: { type: "text" } })`. Vite reads no attribute,
 * so each is written as Vite's own import of a file's text, `?raw`: it is then
 * watched, swapped, and bundled into the build like any module.
 */
const PLUGIN_NAME = "winui-svelte:text-imports";
// Only a module that writes both can hold one, so the rest is never parsed
const ATTRIBUTE_TEXT = /\bwith\b/u;
const TYPE_TEXT = /["']text["']/u;
const TEXT_TYPE = "text";
const QUERY_START = "?";
const RAW_QUERY = "?raw";
const RAW_AFTER_QUERY = "&raw";

const spanShape = {
  start: z.number(),
  end: z.number()
};
const typeKeySchema = z.union([z.looseObject({ name: z.literal("type") }), z.looseObject({ value: z.literal("type") })]);
const withKeySchema = z.union([z.looseObject({ name: z.literal("with") }), z.looseObject({ value: z.literal("with") })]);
const textAttributeSchema = z.looseObject({
  key: typeKeySchema,
  value: z.looseObject({ value: z.literal(TEXT_TYPE) })
});
const statementSchema = z.looseObject({
  ...spanShape,
  type: z.enum(["ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration"]),
  source: z.looseObject({
    ...spanShape,
    value: z.string()
  }),
  attributes: z.array(z.unknown())
});
const callSchema = z.looseObject({
  ...spanShape,
  type: z.literal("ImportExpression"),
  source: z.looseObject({
    ...spanShape,
    type: z.string()
  }),
  options: z.looseObject({
    properties: z.array(z.unknown())
  })
});
const withPropertySchema = z.looseObject({
  key: withKeySchema,
  value: z.looseObject({
    properties: z.array(z.unknown())
  })
});
const pathSchema = z.union([
  z.looseObject({
    type: z.literal("Literal"),
    value: z.string()
  }), z.looseObject({
    type: z.literal("TemplateLiteral"),
    quasis: z.array(z.looseObject({ value: z.looseObject({ raw: z.string() }) }))
  })
]);

/** A text import whose path is worked out as it runs, which no build can bundle. */
export class TextImportError extends Error {
  /** Where the path starts in the module's JavaScript. */
  readonly position: number;

  constructor(position: number) {
    super("the path of a text import must be a string or a template literal, so that the build can find the file");
    this.name = "TextImportError";
    this.position = position;
  }
}

function hasTextAttribute(attributes: readonly unknown[]) {
  return attributes.some(attribute => textAttributeSchema.safeParse(attribute).success);
}

function rawQueryFor(path: string) {
  return path.includes(QUERY_START) ? RAW_AFTER_QUERY : RAW_QUERY;
}

// The `with { ... }` of a statement goes with its path, and the newlines it held stay, so no line moves
function rewriteStatement({ statement, code, output }: {
  statement: z.infer<typeof statementSchema>;
  code: string;
  output: EditBuffer;
}) {
  const { source, end } = statement;
  const newlines = code.slice(source.end, end).replaceAll(/[^\n]/gu, "");
  output.overwrite({
    start: source.start,
    end,
    text: `${JSON.stringify(`${source.value}${rawQueryFor(source.value)}`)};${newlines}`
  });
}

function rewriteCall({ call, code, output }: {
  call: z.infer<typeof callSchema>;
  code: string;
  output: EditBuffer;
}) {
  const { source, end } = call;
  const path = pathSchema.safeParse(source);
  if (!path.success) {
    throw new TextImportError(source.start);
  }

  const { data } = path;
  const written = data.type === "Literal" ? data.value : data.quasis.map(({ value }) => value.raw).join("");
  const text = code.slice(source.start, source.end);
  const query = rawQueryFor(written);
  output.overwrite({
    start: source.start,
    end,
    text: `${text.slice(0, -1)}${query}${text.slice(-1)})`
  });
}

/** The module with its text imports as Vite reads them; null when it has none. */
export function rewriteTextImports({ code, program, id }: ModuleSource) {
  const output = new EditBuffer(code);
  let isChanged = false;
  for (const statement of program.body) {
    const parsed = statementSchema.safeParse(statement);
    const isText = parsed.success && hasTextAttribute(parsed.data.attributes);
    if (!isText) {
      continue;
    }

    isChanged = true;
    rewriteStatement({
      statement: parsed.data,
      code,
      output
    });
  }

  for (const node of nodesOf(program)) {
    const parsed = callSchema.safeParse(node);
    const options = parsed.success ? parsed.data.options.properties : [];
    const isText = options.some(property => {
      const written = withPropertySchema.safeParse(property);
      return written.success && hasTextAttribute(written.data.value.properties);
    });
    if (!isText || !parsed.success) {
      continue;
    }

    isChanged = true;
    rewriteCall({
      call: parsed.data,
      code,
      output
    });
  }

  return isChanged ? output.result(id) : null;
}

/** The plugin that does it, in the dev server and in a build. */
export function textImports() {
  return {
    name: PLUGIN_NAME,
    transform(code, id) {
      const isCandidate = ATTRIBUTE_TEXT.test(code) && TYPE_TEXT.test(code);
      if (!isCandidate) {
        return null;
      }

      try {
        return rewriteTextImports({
          code,
          program: this.parse(code),
          id
        });
      } catch (error) {
        if (error instanceof TextImportError) {
          this.error(error.message, error.position);
        }

        throw error;
      }
    }
  } satisfies Plugin;
}
