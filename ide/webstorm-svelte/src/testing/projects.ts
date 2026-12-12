import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export const MANIFESTS = {
  DEPENDENT: {
    dependencies: {
      "winui-svelte": "link:../winui-svelte"
    }
  },
  UNRELATED: {
    dependencies: {
      svelte: "^5"
    }
  }
} as const;

const TEMP_PREFIX = "winui-svelte-webstorm-";

/**
 * Two projects on disk, one whose package.json depends on the library and one whose does not, so a test shows what
 * a provider does in each; `remove()` deletes both.
 */
export async function createProjects() {
  const root = await mkdtemp(path.join(tmpdir(), TEMP_PREFIX));
  const dependent = path.join(root, "dependent");
  const unrelated = path.join(root, "unrelated");
  await Promise.all([mkdir(dependent), mkdir(unrelated)]);
  await Promise.all([
    writeFile(path.join(dependent, "package.json"), JSON.stringify(MANIFESTS.DEPENDENT)),
    writeFile(path.join(unrelated, "package.json"), JSON.stringify(MANIFESTS.UNRELATED))
  ]);
  return {
    dependent,
    unrelated,
    remove: () =>
      rm(root, {
        recursive: true,
        force: true
      })
  };
}

/** Writes a file (and the folders above it) under a project, and says where it is. */
export async function writeProjectFile({
  project,
  name,
  content
}: {
  project: string;
  name: string;
  content: string | Uint8Array;
}) {
  const file = path.join(project, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
  return file;
}

/** A document as a provider is given it. */
export function documentOf({ path: file, text }: { path: string; text: string }) {
  return {
    path: file,
    languageId: "Svelte",
    text,
    version: 1
  };
}

/** The text with the `|` marker removed, and where the marker was: for a test of the caret. */
export function withCaret(marked: string) {
  const offset = marked.indexOf("|");
  return {
    text: marked.replace("|", ""),
    offset
  };
}
