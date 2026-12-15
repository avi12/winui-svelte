// Writes the pre-commit hook into the checkout's hooks folder; `prepare` runs
// it. Outside a git checkout (an installed package, a CI cache) it does nothing.
import { HOOK_SCRIPT } from "#scripts/hooks/staged.ts";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const HOOK_MODE = 0o755;
const located = spawnSync("git", ["rev-parse", "--git-path", "hooks"], { encoding: "utf8" });
const IS_CHECKOUT = located.status === 0;
if (IS_CHECKOUT) {
  const folder = path.resolve(located.stdout.trim());
  mkdirSync(folder, { recursive: true });
  const hook = path.join(folder, "pre-commit");
  writeFileSync(hook, HOOK_SCRIPT);
  chmodSync(hook, HOOK_MODE);
}
