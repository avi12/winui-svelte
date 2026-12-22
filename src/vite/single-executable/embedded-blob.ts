// What Node 24 reads at start to find the script embedded in its own file: a
// resource, and a flag in its data that says the resource is there. Node 25.5
// and later write both themselves (`--build-sea`).

const FUSE = "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:";
const FUSE_UNSET = "0";
const FUSE_SET = "1";

/** The name of the resource that holds the blob `--experimental-sea-config` makes. */
export const BLOB_RESOURCE = "NODE_SEA_BLOB";

/**
 * Tells a copy of `node.exe` that it holds an embedded script.
 *
 * @param image - The executable's bytes, changed in place.
 * @throws {Error} When the flag is not there exactly once, unset: not a Node
 *   that can hold a script, or one that already does.
 */
export function setBlobFuse(image: Buffer) {
  const unset = `${FUSE}${FUSE_UNSET}`;
  const position = image.indexOf(unset);
  const isUsable = position !== -1 && image.indexOf(FUSE, position + 1) === -1;
  if (!isUsable) {
    throw new Error("this node.exe cannot hold an embedded script, or already holds one");
  }

  image.write(FUSE_SET, position + FUSE.length, "latin1");
}
