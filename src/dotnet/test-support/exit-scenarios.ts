/** How exit-child.ts ends. */
export const EXIT_SCENARIOS = {
  SUCCESS: "success",
  FAILURE: "failure",
  EXIT_CODE: "exit-code",
  THROW: "throw",
  LATER_LISTENER: "later-listener",
  THROWING_LISTENER: "throwing-listener",
  LARGE_OUTPUT: "large-output",
  UNARMED: "unarmed",
  CLR: "clr",
  CLR_ON_WORKER: "clr-on-worker"
} as const;

/** What the large-output scenario writes to its piped stdout. */
export const LARGE_OUTPUT_BYTES = 1024 * 1024;
