/**
 * The states beyond the pointer's and the focus's that a control can be in,
 * each a pseudo-class of the same name. The window learns them from the
 * `states` module, which only a sheet that asks one imports.
 */
export const ControlState = {
  ENABLED: "enabled",
  READ_ONLY: "read-only",
  READ_WRITE: "read-write",
  PLACEHOLDER_SHOWN: "placeholder-shown",
  INDETERMINATE: "indeterminate",
  OPEN: "open",
  POPOVER_OPEN: "popover-open",
  FULLSCREEN: "fullscreen",
  PLAYING: "playing",
  PAUSED: "paused",
  BUFFERING: "buffering",
  MUTED: "muted",
  IN_RANGE: "in-range",
  OUT_OF_RANGE: "out-of-range",
  REQUIRED: "required",
  OPTIONAL: "optional",
  VALID: "valid",
  INVALID: "invalid",
  USER_VALID: "user-valid",
  USER_INVALID: "user-invalid",
  LEFT_TO_RIGHT: "dir-ltr",
  RIGHT_TO_LEFT: "dir-rtl"
} as const;

/** What a `:lang(en)` state starts with; the language range follows. */
export const LANGUAGE_STATE = "lang-";

/** One of the states in `ControlState`, or a language (`lang-en`). */
export type ControlState = (typeof ControlState)[keyof typeof ControlState] | `${typeof LANGUAGE_STATE}${string}`;
