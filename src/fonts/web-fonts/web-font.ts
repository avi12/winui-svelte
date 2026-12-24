import { FontContainer, unpackFont } from "./native.ts";
import { findFontFile } from "#src/fonts/font-files.js";
import { rememberFont } from "#src/fonts/font-registry.js";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A web font of an app: WinUI loads no WOFF or WOFF2 file, so the font inside
// one is unpacked beside the other temporary files, once for each content.

const SIGNATURE_LENGTH = 4;
const CONTAINERS: ReadonlyMap<string, FontContainer> = new Map([
  ["wOFF", FontContainer.WOFF],
  ["wOF2", FontContainer.WOFF2]
]);
const FOLDER = "winui-svelte-fonts";

function unpackedFile({ file, folder }: {
  file: string;
  folder: string;
}) {
  const data = readFileSync(file);
  const container = CONTAINERS.get(data.toString("latin1", 0, SIGNATURE_LENGTH));
  // A file that is a plain font under another name is used as it is
  const isPacked = container !== undefined;
  if (!isPacked) {
    return file;
  }

  const unpacked = path.join(folder, `${createHash("sha256").update(data).digest("hex")}.ttf`);
  if (!existsSync(unpacked)) {
    mkdirSync(folder, { recursive: true });
    // Another window may be reading it: the name appears with the whole font in it
    const partial = `${unpacked}.${process.pid}`;
    writeFileSync(
      partial, unpackFont({
      data,
      container
    })
    );
    renameSync(partial, unpacked);
  }

  return unpacked;
}

/**
 * Registers a WOFF or WOFF2 file under a family name, as `registerFont` does a
 * TrueType one: the font in it is unpacked by DirectWrite into the user's
 * temporary folder, and WinUI is given that file. The name must be the family
 * name written inside the font.
 *
 * @param options - The family, the file (an absolute path, a `file:` URL, or a path relative to `base`), and
 *   the folder to unpack into (one in the temporary folder by default).
 * @returns The absolute path of the font WinUI is given.
 * @throws {Error} When there is no such file, or it cannot be unpacked.
 */
export function registerWebFont({ family, source, base, folder = path.join(tmpdir(), FOLDER) }: {
  family: string;
  source: string;
  base?: string;
  folder?: string;
}) {
  const file = unpackedFile({
    folder,
    file: findFontFile({
      family,
      source,
      ...base !== undefined && {
        base
      }
    })
  });
  rememberFont({
    family,
    file
  });
  return file;
}
