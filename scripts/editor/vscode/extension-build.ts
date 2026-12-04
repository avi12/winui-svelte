import { spawnSync } from "node:child_process";
import path from "node:path";

const EXTENSION_ROOT = path.resolve(import.meta.dirname, "../../../ide/vscode");
const CLI = path.join(EXTENSION_ROOT, "node_modules/vscode-svelte/src/cli.ts");
export const VERSION_FILE = path.join(EXTENSION_ROOT, "package.json");

export function builtVsix(version: string) {
  return path.join(EXTENSION_ROOT, `winui-svelte-vscode-${version}.vsix`);
}

export function buildExtension() {
  const built = spawnSync(process.execPath, [CLI, "build"], {
    cwd: EXTENSION_ROOT,
    stdio: "inherit"
  });
  if (built.status !== 0) {
    return false;
  }

  const packed = spawnSync("pnpm", ["dlx", "@vscode/vsce", "package", "--no-dependencies", "--allow-missing-repository"], {
    cwd: EXTENSION_ROOT,
    stdio: "inherit",
    shell: true
  });
  return packed.status === 0;
}
