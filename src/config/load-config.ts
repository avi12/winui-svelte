import { defineConfig, isWinuiConfig } from "./define-config.ts";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfigFromFile } from "vite";
import { z } from "zod";

/** The file name the CLI looks for in an app's folder. */
export const CONFIG_FILE = "winui.config.ts";

const packageSchema = z.object({
  name: z.string().optional(),
  version: z.string().optional(),
  description: z.string().optional()
});

/**
 * The config of the app in `root`, with `manifest` filled from its `package.json`.
 *
 * @param root - The app's folder.
 * @returns The settings, or only the `package.json` defaults when the folder has no config file.
 */
export async function loadConfig(root: string) {
  const file = path.join(root, CONFIG_FILE);
  const hasFile = existsSync(file);
  // Vite's loader bundles the file, so a package import or a path alias resolves as in vite.config.ts
  const result = hasFile ? await loadConfigFromFile({
     command: "build",
     mode: "production" 
  }, file, root) : undefined;
  const exported = result?.config ?? {};
  if (!isWinuiConfig(exported)) {
    throw new Error(`${CONFIG_FILE} must export defineConfig({ manifest, window, build, package, submit, vite, hooks })`);
  }

  const loaded = exported;
  const packageFile = path.join(root, "package.json");
  const fields = existsSync(packageFile)
    ? packageSchema.parse(
        (await import(pathToFileURL(packageFile).href, {
       with: {
       type: "json" 
    } 
    })).default
      )
    : {};
  return defineConfig({
    ...loaded,
    manifest: {
      id: fields.name,
      name: fields.name,
      version: fields.version,
      description: fields.description,
      ...loaded.manifest
    }
  });
}
