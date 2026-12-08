import type { PickerOwner } from "#src/data-transfer/services/pickers.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import {
  FileSystemDirectoryHandle,
  FileSystemFileHandle,
  type FileSystemFileHandleExtras,
  FileSystemHandle
} from "#src/web-apis/files/file-system/handles.js";
import {
  type FilePickerInit,
  FileSystemPickers,
  type PickerBackend,
  windowsPickerBackend
} from "#src/web-apis/files/file-system/pickers.js";
import { FileSystemWritableFileStream } from "#src/web-apis/files/file-system/writable.js";
import { defineProperty } from "#src/web-apis/install.js";

export type {
  FileSystemFileHandleExtras,
  FileSystemGetHandleOptions,
  FileSystemHandlePermissionDescriptor,
  FileSystemPermissionMode,
  FileSystemRemoveOptions,
} from "#src/web-apis/files/file-system/handles.js";
export {
  directoryHandleAt,
  FileSystemDirectoryHandle,
  FileSystemFileHandle,
  FileSystemHandle,
} from "#src/web-apis/files/file-system/handles.js";
export type {
  FileSystemCreateWritableOptions,
  FileSystemWriteChunk,
  WriteParams,
} from "#src/web-apis/files/file-system/writable.js";
export { FileSystemWritableFileStream } from "#src/web-apis/files/file-system/writable.js";
export type {
  FilePickerAcceptType,
  FilePickerExtras,
  FilePickerInit,
  OpenRequest,
  PickerBackend,
  SaveRequest,
} from "#src/web-apis/files/file-system/pickers.js";
export { FileSystemPickers, windowsPickerBackend } from "#src/web-apis/files/file-system/pickers.js";

declare global {
  // The extras join the standard handles wherever this module is imported.
  interface FileSystemFileHandle extends FileSystemFileHandleExtras {}
  interface FileSystemHandle {
    /** The full path on disk; a WinUI extra. */
    readonly path: string;
  }
}

/** What `installFileSystem` takes. */
export interface FileSystemInstallOptions {
  /** Gives the window or control the dialogs open over; needed unless a `backend` is given. */
  readonly owner?: () => PickerOwner;

  /** Stands in for the Windows App SDK pickers; the tests give one. */
  readonly backend?: PickerBackend;
}

function noWindow() {
  return domException({
    name: DomErrorName.INVALID_STATE,
    message: "installFileSystem was given no owner: pass the window the dialogs open over"
  });
}

/**
 * Defines the File System Access API: `showOpenFilePicker`,
 * `showSaveFilePicker`, `showDirectoryPicker` and the handle classes. The
 * handles read and write the real files, so they work for files the user
 * picked and for the app's own folders. Call it on the window thread.
 *
 * @param options - The window the dialogs open over, or a backend for tests.
 * @returns The function that takes them away again.
 */
export function installFileSystem(options: FileSystemInstallOptions = {}) {
  const { owner } = options;
  const backend = options.backend ?? windowsPickerBackend(() => {
    const hasOwner = owner !== undefined;
    if (!hasOwner) {
      throw noWindow();
    }

    return owner();
  });
  const pickers = new FileSystemPickers(backend);
  const uninstalls = [
    defineProperty({
      name: "showOpenFilePicker",
      value: (init?: FilePickerInit) => pickers.showOpenFilePicker(init)
    }),
    defineProperty({
      name: "showSaveFilePicker",
      value: (init?: FilePickerInit) => pickers.showSaveFilePicker(init)
    }),
    defineProperty({
      name: "showDirectoryPicker",
      value: (init?: FilePickerInit) => pickers.showDirectoryPicker(init)
    }),
    ...[
      FileSystemHandle,
      FileSystemFileHandle,
      FileSystemDirectoryHandle,
      FileSystemWritableFileStream
    ].map(value => defineProperty({
      name: value.name,
      value
    }))
  ];
  return () => {
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }
  };
}
