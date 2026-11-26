import path from "node:path";
import type { BuildOptions } from "esbuild";

/**
 * How the extension host is bundled, by the release build and by `vscode-svelte dev` alike.
 */
export const hostOptions = {
  entryPoints: [path.join(import.meta.dirname, "src/extension.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["vscode"],
  minify: true
} satisfies BuildOptions;
