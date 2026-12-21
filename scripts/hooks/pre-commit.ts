// The pre-commit hook (installed by `pnpm install`, through `prepare`): the
// fixers run on the staged files and their changes are staged again, then
// fallow audits what changed against HEAD. Type-aware oxlint stays in
// `pnpm lint`, because it reads dist/ and a fresh clone has none.
import { batchesOf, isFixable, namesOf, partiallyStaged } from "#scripts/hooks/staged.ts";
import { spawnSync } from "node:child_process";

function run({ command, args }: {
  command: string;
  args: readonly string[];
}) {
  // One command line, so the shell sees no separate arguments; Windows needs it for pnpm.cmd.
  const line = [command, ...args.map(argument => JSON.stringify(argument))].join(" ");
  const result = spawnSync(line, {
    stdio: "inherit",
    shell: true
  });
  return result.status === 0;
}

function listed(args: readonly string[]) {
  const result = spawnSync("git", [...args, "-z"], { encoding: "utf8" });
  return namesOf(result.stdout);
}

function main() {
  const staged = listed(["diff", "--cached", "--name-only", "--diff-filter=ACMR"]).filter(isFixable);
  if (staged.length === 0) {
    return true;
  }

  const partial = partiallyStaged({
    staged,
    unstaged: listed(["diff", "--name-only"])
  });
  if (partial.length > 0) {
    console.error(`Stage or stash the rest of these files first; the fixers would stage it:\n${partial.join("\n")}`);
    return false;
  }

  const fixers = [
    ["oxlint", "--fix", "--no-error-on-unmatched-pattern"],
    ["eslint", "--fix", "--no-warn-ignored"],
    ["oxlint", "--fix", "--no-error-on-unmatched-pattern"]
  ];
  const batches = batchesOf({ files: staged });
  const isFixed = fixers.every(fixer => batches.every(batch => run({
    command: "pnpm",
    args: ["exec", ...fixer, ...batch]
  })));
  if (!isFixed) {
    return false;
  }

  const isRestaged = batches.every(batch => run({
    command: "git",
    args: ["add", "--", ...batch]
  }));
  return isRestaged && run({
    command: "pnpm",
    args: ["exec", "fallow", "audit", "--base", "HEAD"]
  });
}

process.exitCode = main() ? 0 : 1;
