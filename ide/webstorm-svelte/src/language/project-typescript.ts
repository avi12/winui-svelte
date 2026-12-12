import { useTypeScript } from "winui-svelte-ide/editing/prop-types.ts";
import { createRequire } from "node:module";
import type TypeScript from "typescript";

/**
 * Hands the prop type checks the TypeScript the file's own project installs, so the plugin carries none; a project
 * without it keeps the one given before, and until one is given its components are untyped.
 */
export function useProjectTypeScript(file: string) {
  try {
    const typescript: typeof TypeScript = createRequire(file)("typescript");
    useTypeScript(typescript);
  } catch {
    // The project has no TypeScript of its own
  }
}
