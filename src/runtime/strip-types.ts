import { isBun } from "#src/runtime/runtime-engine.js";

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
    return transpiler.transformSync(source);
  }

  return process.getBuiltinModule("node:module").stripTypeScriptTypes(source);
}
