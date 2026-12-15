// Which build of the editor frameworks (intellij-svelte, vscode-svelte) the
// checkout resolves: the npm release the lockfile names, or a sibling checkout
// linked in for testing an unreleased change. Linking only swaps folders in
// node_modules; package.json and the lockfile never change.
import { existsSync, lstatSync, mkdirSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import path from "node:path";

export const FrameworkSource = {
  NPM: "npm",
  LOCAL: "local"
} as const;

/** A framework, the sibling checkout that holds its source, and the packages that depend on it. */
export interface Framework {
  readonly name: string;
  readonly sibling: string;
  readonly consumers: readonly string[];
}

export const FRAMEWORKS: readonly Framework[] = [
  {
    name: "intellij-svelte",
    sibling: "intellij-svelte",
    consumers: [".", "ide/webstorm-svelte"]
  },
  {
    name: "vscode-svelte",
    sibling: "vscode-svelte",
    consumers: ["ide/vscode"]
  }
];

/** The folder in node_modules a consumer reads the framework from. */
export function installedAt({ root, consumer, framework }: {
  root: string;
  consumer: string;
  framework: Framework;
}) {
  return path.join(root, consumer, "node_modules", framework.name);
}

/** Where the sibling checkout of a framework lies, next to the repository. */
function siblingAt({ root, framework }: {
  root: string;
  framework: Framework;
}) {
  return path.resolve(root, "..", framework.sibling);
}

/** Whether a consumer resolves the framework to its sibling checkout rather than the npm copy. */
export function sourceOf({ root, consumer, framework }: {
  root: string;
  consumer: string;
  framework: Framework;
}) {
  const installed = installedAt({
    root,
    consumer,
    framework
  });
  const isInstalled = existsSync(installed);
  const isLinked = isInstalled && realpathSync(installed) === realpathSync(
                                                                siblingAt({
    root,
    framework
  })
                                                              );
  return isLinked ? FrameworkSource.LOCAL : FrameworkSource.NPM;
}

/** Points every consumer of a framework at its sibling checkout. */
export function linkLocal({ root, framework }: {
  root: string;
  framework: Framework;
}) {
  const sibling = siblingAt({
    root,
    framework
  });
  if (!existsSync(sibling)) {
    throw new Error(`${sibling} does not exist: clone ${framework.sibling} next to this repository`);
  }

  for (const consumer of framework.consumers) {
    const installed = installedAt({
      root,
      consumer,
      framework
    });
    mkdirSync(path.dirname(installed), { recursive: true });
    removeLink(installed);
    symlinkSync(sibling, installed, "junction");
  }
}

/** Removes the links, leaving the folders for `pnpm install` to restore from the lockfile. */
export function unlinkLocal({ root, framework }: {
  root: string;
  framework: Framework;
}) {
  for (const consumer of framework.consumers) {
    removeLink(
      installedAt({
      root,
      consumer,
      framework
    })
    );
  }
}

function isDanglingLink(installed: string) {
  try {
    return lstatSync(installed).isSymbolicLink();
  } catch {
    return false;
  }
}

function removeLink(installed: string) {
  // pnpm installs a symlink or junction into its store; a copy in its place is removed whole, since only node_modules holds it.
  const isPresent = existsSync(installed) || isDanglingLink(installed);
  if (isPresent) {
    rmSync(installed, { recursive: !lstatSync(installed).isSymbolicLink() });
  }
}
