import type { Json } from "#src/messaging/json.js";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// The server crawls its workspace for configs and watches it, and under the
// package that is .worktrees (dozens of other checkouts), .verify and
// the rest, which never settles. So it is started on a scratch workspace that
// links in only what the editor would show, not these (dist stays: the package
// imports itself through its exports, which point there). Each process has a
// folder of its own, because the tests run in parallel and one shared folder
// is cleared and rebuilt under another test that is using it.
export const WORKSPACE_FOLDER = path.resolve(import.meta.dirname, "../../.verify/editor-workspace", String(process.pid));

const UNSEEN_ENTRIES = new Set([".worktrees", ".verify", ".git", ".idea", ".claude", ".fallow", ".winapp", "target"]);

// The editor's inlay hints, all on, so a type that collapsed to any shows.
const inlayHints = {
  parameterNames: {
    enabled: "all"
  },
  parameterTypes: {
    enabled: true
  },
  variableTypes: {
    enabled: true,
    suppressWhenTypeMatchesName: false
  },
  propertyDeclarationTypes: {
    enabled: true
  },
  functionLikeReturnTypes: {
    enabled: true
  }
};

export const configuration = new Map<string, Json>([
  ["typescript", { inlayHints }],
  ["javascript", { inlayHints }],
  ["svelte", {}]
]);

// One key per file however the server spells its URI (it lower-cases the
// drive and escapes its colon).
export function fileKey(file: string) {
  return uriKey(pathToFileURL(file).href);
}

export function uriKey(uri: string) {
  return decodeURIComponent(uri).toLowerCase();
}

// Removes a folder of links and copies without touching what the links point at.
export function clearFolder(folder: string) {
  if (!existsSync(folder)) {
    return;
  }

  for (const entry of readdirSync(folder)) {
    const entryPath = path.join(folder, entry);
    const stats = lstatSync(entryPath);
    if (stats.isDirectory()) {
      clearFolder(entryPath);
      rmdirSync(entryPath);
    } else {
      unlinkSync(entryPath);
    }
  }
}

// A folder that mirrors `source` for the server: its folders as junctions, its
// files (tsconfig.json, package.json) as copies, minus UNSEEN_ENTRIES.
export function mirror({ source, target }: {
  source: string;
  target: string;
}) {
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const isSeen = !UNSEEN_ENTRIES.has(entry.name);
    const entryPath = path.join(source, entry.name);
    const entryTarget = path.join(target, entry.name);
    const isLinked = isSeen && entry.isDirectory();
    const isCopied = isSeen && entry.isFile();
    if (isLinked) {
      symlinkSync(entryPath, entryTarget, "junction");
    } else if (isCopied) {
      copyFileSync(entryPath, entryTarget);
    }
  }
}
