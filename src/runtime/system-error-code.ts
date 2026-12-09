/** The codes of the Node system errors the package tells apart. */
export const SystemErrorCode = {
  ADDRESS_IN_USE: "EADDRINUSE",
  ACCESS_DENIED: "EACCES",
  BUSY: "EBUSY",
  CONNECTION_REFUSED: "ECONNREFUSED",
  EXISTS: "EEXIST",
  FILE_TOO_LARGE: "EFBIG",
  INVALID: "EINVAL",
  NAME_TOO_LONG: "ENAMETOOLONG",
  NO_SPACE: "ENOSPC",
  NOT_EMPTY: "ENOTEMPTY",
  NOT_FOUND: "ENOENT",
  NOT_PERMITTED: "EPERM"
} as const;
