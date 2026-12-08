import { SystemErrorCode } from "#src/runtime/system-error-code.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import path from "node:path";

export const PERMISSION_GRANTED = "granted";

export const PARENT_ENTRY = "..";

const CURRENT_ENTRY = ".";

/**
 * A DOMException of the File System API.
 *
 */
export function fileSystemError({ name, message }: {
  name: string;
  message: string;
}) {
  return new DOMException(message, name);
}

/**
 * The DOMException that stands for a file system error.
 *
 */
export function translated(error: unknown) {
  const isError = error instanceof Error;
  const hasCode = isError && "code" in error;
  const code = hasCode ? error.code : undefined;
  const message = isError ? error.message : String(error);
  const isMissing = code === SystemErrorCode.NOT_FOUND;
  if (isMissing) {
    return domException({
      name: DomErrorName.NOT_FOUND,
      message
    });
  }

  const isOccupied = code === SystemErrorCode.EXISTS || code === SystemErrorCode.NOT_EMPTY;
  if (isOccupied) {
    return fileSystemError({
      name: DomErrorName.INVALID_MODIFICATION,
      message
    });
  }

  const isDenied = code === SystemErrorCode.ACCESS_DENIED || code === SystemErrorCode.NOT_PERMITTED || code === SystemErrorCode.BUSY;
  if (isDenied) {
    return fileSystemError({
      name: DomErrorName.NO_MODIFICATION_ALLOWED,
      message
    });
  }

  return error;
}

/**
 * Runs a file operation, translating its failure.
 *
 */
export function attempt<Result>(run: () => Result) {
  try {
    return Promise.resolve(run());
  } catch (error) {
    return Promise.reject(translated(error));
  }
}

/**
 * A path in the one form handles compare.
 *
 */
export function normalizedLocation(location: string) {
  return path.resolve(location).toLowerCase();
}

/**
 * Throws for a name that is not a single entry.
 *
 */
export function assertEntryName(name: string) {
  const isInvalid = name === "" || name === CURRENT_ENTRY || name === PARENT_ENTRY || /[\\/]/u.test(name);
  if (isInvalid) {
    throw new TypeError(`Name is not allowed: '${name}'`);
  }
}
