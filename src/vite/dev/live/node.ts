import { DOTNET_REBUILT_HOOK, EXTERNAL_VERSION_QUERY, IMAGE_MADE_HOOK } from "./events.ts";
import type { MadeImage } from "./events.ts";
import { copyFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The window thread's half: what lets Node load a changed file a second time. */
const versionQuery = new RegExp(`[?&]${EXTERNAL_VERSION_QUERY}=\\d+`, "u");
const INSTALLED = "node_modules";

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

const COPIES_PREFIX = "winui-svelte-native-";

// An earlier run's copies stayed locked until it ended; a running one's still are.
function removeOldCopies() {
  for (const name of readdirSync(tmpdir()).filter(item => item.startsWith(COPIES_PREFIX))) {
    try {
      rmSync(path.join(tmpdir(), name), {
        recursive: true,
        force: true
      });
    } catch {
      continue;
    }
  }
}

// A loaded .node file is locked and loaded once per path: the app's own are
// loaded from a copy, so a build can write the original and the next load is new.
function loadNativeCopies() {
  const folder = path.join(tmpdir(), `${COPIES_PREFIX}${process.pid}`);
  removeOldCopies();
  const load = process.dlopen;
  let count = 0;
  process.dlopen = (module, filename, flags) => {
    const isInstalled = filename.split(path.sep).includes(INSTALLED);
    if (isInstalled) {
      load.call(process, module, filename, flags);
      return;
    }

    mkdirSync(folder, { recursive: true });
    count++;
    const copy = path.join(folder, `${count}-${path.basename(filename)}`);
    copyFileSync(filename, copy);
    load.call(process, module, copy, flags);
  };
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

/** Sets the window thread up for live reloading; returns what re-reads an asset. */
export function installLiveNode() {
  propagateVersions();
  loadNativeCopies();
  return {
    reloadAsset: followImages(),
    replaceLibrary
  };
}
