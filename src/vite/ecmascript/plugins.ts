import { hashbangs } from "./hashbangs.ts";
import { loopUsing } from "./loop-using.ts";
import { moduleUsing } from "./module-using.ts";
import { textImports } from "./text-imports.ts";

/**
 * The Vite plugins that carry finished ECMAScript syntax through the paths
 * Vite does not: every config of this package that serves or bundles an
 * app's modules has them.
 */
export function ecmascriptSyntax() {
  return [hashbangs(), textImports(), loopUsing(), moduleUsing()];
}
