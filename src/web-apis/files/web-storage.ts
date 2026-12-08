import type { AppDataEnvironment, AppDataLocation } from "./app-data-folder.ts";
import { appDataFile, type StorageFile } from "./atomic-file.ts";
import {
  QUOTA_CHARACTERS,
  Storage,
  STORAGE_EVENT,
  StorageEvent,
  storedItems
} from "#src/web-apis/files/web-storage/storage.js";
import { defineProperty } from "#src/web-apis/install.js";
import { startTimer } from "#src/window/timers/timers.js";

export { Storage, StorageEvent } from "#src/web-apis/files/web-storage/storage.js";

const FILE_NAME = "local-storage.json";

const DEBOUNCE_MILLISECONDS = 200;

const MAXIMUM_WAIT_MILLISECONDS = 2000;

/** Runs a callback after a delay, and gives back the way to cancel it. */
export type Schedule = (options: {
  milliseconds: number;
  onTick: () => void;
}) => () => void;

/**
 * Runs on the window thread's dispatcher, where Node's own timers never
 * fire, and on Node's timers elsewhere.
 *
 * @param options - The delay and the callback.
 * @returns What cancels it.
 */
export function defaultSchedule({ milliseconds, onTick }: {
  milliseconds: number;
  onTick: () => void;
}) {
  try {
    const stop = startTimer({
      milliseconds,
      isRepeating: false,
      onTick() {
        stop();
        onTick();
      }
    });
    return stop;
  } catch {
    const timer = setTimeout(onTick, milliseconds);
    timer.unref();
    return () => clearTimeout(timer);
  }
}

/** What `installWebStorage` takes. */
export interface WebStorageInstallOptions {
  /** The folder name under the app data folder; the running program's name by default. */
  readonly appName?: string;

  /** `local` (default) or `roaming`, which follows the user to other PCs. */
  readonly location?: AppDataLocation;

  /** Where the data folders are; the tests give their own. */
  readonly environment?: AppDataEnvironment;

  /** Where `localStorage` is kept; a file in the app data folder by default. */
  readonly file?: StorageFile;

  /** Runs the delayed writes; the tests give a manual one. */
  readonly schedule?: Schedule;

  /** How long after the last change the file is written. Default 200. */
  readonly debounceMilliseconds?: number;

  /** The longest a change waits before it is written, however many follow. Default 2000. */
  readonly maximumWaitMilliseconds?: number;

  /** The most characters (keys and values) a storage holds. Default 5 MiB. */
  readonly quotaCharacters?: number;

  /**
   * Also fire `storage` on `eventTarget` for changes made here. A browser
   * fires it only in the other windows, so the default is false; it helps
   * an app with several windows that share this one script context.
   */
  readonly shouldNotifySelf?: boolean;

  /** Where `storage` events go when `shouldNotifySelf` is on; the global scope by default. */
  readonly eventTarget?: EventTarget;
}

function loadedItems(file: StorageFile) {
  const text = file.read();
  const isMissing = text === undefined;
  if (isMissing) {
    return new Map<string, string>();
  }

  try {
    return new Map(Object.entries(storedItems.parse(JSON.parse(text))));
  } catch {
    return new Map<string, string>();
  }
}

/** Writes after the changes stop for a while, but never later than a maximum wait. */
class DebouncedWriter {
  private readonly options: {
    write: () => void;
    schedule: Schedule;
    debounceMilliseconds: number;
    maximumWaitMilliseconds: number;
  };
  private cancelDebounce: (() => void) | undefined;
  private cancelMaximumWait: (() => void) | undefined;

  constructor(options: DebouncedWriter["options"]) {
    this.options = options;
  }

  markChanged() {
    const { schedule, debounceMilliseconds, maximumWaitMilliseconds } = this.options;
    this.cancelDebounce?.();
    this.cancelDebounce = schedule({
      milliseconds: debounceMilliseconds,
      onTick: () => this.flush()
    });
    const isWaiting = this.cancelMaximumWait !== undefined;
    if (!isWaiting) {
      this.cancelMaximumWait = schedule({
        milliseconds: maximumWaitMilliseconds,
        onTick: () => this.flush()
      });
    }
  }

  flushIfPending() {
    const isPending = this.cancelDebounce !== undefined;
    if (isPending) {
      this.flush();
    }
  }

  private flush() {
    this.cancelDebounce?.();
    this.cancelMaximumWait?.();
    this.cancelDebounce = undefined;
    this.cancelMaximumWait = undefined;
    this.options.write();
  }
}

function notifyStorageEvent({ options, change, storage }: {
  options: WebStorageInstallOptions;
  change: {
    key: string | null;
    oldValue: string | null;
    newValue: string | null;
  };
  storage: Storage;
}) {
  const target = options.eventTarget ?? globalThis;
  const isNotifying = options.shouldNotifySelf === true && "dispatchEvent" in target;
  if (isNotifying) {
    target.dispatchEvent(
      new StorageEvent(STORAGE_EVENT, {
        ...change,
        storageArea: storage
      })
    );
  }
}

/**
 * Defines `localStorage`, `sessionStorage`, `Storage` and `StorageEvent`.
 * `localStorage` is read from its file once, then answered from memory, so
 * every call is synchronous; changes are written back after a short delay,
 * all at once, to a sibling file that replaces the old one in one step, and
 * once more when the program exits or the API is uninstalled. `sessionStorage`
 * lasts as long as the process.
 *
 * @param options - The app's name, the file, and the timing.
 * @returns The function that writes pending changes and takes them away again.
 */
export function installWebStorage(options: WebStorageInstallOptions = {}) {
  const file = appDataFile({
    fileName: FILE_NAME,
    options
  });
  const localItems = loadedItems(file);
  const writer = new DebouncedWriter({
    write: () => file.write(JSON.stringify(Object.fromEntries(localItems))),
    schedule: options.schedule ?? defaultSchedule,
    debounceMilliseconds: options.debounceMilliseconds ?? DEBOUNCE_MILLISECONDS,
    maximumWaitMilliseconds: options.maximumWaitMilliseconds ?? MAXIMUM_WAIT_MILLISECONDS
  });
  const quotaCharacters = options.quotaCharacters ?? QUOTA_CHARACTERS;
  const local: Storage = new Storage({
    items: localItems,
    hooks: {
      quotaCharacters,
      onChange(change) {
        writer.markChanged();
        notifyStorageEvent({
          options,
          change,
          storage: local
        });
      }
    }
  });
  const session: Storage = new Storage({
    items: new Map(),
    hooks: {
      quotaCharacters,
      onChange(change) {
        notifyStorageEvent({
          options,
          change,
          storage: session
        });
      }
    }
  });
  function flushOnExit() {
    writer.flushIfPending();
  }

  process.on("exit", flushOnExit);

  const uninstalls = [
    defineProperty({
      name: "localStorage",
      value: local
    }),
    defineProperty({
      name: "sessionStorage",
      value: session
    }),
    defineProperty({
      name: "Storage",
      value: Storage
    }),
    defineProperty({
      name: "StorageEvent",
      value: StorageEvent
    })
  ];
  return () => {
    flushOnExit();
    process.off("exit", flushOnExit);
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }
  };
}
