import { filenameSegments, suggestedFilename } from "./filename-rules.ts";
import { existsSync } from "node:fs";
import path from "node:path";

/**
 * Checks that `DownloadOptions.filename` stays inside the downloads folder, as
 * Chrome requires: relative, no `..`, no drive, no characters Windows forbids.
 *
 * @param filename - The name as the caller gave it.
 * @throws {Error} When it would leave the folder or is not a valid name.
 */
export function assertRelativeFilename(filename: string) {
  const isInvalid = filenameSegments(filename) === undefined;
  if (isInvalid) {
    throw new Error(`Invalid filename: ${filename}`);
  }
}

/**
 * The name a download is saved under: the caller's, else the server's
 * `Content-Disposition`, else the last part of the address.
 *
 * @param options - The caller's name, the response headers and the address.
 * @returns A file name, without folders when it is not the caller's.
 */
export function suggestedName({ filename, disposition, address }: {
  filename: string | undefined;
  disposition: string | null;
  address: string;
}) {
  return filename ?? suggestedFilename({
    url: address,
    disposition
  });
}

/**
 * A path that no file uses yet: the given one, else with " (1)", " (2)" and so
 * on before the extension, as a browser numbers a repeated download.
 *
 * @param location - The wanted path.
 * @returns A free path.
 */
export function uniquePath(location: string) {
  const { dir, name, ext } = path.parse(location);
  let candidate = location;
  for (let attempt = 1; existsSync(candidate); attempt += 1) {
    candidate = path.join(dir, `${name} (${attempt})${ext}`);
  }

  return candidate;
}
