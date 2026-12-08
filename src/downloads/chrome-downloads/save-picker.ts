import type { TransferContext } from "#src/downloads/transfer/download-transfer.js";
import type { ProgressRegistry } from "#src/progress/operations/progress-registry.js";
import { FileSystemFileHandle } from "#src/web-apis/files/file-system.js";

export const DOWNLOADS_FOLDER = "Downloads";

const SAVE_PICKER = "showSaveFilePicker";

const ABORT_ERROR = "AbortError";

/** What the `Downloads` object takes. */
export interface DownloadsOptions {
  /** The folder a relative `filename` is inside; the user's Downloads folder by default. */
  readonly directory?: string;

  /** Stands in for the global `fetch`; the tests give one. */
  readonly fetch?: typeof fetch;

  /**
   * Where each download lists its progress operation: the app-wide registry by
   * default (so `<TaskbarProgress />` shows it), `false` for none.
   */
  readonly progress?: ProgressRegistry | false;

  /** Opens Explorer on a file or folder; `revealInExplorer` by default, the tests give a fake. */
  readonly reveal?: (location: string) => void;

  /**
   * Asks the user where to save (`saveAs`); the global `showSaveFilePicker`
   * by default, which `installFileSystem` defines.
   */
  readonly pickSaveFile?: TransferContext["pickSaveFile"];
}

function isSavePicker(value: unknown): value is (init: { suggestedName: string }) => Promise<unknown> {
  return typeof value === "function";
}

/**
 * The save picker installed on the global object, if any.
 *
 */
export async function globalSavePicker(init: { suggestedName: string }) {
  const picker: unknown = Object.getOwnPropertyDescriptor(globalThis, SAVE_PICKER)?.value;
  const isMissing = !isSavePicker(picker);
  if (isMissing) {
    throw new Error(`saveAs needs ${SAVE_PICKER}: call installFileSystem first, or pass pickSaveFile`);
  }

  const handle: unknown = await picker(init);
  const isHandle = handle instanceof FileSystemFileHandle;
  if (!isHandle) {
    throw new TypeError(`${SAVE_PICKER} did not return a file handle`);
  }

  return handle;
}

/**
 * Whether an error means the user closed the picker.
 *
 */
export function isUserCancel(error: unknown) {
  return error instanceof DOMException && error.name === ABORT_ERROR;
}
