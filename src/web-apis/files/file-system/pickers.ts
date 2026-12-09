import { FileKind } from "#src/data-transfer/package/native-file.js";
import { pickerExtensionsOf } from "#src/data-transfer/package/accept.js";
import { type PickerOwner, pickFiles, pickSaveFile } from "#src/data-transfer/services/pickers.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { attempt } from "#src/web-apis/files/file-system/errors.js";
import {
  FileSystemDirectoryHandle,
  FileSystemFileHandle,
  FileSystemHandle,
  type FileSystemPermissionMode
} from "#src/web-apis/files/file-system/handles.js";
import { PickerLocation, type PickerOptions } from "#src/window/pickers.js";
import { closeSync, openSync } from "node:fs";
import path from "node:path";

/** One entry of a picker's `types`. */
export interface FilePickerAcceptType {
  readonly description?: string;
  readonly accept: Readonly<Record<string, string | readonly string[]>>;
}

/** What WinUI adds to the options of the pickers; a browser ignores them. */
export interface FilePickerExtras {
  /** The dialog's title. */
  readonly title?: string;

  /** The text of the button that accepts the choice. */
  readonly commitButtonText?: string;

  /** A well-known folder to open in, such as `downloads`. */
  readonly suggestedStartLocation?: PickerLocation;

  /** A folder to open in, by path; wins over `startIn`. */
  readonly startFolder?: string;

  /** Whether the save dialog asks before replacing a file (it does by default). */
  readonly shouldPromptOverwrite?: boolean;

  /** The extension added when the user types a name without one. */
  readonly defaultFileExtension?: string;
}

/** The standard options of the three pickers, with the extras. */
export interface FilePickerInit extends FilePickerExtras {
  readonly id?: string;
  readonly startIn?: string | FileSystemHandle;
  readonly mode?: FileSystemPermissionMode;
  readonly types?: readonly FilePickerAcceptType[];
  readonly excludeAcceptAllOption?: boolean;
  readonly multiple?: boolean;
  readonly suggestedName?: string;
}

/** What a picker dialog is asked for. */
export interface OpenRequest extends PickerOptions {
  readonly extensions: readonly string[];
  readonly isMultiple: boolean;
  readonly isFolder: boolean;
}

/** What the save dialog is asked for. */
export interface SaveRequest extends PickerOptions {
  readonly extensions: readonly string[];
  readonly suggestedFileName?: string;
  readonly defaultFileExtension?: string;
  readonly shouldPromptOverwrite?: boolean;
}

/** What the picker Web APIs run on; the tests give a fake. Cancelling gives no path. */
export interface PickerBackend {
  pickOpen(request: OpenRequest): Promise<string[]>;
  pickSave(request: SaveRequest): Promise<string | null>;
}

/**
 * The Windows App SDK pickers, over `pickFiles` and `pickSaveFile` of
 * `data-transfer`. They open over a window, so the app says which.
 *
 * @param owner - Gives the window or control the dialogs open over.
 * @returns The backend the real install uses.
 */
export function windowsPickerBackend(owner: () => PickerOwner) {
  return {
    async pickOpen({ extensions, isMultiple, isFolder, ...options }) {
      const files = await pickFiles({
        ...options,
        owner: owner(),
        multiple: isMultiple,
        directory: isFolder,
        ...extensions.length > 0 && {
          accept: extensions
        }
      });
      return files.map(file => file.path);
    },
    pickSave({ extensions, ...options }) {
      return pickSaveFile({
        ...options,
        owner: owner(),
        ...extensions.length > 0 && {
          accept: extensions
        }
      });
    }
  } satisfies PickerBackend;
}

function startOf(init: FilePickerInit) {
  const { startIn } = init;
  const hasHandle = startIn instanceof FileSystemHandle;
  if (hasHandle) {
    return {
      startFolder: startIn.kind === FileKind.file ? path.dirname(startIn.path) : startIn.path
    };
  }

  const location = Object.values(PickerLocation).find(known => known === startIn);
  return location === undefined ? {} : { startIn: location };
}

function dialogOptionsOf(init: FilePickerInit) {
  return {
    ...startOf(init),
    ...init.id !== undefined && {
      settingsIdentifier: init.id
    },
    ...init.title !== undefined && {
      title: init.title
    },
    ...init.commitButtonText !== undefined && {
      commitButtonText: init.commitButtonText
    },
    ...init.suggestedStartLocation !== undefined && {
      startIn: init.suggestedStartLocation
    },
    ...init.startFolder !== undefined && {
      startFolder: init.startFolder
    }
  };
}

function extensionsOf(init: FilePickerInit) {
  const accepted = (init.types ?? []).flatMap(type => Object.entries(type.accept).flatMap(([mediaType, extensions]) => [
    mediaType,
    ...typeof extensions === "string" ? [extensions] : extensions
  ]));
  return pickerExtensionsOf(accepted);
}

function cancelled() {
  return domException({
    name: DomErrorName.ABORT,
    message: "The user aborted a request."
  });
}

/** The three `show...Picker` functions. */
export class FileSystemPickers {
  private readonly backend: PickerBackend;

  /** Made by `installFileSystem`. */
  constructor(backend: PickerBackend) {
    this.backend = backend;
  }

  /**
   * Asks the user for files.
   *
   * @throws {DOMException} `AbortError` when the user cancels.
   */
  async showOpenFilePicker(init: FilePickerInit = {}) {
    const paths = await this.backend.pickOpen({
      ...dialogOptionsOf(init),
      extensions: extensionsOf(init),
      isMultiple: init.multiple === true,
      isFolder: false
    });
    const isCancelled = paths.length === 0;
    if (isCancelled) {
      throw cancelled();
    }

    return paths.map(location => new FileSystemFileHandle(location));
  }

  /**
   * Asks the user where to save a file; the file is created empty when it is new.
   *
   * @throws {DOMException} `AbortError` when the user cancels.
   */
  async showSaveFilePicker(init: FilePickerInit = {}) {
    const location = await this.backend.pickSave({
      ...dialogOptionsOf(init),
      extensions: extensionsOf(init),
      ...init.suggestedName !== undefined && {
        suggestedFileName: init.suggestedName
      },
      ...init.defaultFileExtension !== undefined && {
        defaultFileExtension: init.defaultFileExtension
      },
      ...init.shouldPromptOverwrite !== undefined && {
        shouldPromptOverwrite: init.shouldPromptOverwrite
      }
    });
    const isCancelled = location === null;
    if (isCancelled) {
      throw cancelled();
    }

    await attempt(() => closeSync(openSync(location, "a")));
    return new FileSystemFileHandle(location);
  }

  /**
   * Asks the user for a folder.
   *
   * @throws {DOMException} `AbortError` when the user cancels.
   */
  async showDirectoryPicker(init: FilePickerInit = {}) {
    const [location] = await this.backend.pickOpen({
      ...dialogOptionsOf(init),
      extensions: [],
      isMultiple: false,
      isFolder: true
    });
    const isCancelled = location === undefined;
    if (isCancelled) {
      throw cancelled();
    }

    return new FileSystemDirectoryHandle(location);
  }
}
