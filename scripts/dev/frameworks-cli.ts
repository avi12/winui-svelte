// `bun run dev:local-frameworks` links ../intellij-svelte and ../vscode-svelte into
// the checkout, `bun run dev:npm-frameworks` restores the npm releases, and
// `bun run dev:frameworks` says which is active.
import { FRAMEWORKS, FrameworkSource, linkLocal, sourceOf, unlinkLocal } from "#scripts/dev/frameworks.ts";
import { spawnSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..");

function report() {
  for (const framework of FRAMEWORKS) {
    const sources = framework.consumers.map(consumer => sourceOf({
      root: ROOT,
      consumer,
      framework
    }));
    console.log(`${framework.name}: ${sources.includes(FrameworkSource.LOCAL) ? FrameworkSource.LOCAL : FrameworkSource.NPM}`);
  }
}

const [command] = process.argv.slice(2);
if (command === "local") {
  for (const framework of FRAMEWORKS) {
    linkLocal({
      root: ROOT,
      framework
    });
  }
} else if (command === "npm") {
  for (const framework of FRAMEWORKS) {
    unlinkLocal({
      root: ROOT,
      framework
    });
  }
  spawnSync("bun install --frozen-lockfile", {
    cwd: ROOT,
    stdio: "inherit",
    shell: true
  });
}

report();
