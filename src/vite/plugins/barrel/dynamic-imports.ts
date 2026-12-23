import { nodesOf } from "#src/vite/hot-swap/syntax.js";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";
import { z } from "zod";
import { nameOf, nameSchema } from "./origins.ts";
import type { Origins } from "./origins.ts";

/**
 * The imports made as the code runs that name what they take: a window's
 * thread loads the package once the runtime is up, with
 * `const { mountControl } = await import("winui-svelte")`.
 */
const importSchema = z.looseObject({
  type: z.literal("ImportExpression"),
  start: z.number(),
  end: z.number(),
  source: z.looseObject({ value: z.string() })
});
// A rest element or a computed key could take any name, so neither fits
const propertySchema = z.looseObject({
  type: z.literal("Property"),
  computed: z.literal(false),
  key: nameSchema
});
const patternSchema = z.looseObject({
  type: z.literal("ObjectPattern"),
  properties: z.array(propertySchema)
});
// const { a } = await import("...")
const awaitedSchema = z.looseObject({
  type: z.literal("VariableDeclarator"),
  id: patternSchema,
  init: z.looseObject({
    type: z.literal("AwaitExpression"),
    argument: importSchema
  })
}).transform(({ id, init }) => ({
  pattern: id,
  request: init.argument
}));
// import("...").then(({ a }) => ...)
const chainedSchema = z.looseObject({
  type: z.literal("CallExpression"),
  callee: z.looseObject({
    type: z.literal("MemberExpression"),
    object: importSchema,
    property: z.looseObject({ name: z.literal("then") })
  }),
  arguments: z.tuple([z.looseObject({ params: z.tuple([patternSchema]) })], z.unknown())
}).transform(({ callee, arguments: [callback] }) => ({
  pattern: callback.params[0],
  request: callee.object
}));
const namedImportSchema = z.union([awaitedSchema, chainedSchema]);

// An import made as the code runs, and the names its result is taken apart into
interface NamedImport {
  readonly start: number;
  readonly end: number;
  readonly source: string;
  readonly names: readonly string[];
}

/** Every import made as the code runs whose names can be told. */
export function namedImports(program: SyntaxNode) {
  const found: NamedImport[] = [];
  for (const node of nodesOf(program)) {
    const parsed = namedImportSchema.safeParse(node);
    if (!parsed.success) {
      continue;
    }

    const { pattern, request } = parsed.data;
    found.push({
      start: request.start,
      end: request.end,
      source: request.source.value,
      names: pattern.properties.map(({ key }) => nameOf(key)).filter(name => name !== undefined)
    });
  }

  return found;
}

/**
 * An expression that resolves to those names, each from the module that
 * declares it, loaded in turn as a barrel loads its own; null when the barrel
 * does not export one of them.
 */
export function flattenedImport({ names, origins }: {
  names: readonly string[];
  origins: Origins;
}) {
  const members: string[] = [];
  for (const name of names) {
    const origin = origins.get(name);
    if (origin === undefined) {
      return null;
    }

    members.push(`${JSON.stringify(name)}: (await import(${JSON.stringify(origin.file.replaceAll("\\", "/"))}))[${JSON.stringify(origin.name)}]`);
  }

  return `(async () => ({ ${members.join(", ")} }))()`;
}
