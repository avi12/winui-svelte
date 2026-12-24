import { isBun } from "#src/runtime/runtime-engine.js";

// Bun's transpiler writes `using` as calls of helpers only Bun has, and drops an import's attributes. Both are hidden
// from it in names that are put back after: what looks like either inside a string is put back the same.
const USING = /\b(?<awaited>await\s+)?using[^\S\r\n]+(?!(?:in|of|instanceof|as|satisfies)\b)(?=[\p{ID_Start}$_])/gu;
const HIDDEN_USING = /\bconst __winui(?<kind>Await)?Using__/gu;
const ATTRIBUTES = /(?<keyword>\b(?:from|import)\s*)(?<quote>["'])(?<specifier>[^"'\n]*)\k<quote>\s*with\s*(?<attributes>\{[^}]*\})/gu;
const HIDDEN_ATTRIBUTES = /(?<specifier>[^"'\n]*)\?__winuiWith=(?<attributes>[\w%.~!*()-]*)(?<quote>["'])/gu;

function withNewerSyntaxHidden(source: string) {
  return source
    .replace(USING, (_match, awaited: string | undefined) => `const __winui${awaited === undefined ? "" : "Await"}Using__`)
    .replace(ATTRIBUTES, (_match, keyword: string, quote: string, specifier: string, attributes: string) => `${keyword}${quote}${specifier}?__winuiWith=${encodeURIComponent(attributes).replaceAll("'", "%27")}${quote}`);
}

function withNewerSyntaxShown(code: string) {
  return code
    .replace(HIDDEN_USING, (_match, kind: string | undefined) => kind === undefined ? "using " : "await using ")
    .replace(HIDDEN_ATTRIBUTES, (_match, specifier: string, attributes: string, quote: string) => `${specifier}${quote} with ${decodeURIComponent(attributes)}`);
}

/**
 * The JavaScript of a TypeScript module, with its types removed and nothing
 * else dropped. Node.js keeps every line where it was; Bun reprints the module.
 *
 * @param source - The module's TypeScript.
 * @returns The module's JavaScript.
 */
export function stripTypes(source: string) {
  if (isBun()) {
    // Left to itself the transpiler also drops branches and statements it can prove unused, `$effect` bodies included.
    const transpiler = new Bun.Transpiler({
      loader: "ts",
      deadCodeElimination: false,
      trimUnusedImports: false
    });
    return withNewerSyntaxShown(transpiler.transformSync(withNewerSyntaxHidden(source)));
  }

  return process.getBuiltinModule("node:module").stripTypeScriptTypes(source);
}
