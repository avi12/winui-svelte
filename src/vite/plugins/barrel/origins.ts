import { existsSync, readFileSync } from "node:fs";
import { stripTypes } from "#src/runtime/strip-types.js";
import path from "node:path";
import { z } from "zod";

/** Which module declares each name a barrel exports. */
const TYPESCRIPT_EXTENSION = ".ts";

/** A name in the syntax tree, written as an identifier or as a string. */
export const nameSchema = z.looseObject({
  name: z.string().optional(),
  value: z.string().optional()
});
const specifierSchema = z.looseObject({
  type: z.string(),
  local: nameSchema,
  imported: nameSchema.optional(),
  exported: nameSchema.optional()
});
const statementSchema = z.looseObject({
  type: z.string(),
  start: z.number(),
  end: z.number(),
  source: z.looseObject({ value: z.string() }).nullish(),
  specifiers: z.array(specifierSchema).optional(),
  declaration: z.looseObject({
    id: z.looseObject({ name: z.string() }).optional(),
    declarations: z.array(z.looseObject({ id: nameSchema })).optional()
  }).nullish()
});

/** A module's statements, as far as its imports and exports go. */
export const programSchema = z.looseObject({ body: z.array(statementSchema) });

/** A statement of a module. */
export type Statement = z.infer<typeof statementSchema>;
/** One name of an import or an export. */
export type Specifier = z.infer<typeof specifierSchema>;

/** Where a name is declared: the module, and the name it has there (`default` for a component). */
export interface Origin {
  file: string;
  name: string;
}

/** Reads JavaScript into a syntax tree. */
export type Parse = (code: string) => unknown;
/** Each exported name, and where it is declared. */
export type Origins = Map<string, Origin>;

/** The name a specifier gives, written as an identifier or as a string. */
export function nameOf(node: z.infer<typeof nameSchema> | undefined) {
  return node?.name ?? node?.value;
}

function declaredNames(statement: Statement) {
  const declaration = statement.declaration;
  const names = declaration?.id === undefined ? [] : [declaration.id.name];
  const variables = (declaration?.declarations ?? []).map(variable => variable.id.name);
  return [...names, ...variables].filter(name => name !== undefined);
}

function sourceFileOf({ importer, source }: {
  importer: string;
  source: string;
}) {
  const direct = path.resolve(path.dirname(importer), source);
  return existsSync(direct) ? direct : direct.replace(/\.js$/u, ".ts");
}

function addStatement({ origins, statement, file, parse, known }: {
  origins: Origins;
  statement: Statement;
  file: string;
  parse: Parse;
  known: Map<string, Origins>;
}) {
  const source = statement.source?.value;
  const target = source === undefined ? file : sourceFileOf({
    importer: file,
    source
  });
  const isExportAll = statement.type === "ExportAllDeclaration";
  if (isExportAll) {
    for (const [name, origin] of originsOf({
      file: target,
      parse,
      known
    })) {
      origins.set(name, origin);
    }
  }

  const isNamedExport = statement.type === "ExportNamedDeclaration";
  if (!isNamedExport) {
    return;
  }

  for (const specifier of statement.specifiers ?? []) {
    const name = nameOf(specifier.local);
    const exported = nameOf(specifier.exported) ?? name;
    const isNamed = name !== undefined && exported !== undefined;
    if (isNamed) {
      origins.set(exported, {
        file: target,
        name
      });
    }
  }

  for (const name of declaredNames(statement)) {
    origins.set(name, {
      file,
      name
    });
  }
}

/**
 * The names a module exports and where each is declared, following the
 * `export * from` and `export { a as b } from` of a barrel to the modules
 * that declare them. A name the module declares itself is its own origin.
 */
export function originsOf({ file, parse, known }: {
  file: string;
  parse: Parse;
  known: Map<string, Origins>;
}) {
  const cached = known.get(file);
  const isKnown = cached !== undefined;
  if (isKnown) {
    return cached;
  }

  const origins: Origins = new Map();
  known.set(file, origins);
  const source = readFileSync(file, "utf8");
  const isTypeScript = file.endsWith(TYPESCRIPT_EXTENSION);
  const javascript = isTypeScript ? stripTypes(source) : source;
  const program = programSchema.parse(parse(javascript));
  for (const statement of program.body) {
    addStatement({
      origins,
      statement,
      file,
      parse,
      known
    });
  }

  return origins;
}
