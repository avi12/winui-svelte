import { GENERATION_BUNDLE_FILE } from "#src/vite/entrypoints/tray-dev/protocol.js";
import { SVELTE_EXTENSION, traySourceOf } from "./tray-source.ts";
import { stripTypes } from "#src/runtime/strip-types.js";
import path from "node:path";
import type { Plugin } from "vite";
import { normalizePath } from "vite";

/** The id Rollup builds `tray.js` from: a module the build writes, not a file of the app. */
export const TRAY_VIRTUAL_ID = "virtual:winui-svelte/tray";

const RESOLVED_ID = `\0${TRAY_VIRTUAL_ID}`;

// One tray's options, as the standalone renderer takes them: a left click
// without `onclick` activates the app.
const TRAY_OPTIONS = "{ ...tray, onclick: tray.onclick ?? tray.onactivate }";
/** The id Rollup builds the dev server's `tray-generation.js` from. */
export const TRAY_GENERATION_VIRTUAL_ID = "virtual:winui-svelte/tray-generation";

const RESOLVED_GENERATION_ID = `\0${TRAY_GENERATION_VIRTUAL_ID}`;

// The dev tray's own module, which sits in tray-dev/, compiled to .js in dist.
const LIVE_HOST_FILE = path.join(import.meta.dirname, "..", "tray-dev", `host${path.extname(import.meta.filename)}`);

/** What the dev server's `tray.js` needs besides the entrypoint. */
export interface TrayDevelopmentBuild {
  /** The pipe the running tray listens on for updates. */
  readonly pipeName: string;
}

// The dev server's `tray.js`, the kernel: the pipe and the guid claim. It holds
// no entrypoint and no icon code, but loads the generation bundle beside it,
// again on each update.
function liveWrapperSource({ pipeName }: TrayDevelopmentBuild) {
  return [
    `import { claimTrayInstance } from "winui-svelte/app";`,
    `import { generationLoader, serveLiveTray } from ${JSON.stringify(normalizePath(LIVE_HOST_FILE))};`,
    ``,
    `serveLiveTray({`,
    `  pipeName: ${JSON.stringify(pipeName)},`,
    `  load: generationLoader(new URL(${JSON.stringify(GENERATION_BUNDLE_FILE)}, import.meta.url)),`,
    `  claim: claimTrayInstance,`,
    // The entrypoint may hold timers or handles of its own
    `  end: () => process.exit()`,
    `});`,
    ``
  ].join("\n");
}

// The replaceable part of the dev tray: the entrypoint and the icon code.
function generationSource(file: string) {
  return [
    `import entrypoint from ${JSON.stringify(file)};`,
    `import { createStandaloneTray } from "winui-svelte/tray/standalone";`,
    ``,
    `export const trays = [entrypoint].flat();`,
    `export function create(tray) {`,
    `  return createStandaloneTray(${TRAY_OPTIONS});`,
    `}`,
    ``
  ].join("\n");
}

/**
 * The source of `tray.js` before bundling: it imports the user's default
 * export (one tray, or an array of them) and starts each, once per process,
 * claimed by the first tray's `guid`, so `entrypoints/tray.ts` imports no
 * framework wiring.
 *
 * @param file - The absolute path of the user's `entrypoints/tray.ts`.
 * @returns The module's text.
 */
export function trayWrapperSource(file: string) {
  return [
    `import entrypoint from ${JSON.stringify(file)};`,
    `import { claimTrayInstance } from "winui-svelte/app";`,
    `import { createStandaloneTray } from "winui-svelte/tray/standalone";`,
    ``,
    `const trays = [entrypoint].flat();`,
    `if (claimTrayInstance({ guid: trays[0].guid })) {`,
    `  for (const tray of trays) {`,
    `    createStandaloneTray(${TRAY_OPTIONS});`,
    `  }`,
    `}`,
    ``
  ].join("\n");
}

/**
 * Serves the wrapper of a tray entrypoint as a virtual module, like WXT's
 * virtual background entrypoint, and the lowered code of a `tray.svelte` as the
 * text of its file.
 *
 * @param options - The absolute path of the user's `entrypoints/tray.ts`, and
 * `development` for the dev server's build.
 * @returns The Vite plugin.
 */
export function trayModule({ file, development }: {
  file: string;
  development?: TrayDevelopmentBuild | undefined;
}) {
  const isMarkup = path.extname(file) === SVELTE_EXTENSION;
  const plugin: Plugin = {
    name: "winui-svelte:tray-entrypoint",
    resolveId(id) {
      if (id === TRAY_GENERATION_VIRTUAL_ID) {
        return RESOLVED_GENERATION_ID;
      }

      return id === TRAY_VIRTUAL_ID ? RESOLVED_ID : undefined;
    },
    load(id) {
      if (id === RESOLVED_GENERATION_ID) {
        return generationSource(file);
      }

      const isWrapper = id === RESOLVED_ID;
      if (isWrapper) {
        return development === undefined ? trayWrapperSource(file) : liveWrapperSource(development);
      }

      const isLoweredFile = isMarkup && id === normalizePath(file);
      return isLoweredFile ? stripTypes(traySourceOf(file)) : undefined;
    }
  };
  return plugin;
}
