import { NODE_TEST_ARGUMENTS, TEST_RUN_CEILING_MILLISECONDS } from "#scripts/test-limits.ts";
import { spawnSync } from "node:child_process";
import path from "node:path";

// `node scripts/test-node.ts <files or globs>`: Node.js's test runner, bounded.

const result = spawnSync(process.execPath, [
  "--disable-warning=ExperimentalWarning",
  ...NODE_TEST_ARGUMENTS,
  ...process.argv.slice(2)
], {
  cwd: path.join(import.meta.dirname, ".."),
  stdio: "inherit",
  timeout: TEST_RUN_CEILING_MILLISECONDS
});
process.exitCode = result.status ?? 1;
