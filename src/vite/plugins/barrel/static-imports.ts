import { nameOf } from "./origins.ts";
import type { Origins, Specifier, Statement } from "./origins.ts";

/** The statements that name what they take from a barrel, as statements that take it from the modules that declare it. */
const StatementKind = {
  IMPORT: "ImportDeclaration",
  EXPORT: "ExportNamedDeclaration"
} as const;
const KEYWORDS: ReadonlyMap<string, string> = new Map([
  [StatementKind.IMPORT, "import"],
  [StatementKind.EXPORT, "export"]
]);

// The name asked of the barrel, and the one the statement gives it.
function namesOf({ kind, specifier }: {
  kind: string;
  specifier: Specifier;
}) {
  if (kind === StatementKind.EXPORT) {
    return {
      asked: nameOf(specifier.local),
      given: nameOf(specifier.exported)
    };
  }

  return {
    asked: specifier.type === "ImportSpecifier" ? nameOf(specifier.imported) : undefined,
    given: nameOf(specifier.local)
  };
}

/** The module an import or an export of names takes them from; undefined for any other statement. */
export function sourceOf(statement: Statement) {
  return KEYWORDS.has(statement.type) ? statement.source?.value : undefined;
}

/**
 * The statement as one per module that declares its names; null when it
 * cannot be told name by name (a namespace or default import, or a name the
 * barrel does not export).
 */
export function flattenedStatement({ statement, origins }: {
  statement: Statement;
  origins: Origins;
}) {
  const grouped = new Map<string, string[]>();
  for (const specifier of statement.specifiers ?? []) {
    const { asked, given } = namesOf({
      kind: statement.type,
      specifier
    });
    const origin = origins.get(asked ?? "");
    const isFlat = origin !== undefined && given !== undefined;
    if (!isFlat) {
      return null;
    }

    const alias = origin.name === given ? given : `${origin.name} as ${given}`;
    grouped.set(origin.file, [...grouped.get(origin.file) ?? [], alias]);
  }

  const keyword = KEYWORDS.get(statement.type);
  return [...grouped]
    .map(([file, names]) => `${keyword} { ${names.join(", ")} } from ${JSON.stringify(file.replaceAll("\\", "/"))};`)
    .join(" ");
}
