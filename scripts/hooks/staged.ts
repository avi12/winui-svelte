// The pure part of the pre-commit hook: which staged files the fixers see, and
// what the hook the repository installs says.
const FIXED_EXTENSIONS = new Set([".ts", ".svelte", ".js", ".mjs"]);

/** Whether the fixers run on a file of this path. */
export function isFixable(file: string) {
  const dot = file.lastIndexOf(".");
  return dot !== -1 && FIXED_EXTENSIONS.has(file.slice(dot));
}

/**
 * The files whose index version differs from the working tree: a fixer
 * rewrites the working tree, so adding it back would stage the unstaged part.
 */
export function partiallyStaged({ staged, unstaged }: {
  staged: readonly string[];
  unstaged: readonly string[];
}) {
  const unstagedFiles = new Set(unstaged);
  return staged.filter(file => unstagedFiles.has(file));
}

/** Splits the NUL-separated names `git ... -z` prints. */
export function namesOf(output: string) {
  return output.split("\0").filter(name => name !== "");
}

/** The hook git runs: it hands over to the repository's own script. */
export const HOOK_SCRIPT = "#!/bin/sh\nexec node --disable-warning=ExperimentalWarning scripts/hooks/pre-commit.ts\n";
