import { mediaTypeOf } from "#src/data-transfer/package/mime.js";
import { FileKind, type NativeFile, nativeFileAt } from "#src/data-transfer/package/native-file.js";
import type { ProgressOperation, ProgressOperationOptions } from "#src/progress/operations/progress-operation.js";
import { trackOperation } from "#src/progress/operations/track-operation.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { readInChunks } from "#src/web-apis/files/file-read.js";
import {
  assertEntryName,
  attempt,
  fileSystemError,
  normalizedLocation,
  PARENT_ENTRY,
  PERMISSION_GRANTED,
  translated
} from "#src/web-apis/files/file-system/errors.js";
import {
  type FileSystemCreateWritableOptions,
  FileSystemWritableFileStream
} from "#src/web-apis/files/file-system/writable.js";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  statSync,
  unlinkSync
} from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";

/** The access a handle can have. */
export type FileSystemPermissionMode = "read" | "readwrite";

/** What `queryPermission` and `requestPermission` take. */
export interface FileSystemHandlePermissionDescriptor {
  readonly mode?: FileSystemPermissionMode;
}

/** The handle of a file or folder, shared by the file and directory kinds. */
export abstract class FileSystemHandle {
  abstract readonly kind: "file" | "directory";
  readonly name: string;

  /** The full path on disk; a WinUI extra, a browser has none. */
  readonly path: string;

  /** Made by the pickers and by `FileSystemDirectoryHandle`. */
  protected constructor(location: string) {
    this.path = location;
    this.name = path.basename(location);
  }

  /** Whether the other handle is for the same file or folder. */
  isSameEntry(other: FileSystemHandle) {
    return Promise.resolve(normalizedLocation(this.path) === normalizedLocation(other.path));
  }

  /** The access the app has; always granted, because the user picked it or the app made it. */
  queryPermission(_descriptor?: FileSystemHandlePermissionDescriptor) {
    return Promise.resolve(PERMISSION_GRANTED);
  }

  /** The same as `queryPermission`; Windows asks nothing more. */
  requestPermission(_descriptor?: FileSystemHandlePermissionDescriptor) {
    return Promise.resolve(PERMISSION_GRANTED);
  }
}

/**
 * What Windows adds to `FileSystemFileHandle`; a browser has none of it. They
 * autocomplete only where this module is imported.
 */
export interface FileSystemFileHandleExtras {
  /** The file as a `NativeFile`, with its path. */
  getNativeFile(): NativeFile;

  /**
   * Reads the file in chunks as a `ProgressOperation`: `await` it for the
   * `File` (as `getFile()` gives), bind `operation.barProps` to a
   * `ProgressBar`, `cancel()` to stop. The `onprogress`, `label` and `group`
   * options are those of `ProgressOperation`.
   */
  read(options?: ProgressOperationOptions): ProgressOperation<File>;
}

/** A file. */
export class FileSystemFileHandle extends FileSystemHandle implements FileSystemFileHandleExtras {
  readonly kind = "file";

  /** Made by the pickers and by `FileSystemDirectoryHandle.getFileHandle`. */
  constructor(location: string) {
    super(location);
  }

  /** The file's content as a `File`. */
  getFile() {
    return attempt(() => {
      const details = statSync(this.path);
      return new File([readFileSync(this.path)], this.name, {
        type: mediaTypeOf(this.name),
        lastModified: Math.round(details.mtimeMs)
      });
    });
  }

  /** Opens the file for writing; nothing changes on disk until `close`. */
  createWritable(options: FileSystemCreateWritableOptions = {}) {
    return attempt(() => new FileSystemWritableFileStream({
      target: this.path,
      shouldKeepExistingData: options.keepExistingData === true
    }));
  }

  getNativeFile() {
    return nativeFileAt(this.path);
  }

  read(options: ProgressOperationOptions = {}) {
    return trackOperation<File>({
      label: this.name,
      ...options,
      run: async operation => {
        try {
          const content = await readInChunks({
            location: this.path,
            operation
          });
          return new File([content], this.name, {
            type: mediaTypeOf(this.name),
            lastModified: Math.round((await stat(this.path)).mtimeMs)
          });
        } catch (error) {
          throw translated(error);
        }
      }
    });
  }

  get [Symbol.toStringTag]() {
    return "FileSystemFileHandle";
  }
}

/** What `getFileHandle` and `getDirectoryHandle` take. */
export interface FileSystemGetHandleOptions {
  readonly create?: boolean;
}

/** What `removeEntry` takes. */
export interface FileSystemRemoveOptions {
  readonly recursive?: boolean;
}

/** A folder. */
export class FileSystemDirectoryHandle extends FileSystemHandle {
  readonly kind = "directory";

  /** Made by the pickers and by `getDirectoryHandle`. */
  constructor(location: string) {
    super(location);
  }

  /**
   * A file in this folder.
   *
   * @throws {TypeError} For a name with a separator, `.` or `..`.
   * @throws {DOMException} `NotFoundError` without `create` when it does not exist; `TypeMismatchError` for a folder.
   */
  getFileHandle(name: string, options: FileSystemGetHandleOptions = {}) {
    return this.entryLocation({
      name,
      kind: FileKind.file,
      shouldCreate: options.create === true,
      create: location => closeSync(openSync(location, "a"))
    }).then(location => new FileSystemFileHandle(location));
  }

  /**
   * A folder in this folder.
   *
   * @throws {TypeError} For a name with a separator, `.` or `..`.
   * @throws {DOMException} `NotFoundError` without `create` when it does not exist; `TypeMismatchError` for a file.
   */
  getDirectoryHandle(name: string, options: FileSystemGetHandleOptions = {}) {
    return this.entryLocation({
      name,
      kind: FileKind.directory,
      shouldCreate: options.create === true,
      create: location => mkdirSync(location)
    }).then(location => new FileSystemDirectoryHandle(location));
  }

  /**
   * Deletes a file or folder of this folder.
   *
   * @throws {DOMException} `NotFoundError`, or `InvalidModificationError` for a folder with entries and no `recursive`.
   */
  removeEntry(name: string, options: FileSystemRemoveOptions = {}) {
    return attempt(() => {
      assertEntryName(name);
      const location = path.join(this.path, name);
      const isDirectory = statSync(location).isDirectory();
      if (!isDirectory) {
        unlinkSync(location);
        return;
      }

      const isRecursive = options.recursive === true;
      if (isRecursive) {
        rmSync(location, { recursive: true });
        return;
      }

      rmdirSync(location);
    });
  }

  /**
   * The names from this folder down to a handle.
   *
   * @returns The names, empty for this folder, or null when the handle is not inside it.
   */
  resolve(possibleDescendant: FileSystemHandle) {
    const relative = path.relative(this.path, possibleDescendant.path);
    const isOutside = relative.startsWith(PARENT_ENTRY) || path.isAbsolute(relative);
    if (isOutside) {
      return Promise.resolve(null);
    }

    return Promise.resolve(relative === "" ? [] : relative.split(path.sep));
  }

  /**
   * Each entry as `[name, handle]`.
   *
   * @yields A name and its handle.
   */
  async *entries() {
    for (const entry of readdirSync(this.path, { withFileTypes: true })) {
      const location = path.join(this.path, entry.name);
      const isFolder = entry.isDirectory();
      const handle = isFolder ? new FileSystemDirectoryHandle(location) : new FileSystemFileHandle(location);
      yield [entry.name, handle] as const;
    }
  }

  /**
   * The names of the entries.
   *
   * @yields One name.
   */
  async *keys() {
    for await (const [name] of this.entries()) {
      yield name;
    }
  }

  /**
   * The handles of the entries.
   *
   * @yields One handle.
   */
  async *values() {
    for await (const [, handle] of this.entries()) {
      yield handle;
    }
  }

  [Symbol.asyncIterator]() {
    return this.entries();
  }

  get [Symbol.toStringTag]() {
    return "FileSystemDirectoryHandle";
  }

  private entryLocation({ name, kind, shouldCreate, create }: {
    name: string;
    kind: typeof FileKind.file | typeof FileKind.directory;
    shouldCreate: boolean;
    create: (location: string) => void;
  }) {
    return attempt(() => {
      assertEntryName(name);
      const location = path.join(this.path, name);
      this.assertEntry({
        location,
        kind,
        shouldCreate,
        create: () => create(location)
      });
      return location;
    });
  }

  private assertEntry({ location, kind, shouldCreate, create }: {
    location: string;
    kind: typeof FileKind.file | typeof FileKind.directory;
    shouldCreate: boolean;
    create: () => void;
  }) {
    const isPresent = existsSync(location);
    const isForbidden = !isPresent && !shouldCreate;
    if (isForbidden) {
      throw domException({
        name: DomErrorName.NOT_FOUND,
        message: `A requested file or directory could not be found: ${path.basename(location)}`
      });
    }

    if (!isPresent) {
      create();
      return;
    }

    const isDirectory = statSync(location).isDirectory();
    const isMatch = isDirectory === (kind === FileKind.directory);
    if (!isMatch) {
      throw fileSystemError({
        name: DomErrorName.TYPE_MISMATCH,
        message: `The path supplied exists, but was not an entry of requested type: ${path.basename(location)}`
      });
    }
  }
}

/**
 * A handle for a folder on disk that is already trusted: the app's own
 * folders, such as the origin private file system.
 *
 * @param location - The folder's path.
 * @returns Its handle.
 */
export function directoryHandleAt(location: string) {
  return new FileSystemDirectoryHandle(location);
}
