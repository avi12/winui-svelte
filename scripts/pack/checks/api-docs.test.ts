import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import typescript from "typescript";

// Every value (function, class, constant) a hand-written entry point exports is documented in API.md or
// src/css/API.md. The generated components are documented as a family, and
// the entry points that only re-export them are skipped.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..", "..");
const DOCUMENTED_AS_FAMILY = new Set(["./components", "./enums"]);
const GUIDE = readdirSync(path.join(PACKAGE_ROOT, "docs", "guide")).map(file => path.join("docs", "guide", file));
const DOCS = ["API.md", "src/css/API.md", "src/state/README.md", "README.md", ...GUIDE].map(file => readFileSync(path.join(PACKAGE_ROOT, file), "utf8")).join("\n");

// One program over every entry: each file they share is parsed and checked once.
function exportsOf(entries: readonly string[]) {
  const program = typescript.createProgram([...entries], {
    allowJs: false,
    skipLibCheck: true,
    noEmit: true
  });
  const checker = program.getTypeChecker();
  return (entry: string) => {
    const source = program.getSourceFile(entry);
    const symbol = source === undefined ? undefined : checker.getSymbolAtLocation(source);
    return symbol === undefined ? [] : checker.getExportsOfModule(symbol).filter(exported => {
      const target = exported.flags & typescript.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
      return (target.flags & typescript.SymbolFlags.Value) !== 0;
    }).map(exported => exported.getName());
  };
}

test("API.md documents every public export of the hand-written entry points", () => {
  const manifest: { exports: Record<string, { types?: string }> } = JSON.parse(readFileSync(path.join(PACKAGE_ROOT, "package.json"), "utf8"));
  const missing: string[] = [];
  const entries: {
    subpath: string;
    file: string;
  }[] = [];
  for (const [subpath, { types }] of Object.entries(manifest.exports)) {
    const isChecked = types !== undefined && !DOCUMENTED_AS_FAMILY.has(subpath);
    if (isChecked) {
      entries.push({
        subpath,
        file: path.join(PACKAGE_ROOT, types)
      });
    }
  }

  const exportedNames = exportsOf(entries.map(({ file }) => file));
  for (const { subpath, file } of entries) {
    for (const name of exportedNames(file)) {
      const isGenerated = name !== "default" && /^[A-Z]/u.test(name) && subpath === ".";
      const isDocumented = new RegExp(String.raw`\b${name}\b`, "u").test(DOCS);
      const isMissing = !isDocumented && !isGenerated;
      if (isMissing) {
        missing.push(`${subpath}: ${name}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});
