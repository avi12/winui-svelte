import type { Plugin } from "vite";

const GONE_FILE_CODE = "ENOENT";

function isGone(error: unknown) {
  return error instanceof Error && "code" in error && error.code === GONE_FILE_CODE;
}

/** Waits for a changed file to be written out; gives no modules to update when it is gone by then. */
export async function readSettled(read: () => unknown) {
  try {
    await read();
    return undefined;
  } catch (error) {
    if (isGone(error)) {
      return [];
    }

    throw error;
  }
}

/**
 * A save that empties the file before it writes it (an editor, an agent's
 * write) is seen first as an empty file: Vite's read of a changed file waits
 * for it to be written out, so the update goes on once it has been. A file
 * that is gone by then (a temporary one) updates nothing: its removal is an
 * event of its own.
 */
export function settledReadPlugin() {
  const plugin: Plugin = {
    name: "winui:settled-read",
    hotUpdate: {
      order: "pre",
      handler: ({ type, read }) => type === "delete" ? undefined : readSettled(read)
    }
  };
  return plugin;
}
