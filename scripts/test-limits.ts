// The bounds every test run shares, so that a hung test, a hung load or a
// handle left open cannot keep a run alive.

/** How long one test may take. */
export const TEST_TIMEOUT_MILLISECONDS = 120_000;

/** How long a whole test run, and each process it starts, may take. */
export const TEST_RUN_CEILING_MILLISECONDS = 1_800_000;

// `--test-timeout` starts once a test runs; this timer also ends a process that
// hangs while its file loads. Unreferenced, it keeps no finished process alive.
const CEILING_MODULE = `data:text/javascript,setTimeout(process.exit,${TEST_RUN_CEILING_MILLISECONDS},1).unref()`;

/** The arguments Node.js takes to run bounded tests. */
export const NODE_TEST_ARGUMENTS = [
  `--import=${CEILING_MODULE}`,
  "--test",
  "--test-force-exit",
  `--test-timeout=${TEST_TIMEOUT_MILLISECONDS}`
] as const;
