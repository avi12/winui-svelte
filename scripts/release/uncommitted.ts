import { execFileSync } from "node:child_process";
import path from "node:path";

/**
 * What of this checkout is in no commit and would change the package: the
 * tarball is built from these, so a check of it says nothing of a release,
 * which is built from a commit.
 */
const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const PACKAGE_INPUTS = [
  "src",
  "templates",
  "protocol",
  "scripts",
  "patches",
  "barcode-native",
  "callback-native",
  "direct3d-native",
  "dotnet-host",
  "shell-server",
  "docs/guide",
  "package.json",
  "bun.lock",
  "bunfig.toml",
  "tsconfig.json",
  "tsconfig.build.json",
  "winapp.yaml",
  "web-types.json",
  "API.md",
  "README.md"
];

/** The changed, staged and untracked files among the package's inputs, as git lists them. */
export function uncommittedFiles() {
  const status = execFileSync("git", ["status", "--porcelain", "--", ...PACKAGE_INPUTS], {
    cwd: PACKAGE_ROOT,
    encoding: "utf8"
  });
  return status.split("\n").filter(line => line.trim() !== "");
}
