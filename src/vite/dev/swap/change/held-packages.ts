import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

/**
 * The packages a running thread never swaps. Svelte's live effects, signals
 * and batches have the shape of the version that made them, and another
 * version's code, or the same one with other edits, throws on them, even
 * between two patch releases: the window then stops updating for good. So
 * their modules keep the code they first ran until the app starts again.
 */
const HELD_PACKAGES = ["svelte", "esm-env"] as const;
const MODULES_FOLDER = "node_modules";
const MANIFEST = "package.json";

const manifestSchema = z.looseObject({
  name: z.string().optional(),
  version: z.string().optional()
});

/** A held package, and the folder a module of it was loaded from. */
interface HeldPackage {
  readonly name: string;
  readonly folder: string;
}

const owners = new Map<string, HeldPackage | undefined>();

function manifestOf(folder: string) {
  try {
    return manifestSchema.parse(JSON.parse(readFileSync(path.join(folder, MANIFEST), "utf8")));
  } catch {
    return undefined;
  }
}

/** The version the manifest in `folder` names, if there is one. */
export function versionIn(folder: string) {
  return manifestOf(folder)?.version;
}

// By its place in `node_modules`, or, for a linked checkout, by the manifest of a folder of its name.
function findOwner(folder: string) {
  const segments = folder.split(path.sep);
  for (let i = segments.length - 1; i > 0; i -= 1) {
    const name = HELD_PACKAGES.find(held => held === segments[i]);
    const isInstalled = segments[i - 1] === MODULES_FOLDER;
    if (name === undefined && isInstalled) {
      return undefined;
    }

    if (name === undefined) {
      continue;
    }

    const root = segments.slice(0, i + 1).join(path.sep);
    const isOwner = isInstalled || manifestOf(root)?.name === name;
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
  if (!HELD_PACKAGES.some(name => file.includes(name))) {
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
  let folder = path.dirname(path.normalize(file));
  for (;;) {
    const version = versionIn(path.join(folder, MODULES_FOLDER, name));
    const parent = path.dirname(folder);
    const isDone = version !== undefined || parent === folder;
    if (isDone) {
      return version;
    }

    folder = parent;
  }
}
