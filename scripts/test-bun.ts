import { TEST_RUN_CEILING_MILLISECONDS, TEST_TIMEOUT_MILLISECONDS } from "#scripts/test-limits.ts";
import { spawnSync } from "node:child_process";
import path from "node:path";

// `bun scripts/test-bun.ts`, after a build: the unit tests and the mount test
// under Bun. Files run in worker processes side by side, as under Node.js, so
// one file's native state (a thread's COM apartment, file watchers, handles)
// never reaches another; NODE_ENV is emptied since `bun test` would otherwise
// set it, and Vite would then bundle development builds where a build is
// measured.
// Name files or folders to run only those.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..");
const TEST_PATHS = ["./src", "./scripts", "./ide/shared", "./ide/vscode", "./test/mount/mount-all.test.ts"];

const named = process.argv.slice(2);
const result = spawnSync(process.execPath, [
  "test",
  "--parallel",
  "--conditions=browser",
  `--timeout=${TEST_TIMEOUT_MILLISECONDS}`,
  ...named.length > 0 ? named : TEST_PATHS
], {
  cwd: PACKAGE_ROOT,
  env: {
    ...process.env,
    NODE_ENV: ""
  },
  stdio: "inherit",
  // `bun test` takes no preload that outlives a hung load; the process is ended instead.
  timeout: TEST_RUN_CEILING_MILLISECONDS
});
process.exitCode = result.status ?? 1;
