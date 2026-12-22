// `bun run dev:vscode` and `bun run dev:webstorm`: the framework's own `dev` for one
// editor plugin, in the sandbox IDE the framework starts, after saying which
// build of the framework (npm or the sibling checkout) it runs.
import { FRAMEWORKS, sourceOf } from "#scripts/dev/frameworks.ts";
import { spawnSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const EDITORS = {
  vscode: {
    framework: "vscode-svelte",
    folder: "ide/vscode"
  },
  webstorm: {
    framework: "intellij-svelte",
    folder: "ide/webstorm-svelte"
  }
} as const;

const [editor] = process.argv.slice(2);
if (editor !== "vscode" && editor !== "webstorm") {
  console.error("Usage: dev:vscode or dev:webstorm");
  process.exit(1);
}

const { framework: name, folder } = EDITORS[editor];
const framework = FRAMEWORKS.find(candidate => candidate.name === name);
if (framework === undefined) {
  throw new Error(`${name} is not a known framework`);
}

console.log(
  `${name}: ${sourceOf({
  root: ROOT,
  consumer: folder,
  framework
})} (bun run dev:local-frameworks / dev:npm-frameworks switch it)`
);
const run = spawnSync("bun run dev", {
  cwd: path.join(ROOT, folder),
  stdio: "inherit",
  shell: true
});
process.exit(run.status ?? 1);
