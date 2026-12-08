import { spawnSync } from "node:child_process";
import path from "node:path";

// `bun scripts/test-bun.ts`, after a build: the unit tests and the mount test
// under Bun. Each file gets a global object of its own, as under Node.js, and
// NODE_ENV is emptied since `bun test` would otherwise set it, and Vite would
// then bundle development builds where a build is measured.
// Name files or folders to run only those.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..");
const TEST_TIMEOUT_MILLISECONDS = 120_000;
const TEST_PATHS = ["./src", "./scripts", "./ide/shared", "./ide/vscode", "./test/mount/mount-all.test.ts"];

const named = process.argv.slice(2);
const result = spawnSync(process.execPath, [
  "test",
  "--isolate",
  "--conditions=browser",
  `--timeout=${TEST_TIMEOUT_MILLISECONDS}`,
  ...named.length > 0 ? named : TEST_PATHS
], {
  cwd: PACKAGE_ROOT,
  env: {
    ...process.env,
    NODE_ENV: ""
  },
  stdio: "inherit"
});
process.exitCode = result.status ?? 1;
