// A GUID's first three fields are little-endian in memory, the rest are bytes.
const LITTLE_ENDIAN_FIELDS = [[0, 4], [4, 6], [6, 8]] as const;

/** The size of a GUID, in bytes. */
export const GUID_BYTES = 16;

/**
 * A GUID as the 16 bytes Windows keeps.
 *
 * @param guid - Its text, with hyphens and no braces.
 * @returns The bytes.
 */
export function guidBytes(guid: string) {
  const bytes = Buffer.from(guid.replaceAll("-", ""), "hex");
  for (const [start, end] of LITTLE_ENDIAN_FIELDS) {
    bytes.subarray(start, end).reverse();
  }

  return bytes;
}
