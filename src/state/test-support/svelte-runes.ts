import { readFileSync } from "node:fs";
import { isBun } from "#src/runtime/runtime-engine.js";
import { stripTypes } from "#src/runtime/strip-types.js";
import { fileURLToPath } from "node:url";
import { compileModule } from "svelte/compiler";

// Lets a test import `.svelte.ts` modules (runes) from source: Svelte resolves
// to its browser build, whose `$state` is reactive, and a rune module is
// compiled as it loads. Import this before the module under test. Under Bun the
// browser build comes from `--conditions=browser`.

const svelteFolder = /[\\/]node_modules[\\/]svelte[\\/]/u;
const RUNES_EXTENSION = ".svelte.ts";

function compileRunes(filename: string) {
  return compileModule(stripTypes(readFileSync(filename, "utf8")), {
    filename,
    generate: "client"
  }).js.code;
}

if (isBun()) {
  Bun.plugin({
    name: "svelte-runes",
    setup(build) {
      build.onLoad({ filter: /\.svelte\.ts$/u }, ({ path: filename }) => ({
        contents: compileRunes(filename),
        loader: "js"
      }));
    }
  });
} else {
  process.getBuiltinModule("node:module").registerHooks({
    resolve(specifier, context, nextResolve) {
      const isSvelte = specifier === "svelte" || specifier.startsWith("svelte/") || svelteFolder.test(context.parentURL ?? "");
      if (!isSvelte) {
        return nextResolve(specifier, context);
      }

      return nextResolve(specifier, {
        ...context,
        conditions: [...context.conditions, "browser"]
      });
    },
    load(url, context, nextLoad) {
      if (!url.endsWith(RUNES_EXTENSION)) {
        return nextLoad(url, context);
      }

      return {
        format: "module",
        source: compileRunes(fileURLToPath(url)),
        shortCircuit: true
      };
    }
  });
}
