// Builds the shell server (shell-server/) and puts it where the package ships
// it, one executable per architecture. `--all` builds both; without it, this
// machine's.

import { execFileSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import path from "node:path";

const CRATE = path.resolve(import.meta.dirname, "..", "..", "shell-server");
const BINARY = "winui-svelte-shell-server";
const targets = new Map([
  ["x64", "x86_64-pc-windows-msvc"],
  ["arm64", "aarch64-pc-windows-msvc"]
]);

const IS_ALL = process.argv.includes("--all");
for (const [architecture, target] of targets) {
  const isWanted = IS_ALL || architecture === process.arch;
  if (!isWanted) {
    continue;
  }

  execFileSync("cargo", ["build", "--release", "--locked", "--target", target], {
    cwd: CRATE,
    stdio: "inherit"
  });
  copyFileSync(path.join(CRATE, "target", target, "release", `${BINARY}.exe`), path.join(CRATE, `${BINARY}.${architecture}.exe`));
}
