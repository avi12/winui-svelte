import type { HeldPackage } from "#src/vite/dev/live/dependencies/swap-policy.js";
import { HELD_PACKAGE_NAMES } from "#src/vite/dev/live/dependencies/swap-policy.js";
import { lookUp, manifestAt } from "#src/vite/dev/live/dependencies/package-identity.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODULES_FOLDER = "node_modules";
const SCOPE_MARK = "@";

/** A held package, and the folder a module of it was loaded from. */
interface HeldOwner {
  readonly name: string;
  readonly folder: string;
}

const owners = new Map<string, HeldOwner | undefined>();
// The packages the server says to hold beside those that always are, with the version that runs
let named = new Map<string, string>();

/** Holds these packages from now on beside those that never swap, in place of the ones named before. */
export function holdNamed(held: readonly HeldPackage[]) {
  named = new Map(held.map(({ name, running }) => [name, running]));
  owners.clear();
}

/** The version of a package this thread was told to hold. */
export function namedVersion(name: string) {
  return named.get(name);
}

function heldNames() {
  return [...HELD_PACKAGE_NAMES, ...named.keys()];
}

/** The version the manifest in `folder` names, if there is one. */
export function versionIn(folder: string) {
  return manifestAt(folder)?.version;
}

// By its place in `node_modules`, or, for a linked checkout, by the manifest of a folder of its name.
function findOwner(folder: string) {
  const segments = folder.split(path.sep);
  for (let i = segments.length - 1; i > 0; i -= 1) {
    const scope = segments[i - 1]?.startsWith(SCOPE_MARK) === true ? segments[i - 1] : undefined;
    const candidate = scope === undefined ? segments[i] : `${scope}/${segments[i]}`;
    const name = heldNames().find(held => held === candidate);
    const isInstalled = segments[scope === undefined ? i - 1 : i - 2] === MODULES_FOLDER;
    if (name === undefined && isInstalled) {
      return undefined;
    }

    if (name === undefined) {
      continue;
    }

    const root = segments.slice(0, i + 1).join(path.sep);
    const isOwner = isInstalled || manifestAt(root)?.name === name;
    if (isOwner) {
      return {
        name,
        folder: root
      };
    }
  }

  return undefined;
}

/**
 * The held package a module's file belongs to.
 *
 * @param file - Its path, or the `file:` URL of one Node loads itself.
 * @returns The package, or undefined for a module that swaps.
 */
export function heldPackageOf(file: string) {
  if (!heldNames().some(name => file.includes(name.split("/").at(-1) ?? name))) {
    return undefined;
  }

  const folder = path.dirname(path.normalize(file.startsWith("file:") ? fileURLToPath(file) : file));
  if (!owners.has(folder)) {
    owners.set(folder, findOwner(folder));
  }

  return owners.get(folder);
}

/** The version of `name` that a module in `file` would load now, by Node's rule. */
export function installedVersion({ name, file }: {
  name: string;
  file: string;
}) {
  const root = lookUp({
    from: path.normalize(file),
    name
  });
  return root === null ? undefined : versionIn(root);
}
