import { DOTNET_REBUILT_HOOK, EXTERNAL_VERSION_QUERY, IMAGE_MADE_HOOK } from "./events.ts";
import type { MadeImage } from "./events.ts";
import { hasNativeAddon } from "./dependencies/native-packages.ts";
import { isBindingClass, isPackageBinding } from "./dependencies/package-bindings.ts";
import { installedRootOf, manifestAt } from "./dependencies/package-identity.ts";
import { stampOfVersion, versionQuery } from "./external-query.ts";
import { renewedSource } from "./renewed-common-js.ts";
import { createModulePlaces } from "./module-places.ts";
import { loadNativeCopies } from "./native-copies.ts";
import { createBindingFollower } from "./bindings/follow-bindings.ts";
import { realmSlot } from "#src/runtime/realm-slot.js";
import * as nodeModule from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** A dev thread's half: what lets Node load a changed file a second time. */
const FILE_URL_SCHEME = "file:";
const RELATIVE = ".";
const COMMON_JS = "commonjs";
const REQUIRE_CONDITION = "require";
const forgotten = new Set<string>();
// The query each installed package was last loaded anew with, by its folder
const renewed = new Map<string, string>();

function renewedBy(parent: string) {
  const root = parent.startsWith(FILE_URL_SCHEME) ? installedRootOf(fileURLToPath(parent)) : null;
  return root === null ? undefined : renewed.get(root);
}

function commonJsCache() {
  return nodeModule.createRequire(import.meta.url).cache;
}

// The version each installed package had when the thread first loaded from it: one another package brings in
// (`foo` imports `bar`) is known to have been replaced by this only
const firstVersions = new Map<string, string | undefined>();

function noteVersion(root: string) {
  if (!firstVersions.has(root)) {
    firstVersions.set(root, manifestAt(root)?.version);
  }
}

// The stamp of an import made by a versioned module: a file of its own package takes its version, and one of another
// package the version that package was replaced by since
function stampFor({ specifier, file, parent, query }: {
  specifier: string;
  file: string;
  parent: string;
  query: string;
}) {
  if (isBindingClass(file)) {
    return undefined;
  }

  const root = installedRootOf(file);
  const isOwnFile = specifier.startsWith(RELATIVE) || (root !== null && root === installedRootOf(parent));
  if (isOwnFile) {
    return query;
  }

  if (root === null || hasNativeAddon(root)) {
    return undefined;
  }

  const version = manifestAt(root)?.version;
  const isReplaced = version !== undefined && version !== firstVersions.get(root);
  return isReplaced ? `?${EXTERNAL_VERSION_QUERY}=${stampOfVersion(version)}` : undefined;
}

// An ES module's own imports are cached by URL too: they take their importer's version.
function placeModules({ places, bindings }: {
  places: ReturnType<typeof createModulePlaces>;
  bindings: ReturnType<typeof createBindingFollower>;
}) {
  nodeModule.registerHooks?.({
    resolve(specifier, context, nextResolve) {
      function resolveNow() {
        try {
          return nextResolve(specifier, context);
        } catch (error) {
          const isFile = context.parentURL !== undefined && (specifier.startsWith(RELATIVE) || specifier.startsWith(FILE_URL_SCHEME));
          const asked = isFile ? new URL(specifier, context.parentURL) : undefined;
          const now = asked?.protocol === FILE_URL_SCHEME ? places.placeNow(fileURLToPath(asked)) : undefined;
          if (now === undefined) {
            throw error;
          }

          return {
            url: pathToFileURL(now).href,
            shortCircuit: true
          };
        }
      }

      const found = resolveNow();
      if (!found.url.startsWith(FILE_URL_SCHEME)) {
        return found;
      }

      const file = fileURLToPath(found.url);
      const copy = places.copyOf(file);
      const resolved = copy === file ? found : {
        ...found,
        url: pathToFileURL(copy).href
      };
      bindings.watch(copy);
      const root = installedRootOf(copy);
      if (root !== null) {
        noteVersion(root);
      }

      const parent = context.parentURL ?? "";
      const query = versionQuery.exec(parent)?.[0] ?? renewedBy(parent);
      const isPlain = query === undefined || versionQuery.test(resolved.url);
      const stamp = isPlain ? undefined : stampFor({
        specifier,
        file: copy,
        parent: fileURLToPath(parent),
        query: `?${query.slice(1)}`
      });
      if (stamp === undefined) {
        return resolved;
      }

      const url = `${resolved.url}${stamp}`;
      forgetCommonJs(url);
      // A CommonJS module is known by its file, and is loaded anew since the cache forgot it
      const isRequired = context.conditions.includes(REQUIRE_CONDITION);
      return isRequired ? resolved : {
        ...resolved,
        url
      };
    },
    load(url, context, nextLoad) {
      const loaded = nextLoad(url, context);
      const isRenewed = loaded.format === COMMON_JS && versionQuery.test(url);
      return isRenewed ? {
        format: "module",
        source: renewedSource(url),
        shortCircuit: true
      } : loaded;
    }
  });
}


/**
 * Drops the CommonJS modules cached from the package of a versioned URL, or
 * from its folder when it is no installed one: once per version, since what
 * loaded in that version is one copy for all its importers.
 */
export function forgetCommonJs(url: string) {
  const query = versionQuery.exec(url)?.[0];
  if (query === undefined) {
    return;
  }

  const file = fileURLToPath(url);
  const root = installedRootOf(file);
  const isWhole = root !== null && !isPackageBinding(file);
  const folder = isWhole ? root : path.dirname(file);
  const key = `${folder}${query}`;
  if (forgotten.has(key)) {
    return;
  }

  forgotten.add(key);

  if (isWhole) {
    renewed.set(root, query);
  }

  const cache = commonJsCache();
  for (const loaded of Object.keys(cache)) {
    const isInFolder = isWhole ? installedRootOf(loaded) === root : path.dirname(loaded) === folder;
    if (isInFolder) {
      delete cache[loaded];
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
  const places = createModulePlaces(() => Object.keys(commonJsCache()));
  const bindings = createBindingFollower();
  placeModules({
    places,
    bindings
  });
  loadNativeCopies();
  return {
    bindings,
    followMoves: places.follow,
    reloadAsset: followImages(),
    replaceLibrary
  };
}

type LiveNode = ReturnType<typeof install>;

function isLiveNode(value: unknown): value is LiveNode {
  return typeof value === "object" && value !== null && "reloadAsset" in value && "followMoves" in value && "bindings" in value && "replaceLibrary" in value;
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
