import { EXTERNAL_VERSION_QUERY } from "./events.ts";
import { createHash } from "node:crypto";

const DIGEST_BYTES = 6;

/** Matches the query that a changed external's url carries. */
export const versionQuery = new RegExp(`[?&]${EXTERNAL_VERSION_QUERY}=\\d+`, "u");

/** `url` with the query of another load, which Node takes for another module. */
export function withQuery({ url, stamp }: {
  url: string;
  stamp: number;
}) {
  return `${url}?${EXTERNAL_VERSION_QUERY}=${stamp}`;
}

/** The number that stands for a version of a package, the same one in the server and in every thread. */
export function stampOfVersion(version: string) {
  return createHash("sha256").update(version).digest().readUIntBE(0, DIGEST_BYTES);
}
