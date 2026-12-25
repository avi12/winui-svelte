import { HELD_PACKAGE_NAMES } from "#src/vite/dev/live/dependencies/swap-policy.js";
import { lookUp, manifestAt } from "#src/vite/dev/live/dependencies/package-identity.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODULES_FOLDER = "node_modules";
const SCOPE_MARK = "@";

/** A held package, and the folder a module of it was loaded from. */
interface HeldPackage {
  readonly name: string;
  readonly folder: string;
}

const owners = new Map<string, HeldPackage | undefined>();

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
    const name = HELD_PACKAGE_NAMES.find(held => held === candidate);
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
  if (!HELD_PACKAGE_NAMES.some(name => file.includes(name.split("/").at(-1) ?? name))) {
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
