// Builds the shell server and the thumbnail DLL (shell-server/) and puts them
// where the package ships them, one of each per architecture. `--all` builds
// both architectures; without it, this machine's. Needs `winapp restore`.

import { winmdNamed, winmdsOfLock } from "#scripts/winapp-lock.ts";
import { execFileSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import path from "node:path";

const CRATE = path.resolve(import.meta.dirname, "..", "..", "shell-server");
const targets = new Map([
  ["x64", "x86_64-pc-windows-msvc"],
  ["arm64", "aarch64-pc-windows-msvc"]
]);
// What cargo names each file (a library's name takes underscores), and what ships
const outputs = [
  {
    built: "winui-svelte-shell-server",
    shipped: "winui-svelte-shell-server",
    extension: "exe"
  },
  {
    built: "winui_svelte_thumbnail",
    shipped: "winui-svelte-thumbnail",
    extension: "dll"
  }
];

// The metadata a widget provider's proxy is read from, shipped beside the binaries
const WIDGETS_METADATA = "Microsoft.Windows.Widgets.winmd";
copyFileSync(
  winmdNamed({
    winmds: winmdsOfLock(),
    name: WIDGETS_METADATA
  }),
  path.join(CRATE, WIDGETS_METADATA)
);

const IS_ALL = process.argv.includes("--all");
for (const [architecture, target] of targets) {
  const isWanted = IS_ALL || architecture === process.arch;
  if (!isWanted) {
    continue;
  }

  execFileSync("cargo", ["build", "--release", "--locked", "--target", target], {
    cwd: CRATE,
    stdio: "inherit",
    windowsHide: true
  });
  for (const { built, shipped, extension } of outputs) {
    copyFileSync(
      path.join(CRATE, "target", target, "release", `${built}.${extension}`),
      path.join(CRATE, `${shipped}.${architecture}.${extension}`)
    );
  }
}
