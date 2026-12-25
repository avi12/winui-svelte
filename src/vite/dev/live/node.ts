import { DOTNET_REBUILT_HOOK, EXTERNAL_VERSION_QUERY, IMAGE_MADE_HOOK } from "./events.ts";
import type { MadeImage } from "./events.ts";
import { loadNativeCopies } from "./native-copies.ts";
import { realmSlot } from "#src/runtime/realm-slot.js";
import * as nodeModule from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** A dev thread's half: what lets Node load a changed file a second time. */
const versionQuery = new RegExp(`[?&]${EXTERNAL_VERSION_QUERY}=\\d+`, "u");

// An ES module's own imports are cached by URL too: they take their importer's version.
function propagateVersions() {
  nodeModule.registerHooks?.({
    resolve(specifier, context, nextResolve) {
      const resolved = nextResolve(specifier, context);
      const version = versionQuery.exec(context.parentURL ?? "")?.[0];
      const isRelative = specifier.startsWith(".");
      const isVersioned = version === undefined || !isRelative || versionQuery.test(resolved.url);
      return isVersioned ? resolved : {
        ...resolved,
        url: `${resolved.url}?${version.slice(1)}`
      };
    }
  });
}

/** Drops the CommonJS modules cached from the folder of a versioned URL. */
export function forgetCommonJs(url: string) {
  if (!versionQuery.test(url)) {
    return;
  }

  const folder = path.dirname(fileURLToPath(url));
  const { cache } = nodeModule.createRequire(import.meta.url);
  for (const file of Object.keys(cache)) {
    if (path.dirname(file) === folder) {
      delete cache[file];
    }
  }
}

// Every image made from a file, so a saved one is read again where it is shown.
function followImages() {
  const images = new Map<string, MadeImage[]>();
  Object.assign(globalThis, {
    [IMAGE_MADE_HOOK](image: MadeImage) {
      if (!image.uri.startsWith("file:")) {
        return;
      }

      const file = fileURLToPath(image.uri).toLowerCase();
      images.set(file, [...images.get(file) ?? [], image]);
    }
  });
  return (file: string) => {
    for (const image of images.get(file.toLowerCase()) ?? []) {
      image.reload();
    }

    return images.get(file.toLowerCase())?.length ?? 0;
  };
}

// Absent until the app's `loadDotnet`.
function replaceLibrary(builtPath: string) {
  const hooks: typeof globalThis & { [DOTNET_REBUILT_HOOK]?: (rebuilt: string) => boolean } = globalThis;
  return hooks[DOTNET_REBUILT_HOOK]?.(builtPath) === true;
}

function install() {
  propagateVersions();
  loadNativeCopies();
  return {
    reloadAsset: followImages(),
    replaceLibrary
  };
}

type LiveNode = ReturnType<typeof install>;

function isLiveNode(value: unknown): value is LiveNode {
  return typeof value === "object" && value !== null && "reloadAsset" in value && "replaceLibrary" in value;
}

/**
 * Sets a dev thread up for live reloading, a window's or a worker's, once per
 * thread; returns what re-reads an asset.
 */
export function installLiveNode() {
  return realmSlot({
    key: Symbol.for("winui-svelte.dev.live-node"),
    isValue: isLiveNode,
    create: install
  });
}
