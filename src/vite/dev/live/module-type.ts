import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * The format Node loads a script file in: what the dev server tells the
 * module runner of a file it leaves to Node, and what a runner-format build
 * bundles each such file as (`runner-format/externals.ts`).
 */
export const ModuleType = {
  MODULE: "module",
  COMMON_JS: "commonjs"
} as const;

// One of `ModuleType`
type ModuleType = typeof ModuleType[keyof typeof ModuleType];

/**
 * The name Node's namespace of a CommonJS module gives its exports object
 * (beside `default`): the module runner takes it as the mark of a CommonJS
 * module and reads its names from it.
 */
export const COMMON_JS_EXPORTS = "module.exports";

const EXTENSION_TYPES = new Map<string, ModuleType>([
  [".mjs", ModuleType.MODULE],
  [".mts", ModuleType.MODULE],
  [".cjs", ModuleType.COMMON_JS],
  [".cts", ModuleType.COMMON_JS]
]);

const MANIFEST = "package.json";

const manifestSchema = z.looseObject({
  type: z.enum([ModuleType.MODULE, ModuleType.COMMON_JS]).optional()
});

/**
 * The format Node gives a file, as Node decides it: by its extension, else by
 * the `type` of the nearest `package.json` (CommonJS when it names none).
 *
 * @param file - An absolute path.
 * @returns Its `ModuleType`.
 */
export function moduleTypeOf(file: string) {
  const byExtension = EXTENSION_TYPES.get(path.extname(file));
  if (byExtension !== undefined) {
    return byExtension;
  }

  let folder = path.dirname(file);
  for (;;) {
    const manifest = path.join(folder, MANIFEST);
    if (existsSync(manifest)) {
      return manifestSchema.safeParse(JSON.parse(readFileSync(manifest, "utf8"))).data?.type ?? ModuleType.COMMON_JS;
    }

    const parent = path.dirname(folder);
    if (parent === folder) {
      return ModuleType.COMMON_JS;
    }

    folder = parent;
  }
}
