import { filesIn } from "#scripts/files-in.ts";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Every `#winui/<path>` the built code imports must have its binding in dist/bindings: the bindings
// are generated per class (scripts/codegen/tables.ts), and one left out (0.0.20 shipped without
// InputDesktopResourceCursor, from CI's stale binding cache) breaks every app that loads the module
// importing it. Run after `bun run build`, before publishing.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..", "..");
const DIST = path.join(PACKAGE_ROOT, "dist");
const BINDINGS = path.join(DIST, "bindings");
const WINUI_IMPORT = /["']#winui\/(?<binding>[\w/]+)["']/gu;
const BUILT_CODE = /\.js$/u;
const LISTED = 20;

function importedBindings() {
  const bindings = new Set<string>();
  const code = filesIn(DIST).filter(file => BUILT_CODE.test(file) && !file.startsWith(BINDINGS));
  for (const file of code) {
    for (const match of readFileSync(file, "utf8").matchAll(WINUI_IMPORT)) {
      const binding = match.groups?.["binding"];
      if (binding !== undefined) {
        bindings.add(binding);
      }
    }
  }

  return bindings;
}

// Specifiers the package maps elsewhere (#winui/lifetime and the like) resolve outside dist/bindings
function isGenerated(binding: string) {
  return binding.includes("/");
}

const missing = [...importedBindings()]
  .filter(isGenerated)
  .filter(binding => !existsSync(path.join(BINDINGS, `${binding}.js`)));
if (missing.length > 0) {
  throw new Error(
    `dist imports bindings it does not hold (add them to scripts/codegen/tables.ts and regenerate):\n${missing.slice(0, LISTED).join("\n")}`
  );
}

console.log("Every #winui binding the built code imports is in dist/bindings");
