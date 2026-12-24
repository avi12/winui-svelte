import { isAbsoluteAddress } from "#src/css/parse/background/background-image.js";
import { existsSync } from "node:fs";
import path from "node:path";

// The image files a built app needs beside its bundle: `image-files.ts` looks
// for them there by their names, as a bundle has none of its modules' folders.

const NAMED_FILE = /(?<![\w-])(?:url|image-set)\(\\"(?<url>[^"\\]+)\\"/gu;

/** The files a compiled sheet names, with the names they have beside the bundle; `root` is the folder of the app. */
export function imagesOfSheet({ code, root, exists = existsSync }: {
  code: string;
  root: string;
  exists?: (file: string) => boolean;
}) {
  const urls = new Set([...code.matchAll(NAMED_FILE)].map(match => match.groups?.["url"] ?? "").filter(url => !isAbsoluteAddress(url)));
  return [...urls].map(url => ({
    fileName: path.posix.basename(url),
    file: path.resolve(root, url)
  })).filter(({ file }) => exists(file));
}
