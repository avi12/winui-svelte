import { copyFile, link, mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * A copy of a package at the version a thread runs, for the files it loads
 * late. A package that is held (Svelte's runtime) keeps the code it first
 * ran, and a file it has not read yet is read from where it is installed, which
 * an install may have replaced with another version. The copy is made once per
 * version, in the background: hard links where the package is installed (a
 * package manager replaces a file, which leaves the link at the old content),
 * real copies where a link or a checkout stands in its place (a build writes
 * its files in place).
 */
const HELD_FOLDER = path.join(".winui", "held");
const COMPLETE_MARK = ".held-complete";
const COPY_CONCURRENCY = 64;
// What the running code never loads: types, maps, docs and tests
const SKIPPED = /\.d\.[cm]?ts$|\.map$|\.md$/iu;
const SKIPPED_FOLDERS = new Set(["docs", "types", "test", "tests"]);

const markSchema = z.object({
  files: z.record(z.string(), z.number())
});

/** Whether a folder is one of the copies. */
export function isHeldCopy(folder: string) {
  return folder.split(path.sep).join("/").includes(HELD_FOLDER.replaceAll("\\", "/"));
}

/** Where the copy of `name` at `version` is kept, beside the folder that holds the installed package. */
export function heldFolder({ modulesFolder, name, version }: {
  modulesFolder: string;
  name: string;
  version: string;
}) {
  return path.join(modulesFolder, HELD_FOLDER, `${name.replaceAll("/", "+")}@${version}`);
}

/** The files of a package that a running thread may load. */
async function filesToHold(root: string) {
  const files: string[] = [];
  async function walk(folder: string) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const isFolder = entry.isDirectory();
      const isSkipped = isFolder ? SKIPPED_FOLDERS.has(entry.name) || entry.name === "node_modules" : SKIPPED.test(entry.name);
      if (isSkipped) {
        continue;
      }

      const file = path.join(folder, entry.name);
      if (isFolder) {
        await walk(file);
      } else {
        files.push(path.relative(root, file));
      }
    }
  }

  await walk(root);
  return files;
}

/**
 * Makes the copy of the package in `source` in `target`, a complete mark last.
 *
 * @returns Whether it was made; false when it was there already.
 */
export async function holdPackage({ source, target, isLinked }: {
  source: string;
  target: string;
  /** Whether the package is a link or a checkout: its files are copied, not linked. */
  isLinked: boolean;
}) {
  if (existsSync(path.join(target, COMPLETE_MARK))) {
    return false;
  }

  await rm(target, {
    recursive: true,
    force: true
  });
  const files = await filesToHold(source);
  const sizes: Record<string, number> = {};
  for (let i = 0; i < files.length; i += COPY_CONCURRENCY) {
    await Promise.all(
      files.slice(i, i + COPY_CONCURRENCY).map(async name => {
      const from = path.join(source, name);
      const to = path.join(target, name);
      await mkdir(path.dirname(to), { recursive: true });
      await (isLinked ? copyFile(from, to) : link(from, to));
      sizes[name] = (await stat(to)).size;
    })
    );
  }

  await writeFile(path.join(target, COMPLETE_MARK), JSON.stringify({ files: sizes }));
  return true;
}

// The marks of whole copies, by folder: a late file asks for its copy again and again. A copy not made yet is asked for again.
const marks = new Map<string, Record<string, number>>();

function markOf(folder: string) {
  const known = marks.get(folder);
  if (known !== undefined) {
    return known;
  }

  try {
    const parsed = markSchema.safeParse(JSON.parse(readFileSync(path.join(folder, COMPLETE_MARK), "utf8")));
    if (parsed.success) {
      marks.set(folder, parsed.data.files);
      return parsed.data.files;
    }
  } catch {
    // Not made yet, or being made: there is no copy to read
  }

  return undefined;
}

/**
 * The file of a held copy that stands for `name` inside the package, when the
 * copy is whole and the file is still at the size it was made with (a tool
 * that writes in place changes a hard linked file under it).
 */
export function heldFile({ folder, name }: {
  folder: string;
  name: string;
}) {
  const size = markOf(folder)?.[name];
  const file = path.join(folder, name);
  const isIntact = size !== undefined && statSync(file, {
     throwIfNoEntry: false 
  })?.size === size;
  return isIntact ? file : undefined;
}

/** Whether a folder holds a whole copy. */
export function isHeldWhole(folder: string) {
  return markOf(folder) !== undefined;
}
