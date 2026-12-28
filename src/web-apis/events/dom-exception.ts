/** The `DOMException` names the Web APIs reject with. */
export const DomErrorName = {
  NOT_ALLOWED: "NotAllowedError",
  NOT_SUPPORTED: "NotSupportedError",
  SECURITY: "SecurityError",
  INVALID_STATE: "InvalidStateError",
  ABORT: "AbortError",
  NOT_FOUND: "NotFoundError",
  NETWORK: "NetworkError",
  NOT_READABLE: "NotReadableError",
  OVERCONSTRAINED: "OverconstrainedError",
  SYNTAX: "SyntaxError",
  QUOTA_EXCEEDED: "QuotaExceededError",
  TYPE_MISMATCH: "TypeMismatchError",
  INVALID_MODIFICATION: "InvalidModificationError",
  NO_MODIFICATION_ALLOWED: "NoModificationAllowedError"
} as const;
/** One of the values of `DomErrorName`. */
export type DomErrorName = (typeof DomErrorName)[keyof typeof DomErrorName];

/**
 * A `DOMException`, the error type every Web API reports with.
 *
 * @param options - The error's name and message.
 * @returns The exception.
 */
export function domException({ name, message }: {
  name: DomErrorName;
  message: string;
}) {
  return new DOMException(message, name);
}

/**
 * The InvalidStateError `DOMException`.
 *
 * @param message - The error's message.
 * @returns The exception.
 */
export function invalidState(message: string) {
  return domException({
    name: DomErrorName.INVALID_STATE,
    message
  });
}

/**
 * The NotFoundError `DOMException`.
 *
 * @param message - The error's message.
 * @returns The exception.
 */
export function notFound(message: string) {
  return domException({
    name: DomErrorName.NOT_FOUND,
    message
  });
}

/**
 * The NotSupportedError `DOMException`.
 *
 * @param message - The error's message.
 * @returns The exception.
 */
export function notSupported(message: string) {
  return domException({
    name: DomErrorName.NOT_SUPPORTED,
    message
  });
}

/**
 * The NotAllowedError `DOMException`.
 *
 * @param message - The error's message.
 * @returns The exception.
 */
export function notAllowed(message: string) {
  return domException({
    name: DomErrorName.NOT_ALLOWED,
    message
  });
}

/**
 * The installed state of a Web API, or an InvalidStateError before its install.
 *
 * @param options - The state (undefined before the install), what it is called
 *   (`isPlural` for "are"), and the function that installs it.
 * @returns The state.
 */
export function installedOrThrow<T>({ value, subject, isPlural = false, installer }: {
  value: T | undefined;
  subject: string;
  isPlural?: boolean;
  installer: string;
}) {
  if (value === undefined) {
    const verb = isPlural ? "are" : "is";
    throw invalidState(`${subject} ${verb} not installed: call ${installer}() first`);
  }

  return value;
}
