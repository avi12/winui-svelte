import { isAbsoluteAddress } from "#src/css/parse/background/background-image.js";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Where the image files of the stylesheets are. A rule names a file by its way
// from the root of the app; each sheet's module says where the sheet itself is,
// which gives the root. A built app is one bundle, whose modules have no
// folders of their own, so a file is also looked for by its name beside it.

const WEB_SCHEME = /^[a-z][a-z\d+.-]+:/iu;
const PATH_SEPARATOR = /[\\/]+/u;

/** Where a sheet is: the address of its module, and its way from the root of the app. */
export interface SheetPlace {
  readonly base: string;
  readonly sheet: string;
}

interface Folders {
  readonly root: string;
  readonly beside: string;
}

function warnOnStderr(text: string) {
  process.stderr.write(`${text}\n`);
}

/** The files a window's sheets name, found once each. */
export function createImageFiles({ exists = existsSync, warn = warnOnStderr }: {
  exists?: (file: string) => boolean;
  warn?: (text: string) => void;
} = {}) {
  const places = new Map<string, Folders>();
  const found = new Map<string, string>();

  function search(url: string) {
    const folders = [...places.values()];
    const candidates = [...new Set([
      ...folders.map(({ root }) => path.resolve(root, url)),
      ...folders.map(({ beside }) => path.join(beside, path.basename(url)))
    ])];
    const file = candidates.find(candidate => exists(candidate));
    const isMissing = file === undefined;
    if (isMissing) {
      warn(`the file ${url} of a stylesheet was not found at ${candidates.join(" or ")}`);
    }

    return pathToFileURL(file ?? candidates[0] ?? path.resolve(url)).href;
  }

  return {
    /** Says where a sheet is, before its rules are read. */
    add({ base, sheet }: SheetPlace) {
      const beside = path.dirname(fileURLToPath(base));
      const depth = path.posix.dirname(sheet).split(PATH_SEPARATOR).filter(part => part !== "" && part !== ".").length;
      places.set(base, {
        root: path.resolve(beside, ...Array.from({ length: depth }, () => "..")),
        beside
      });
      // A sheet that is registered again may name a file that is there by now
      found.clear();
    },
    /** The address WinUI opens for a file as a rule names it: a web address as it is, a file as a `file:` one. */
    addressOf(url: string) {
      const isWeb = WEB_SCHEME.test(url);
      if (isWeb) {
        return url;
      }

      if (isAbsoluteAddress(url)) {
        return pathToFileURL(url).href;
      }

      const known = found.get(url);
      const isKnown = known !== undefined;
      if (isKnown) {
        return known;
      }

      const address = search(url);
      found.set(url, address);
      return address;
    }
  };
}
