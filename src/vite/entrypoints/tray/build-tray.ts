import { isInsideFolder } from "#src/vite/entrypoints/discover.js";
import { extractTrayManifests } from "./extract-tray.ts";
import { ENTRY_BUNDLE_FILE } from "#src/vite/entrypoints/tray-dev/protocol.js";
import { TRAY_VIRTUAL_ID, trayModule } from "./tray-module.ts";
import type { TrayDevelopmentBuild } from "./tray-module.ts";
import { traySourceOf } from "./tray-source.ts";
import { ecmascriptSyntax } from "#src/vite/ecmascript/plugins.js";
import { TRAY_BUNDLE_FILE, TRAY_MANIFEST_FILE, trayManifestFileOf } from "#src/tray/icon/tray-manifest.js";
import { ADDON_MODULE, hasSideEffects, NATIVE_MODULE } from "#src/vite/plugins/externals.js";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { InlineConfig } from "vite";
import { build, mergeConfig } from "vite";

/** What `buildTray` needs. */
export interface BuildTrayOptions {
  /** The app's folder. */
  root: string;
  /** The absolute path of `entrypoints/tray.ts`. */
  file: string;
  /** Where `tray.js`, `tray.json` and the icon are written. */
  outDirectory: string;
  /** Whether to empty `outDirectory` first. */
  isFirst: boolean;
  isMinified: boolean;
  /** Vite settings merged over these. */
  config?: InlineConfig | undefined;
  /**
   * The dev server's build: the entrypoint is a bundle of its own
   * (`tray-entry.js`), which the running `tray.js` loads again on each update.
   */
  development?: TrayDevelopmentBuild | undefined;
}

/**
 * Builds the tray of an app into its own small bundle: `tray.js`, which
 * starts the tray in a process of its own, `tray.json` (what the build read
 * from the file's literals) and the icon, copied at the path the file wrote it,
 * relative to the file. Svelte and the window runtime are not in it.
 * An entrypoint that defines several trays is still one `tray.js` and one
 * process, with each tray's icon copied.
 *
 * @param options - The tray file and where to write.
 * @returns The names of the files written, relative to `outDirectory`.
 * @throws {Error} When the file is not a readable `defineTray`, or an icon leaves its folder.
 */
export async function buildTray({ root, file, outDirectory, isFirst, isMinified, config = {}, development }: BuildTrayOptions) {
  const manifests = extractTrayManifests(traySourceOf(file));
  const icons = [...new Set(manifests.map(manifest => manifest.icon))];
  for (const icon of icons) {
    const isIconInside = isInsideFolder({
      folder: path.dirname(file),
      file: path.resolve(path.dirname(file), icon)
    });
    if (!isIconInside) {
      throw new Error(`the tray icon "${icon}" must be a file inside the folder of the tray entrypoint`);
    }
  }

  function bundle({ name, input, isEmptied }: {
    name: string;
    input: string;
    isEmptied: boolean;
  }) {
    const isEntry = input === file;
    return build(
      mergeConfig({
        configFile: false,
        root,
        logLevel: "warn",
        plugins: [trayModule({
          file,
          development
        }), ...ecmascriptSyntax()],
        ssr: {
          noExternal: true
        },
        build: {
          ssr: true,
          outDir: outDirectory,
          emptyOutDir: isEmptied,
          minify: isMinified,
          target: "node24",
          rollupOptions: {
            external: [NATIVE_MODULE, ADDON_MODULE],
            treeshake: {
              moduleSideEffects: hasSideEffects
            },
            ...isEntry ? { preserveEntrySignatures: "strict" } : {},
            input: {
              [name]: input
            },
            output: {
              format: "es",
              entryFileNames: "[name].js",
              codeSplitting: false
            }
          }
        }
      } satisfies InlineConfig, config)
    );
  }

  const isLive = development !== undefined;
  if (isLive) {
    await bundle({
      name: path.parse(ENTRY_BUNDLE_FILE).name,
      input: file,
      isEmptied: isFirst
    });
  }

  await bundle({
    name: "tray",
    input: TRAY_VIRTUAL_ID,
    isEmptied: isFirst && !isLive
  });
  for (const icon of icons) {
    const target = path.join(outDirectory, icon);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(path.resolve(path.dirname(file), icon), target);
  }

  writeFileSync(path.join(outDirectory, TRAY_MANIFEST_FILE), `${JSON.stringify(trayManifestFileOf(manifests), undefined, 2)}\n`);
  return [TRAY_BUNDLE_FILE, TRAY_MANIFEST_FILE, ...icons.map(icon => path.normalize(icon))];
}
