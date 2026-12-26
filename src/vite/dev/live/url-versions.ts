import { hasNativeAddon } from "./dependencies/native-packages.ts";
import { isBindingClass, isPackageBinding } from "./dependencies/package-bindings.ts";
import { installedRootOf } from "./dependencies/package-identity.ts";
import { fileNow, nativeFile } from "./dependencies/served-packages.ts";
import type { externalVersions } from "./external-versions.ts";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const FILE_URL_SCHEME = "file:";

/**
 * The url to name to Node for a file it loads itself. A class of the bindings
 * and a package with a native addon are named the same way for the whole run,
 * whatever an install put there: live objects are the first copy's. Any other
 * file that changed gets a new url, which Node loads anew.
 */
export function urlVersions({ externals, isNative }: {
  readonly externals: Pick<ReturnType<typeof externalVersions>, "versioned">;
  /** Whether Node loads the file rather than Vite, by the server's own rule. */
  readonly isNative: (file: string) => boolean;
}) {
  return (url: string) => {
    const file = url.startsWith(FILE_URL_SCHEME) ? fileURLToPath(url) : undefined;
    if (file === undefined) {
      return externals.versioned(url);
    }

    if (isBindingClass(file)) {
      return existsSync(file) ? url : pathToFileURL(fileNow(file)).href;
    }

    const root = isPackageBinding(file) ? null : installedRootOf(file);
    const isHeld = root !== null && hasNativeAddon(root);
    if (isHeld) {
      return url;
    }

    const now = isNative(file) ? nativeFile(file) : file;
    return externals.versioned(now === file ? url : pathToFileURL(now).href);
  };
}
