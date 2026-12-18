import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

const MANIFEST = "manifest.json";

const manifestSchema = z.looseObject({
  background: z.looseObject({ service_worker: z.string().optional() }).optional(),
  content_scripts: z.array(
                     z.looseObject({
    js: z.array(z.string()).optional(),
    css: z.array(z.string()).optional()
  })
                   ).optional()
});

function reload(reason: string) {
  return {
    kind: "reload",
    reason
  } as const;
}

function normalized(file: string) {
  return file.split(path.sep).join("/").replace(/^\.\//u, "");
}

async function manifestFiles(installDir: string) {
  const text = await readFile(path.join(installDir, MANIFEST), "utf8").catch(() => undefined);
  const parsed = manifestSchema.safeParse(text === undefined ? undefined : JSON.parse(text));
  const manifest = parsed.success ? parsed.data : {};
  const shell = manifest.background?.service_worker;
  return {
    shellFiles: shell === undefined ? [] : [normalized(shell)],
    contentFiles: (manifest.content_scripts ?? []).flatMap(script => [...script.js ?? [], ...script.css ?? []]).map(normalized)
  };
}

/**
 * Decides whether changed files can be taken live. A reload is needed only for
 * what an MV3 extension cannot replace while it runs: `manifest.json` (Chrome
 * reads it when the extension loads), the service worker's file and the files
 * it imports (a service worker cannot import again by URL, so its code stays
 * until the extension reloads), and content scripts the manifest declares
 * (Chrome reads those files once, when the extension loads; a script the
 * shell registers is read again on a swap).
 *
 * @param options - The files this pass copied or removed, the folder the browser loads from and the extra files the shell imports.
 * @returns A swap of the files, or a reload with its reason.
 */
export async function planSwap({ changed, installDir, shellFiles }: {
  readonly changed: readonly string[];
  readonly installDir: string;
  readonly shellFiles: readonly string[];
}) {
  const files = changed.map(normalized);
  const isManifestChanged = files.includes(MANIFEST);
  if (isManifestChanged) {
    return reload("manifest.json changed; Chrome reads the manifest only when the extension loads");
  }

  const declared = await manifestFiles(installDir);
  const shell = new Set([...declared.shellFiles, ...shellFiles.map(normalized)]);
  const shellChanged = files.find(file => shell.has(file));
  if (shellChanged !== undefined) {
    return reload(`${shellChanged} is the service worker's; MV3 service worker code cannot be replaced without a reload`);
  }

  const contentChanged = files.find(file => declared.contentFiles.includes(file));
  if (contentChanged !== undefined) {
    return reload(`${contentChanged} is a content script the manifest declares; Chrome reads it only when the extension loads (register it through the shell's contentScripts to swap it)`);
  }

  return {
    kind: "swap",
    files
  } as const;
}
