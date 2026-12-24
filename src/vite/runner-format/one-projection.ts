import { existsSync } from "node:fs";
import * as nodeModule from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * One copy of the WinRT projection in a thread of an installed app. A dev run
 * serves files the build did not ship (the bindings of a newer version of this
 * package lie in another folder), and Node would give those the projection of
 * the checkout, while the rest of the thread has the one beside the bundle: an
 * object made by one is no `DynWinRtValue` to the other.
 */
const PROJECTION = path.join("node_modules", "@microsoft", "dynwinrt");
const FILE_SCHEME = "file:";

function shippedUrlOf({ folder, url }: {
  readonly folder: string;
  readonly url: string;
}) {
  const file = url.startsWith(FILE_SCHEME) ? fileURLToPath(url) : "";
  const start = file.lastIndexOf(`${path.sep}${PROJECTION}${path.sep}`);
  if (start === -1) {
    return undefined;
  }

  const shipped = path.join(folder, file.slice(start));
  return existsSync(shipped) ? pathToFileURL(shipped).href : undefined;
}

/**
 * Makes every later import and `require` of the projection in this thread load
 * the copy the build wrote beside its bundle, whichever file asks. Bun has no
 * such hook, so there a file the build did not ship still loads its own copy.
 *
 * @param folder - The folder of the bundle.
 */
export function keepShippedProjection(folder: string) {
  nodeModule.registerHooks?.({
    resolve(specifier, context, nextResolve) {
      const resolved = nextResolve(specifier, context);
      const url = shippedUrlOf({
        folder,
        url: resolved.url
      });
      return url === undefined ? resolved : {
        ...resolved,
        url
      };
    }
  });
}
