import { useTypeScript } from "winui-svelte-ide/editing/prop-types.ts";
import { env } from "vscode";
import { createRequire } from "node:module";
import path from "node:path";
import type TypeScript from "typescript";

const BUILT_IN_TYPESCRIPT = ["extensions", "node_modules", "typescript", "lib", "typescript.js"];

/**
 * Hands the prop type checks the TypeScript VS Code ships for its own TypeScript support, so the extension carries
 * none; a VS Code without it leaves the components of the project untyped. Loads once per run, so each entrypoint that
 * needs it may call it.
 */
let isLoaded = false;

export function useEditorTypeScript() {
  if (isLoaded) {
    return;
  }

  isLoaded = true;
  try {
    const load = createRequire(path.join(env.appRoot, "package.json"));
    const typescript: typeof TypeScript = load(path.join(env.appRoot, ...BUILT_IN_TYPESCRIPT));
    useTypeScript(typescript);
  } catch (error) {
    console.error("VS Code's own TypeScript could not be loaded", error);
  }
}
