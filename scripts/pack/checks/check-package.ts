import { holdOutput } from "#scripts/child-output.ts";
import { packageManagerInvocation } from "#scripts/package-manager.ts";
import { execFileSync, spawn } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync
} from "node:fs";
import { availableParallelism, freemem } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";

// Packs the package with Bun (what is published) and checks the tarball the
// way a consumer meets it: publint for the manifest, @arethetypeswrong/cli for
// the types of every entry point, and the file list for what must never ship.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..", "..");
const forbiddenInTarball = [
  /^package\/CLAUDE\.md$/u,
  /^package\/CONTRIBUTING\.md$/u,
  /^package\/src\/.*\.(test\.ts|fixture\.svelte)$/u,
  /^package\/src\/state\/test-support\//u,
  /^package\/src\/devices\/test-support\//u,
  /^package\/src\/dotnet\/test-support\//u,
  /^package\/src\/renderer\/testing\/(fake-controls|tree-probe)\.ts$/u,
  /^package\/scripts\//u,
  /^package\/test\//u,
  /^package\/examples\//u,
  /^package\/\.github\//u,
  /\.test\.(js|d\.ts)$/u,
  /\.fixture\.svelte$/u
];

// What the source maps need: the maps themselves, and the TypeScript they point
// at, so an IDE opens the implementation, not only the declaration.
const requiredInTarball = [
  "package/dist/index.js.map",
  "package/dist/index.d.ts.map",
  "package/src/index.ts",
  "package/dist/css/validate/preprocess.js",
  "package/dist/css/validate/stylelint.js",
  "package/dist/css/validate/vscode-css-data.json"
];

// A tar archive is 512-byte blocks: a header (name at 0, size in octal at 124,
// a ustar prefix at 345) then the file's data padded to a block.
const TAR_BLOCK_BYTES = 512;
const NAME_BYTES = 100;
const SIZE_OFFSET = 124;
const SIZE_BYTES = 12;
const PREFIX_OFFSET = 345;
const PREFIX_BYTES = 155;
const OCTAL = 8;
const BYTES_PER_KILOBYTE = 1024;
const FORBIDDEN_LISTED = 20;
// A checker process holds about this much; as many run as the free memory and the processors allow.
const ATTW_GIGABYTES = 2;
const BYTES_PER_GIGABYTE = BYTES_PER_KILOBYTE ** 3;
const ATTW_PROCESSES = Math.max(1, Math.min(availableParallelism(), Math.floor(freemem() / BYTES_PER_GIGABYTE / ATTW_GIGABYTES)));
const MILLISECONDS_PER_MINUTE = 60 * 1000;
const PACK_TIMEOUT_MILLISECONDS = 5 * MILLISECONDS_PER_MINUTE;
// attw spends about 30 seconds per entry point and prints nothing until a
// shard ends, so a healthy run takes minutes; this only catches a stuck one.
// publint reads every file of the tarball, and took 3.4 minutes at 20,000 of them
const PUBLINT_TIMEOUT_MILLISECONDS = 15 * MILLISECONDS_PER_MINUTE;
const ATTW_TIMEOUT_MILLISECONDS = 15 * MILLISECONDS_PER_MINUTE;

function textAt({ block, offset, length }: {
  block: Buffer;
  offset: number;
  length: number;
}) {
  const end = block.indexOf(0, offset);
  const isTerminatedInside = end !== -1 && end <= offset + length;
  const stop = isTerminatedInside ? end : offset + length;
  return block.toString("utf8", offset, stop);
}

function tarballFiles(tarball: string) {
  const archive = gunzipSync(readFileSync(tarball));
  const files: string[] = [];
  let position = 0;
  while (position + TAR_BLOCK_BYTES <= archive.length) {
    const header = archive.subarray(position, position + TAR_BLOCK_BYTES);
    const name = textAt({
      block: header,
      offset: 0,
      length: NAME_BYTES
    });
    const isEnd = name === "";
    if (isEnd) {
      break;
    }

    const prefix = textAt({
      block: header,
      offset: PREFIX_OFFSET,
      length: PREFIX_BYTES
    });
    const hasPrefix = prefix !== "";
    files.push(hasPrefix ? `${prefix}/${name}` : name);
    const size = Number.parseInt(
      textAt({
        block: header,
        offset: SIZE_OFFSET,
        length: SIZE_BYTES
      }).trim(), OCTAL
    );
    position += TAR_BLOCK_BYTES + Math.ceil(size / TAR_BLOCK_BYTES) * TAR_BLOCK_BYTES;
  }

  return files;
}

function packageManagerInvocationOrThrow(args: string[]) {
  const invocation = packageManagerInvocation(args);
  if (!invocation) {
    throw new Error("Run this through Bun: bun run check:package");
  }

  return invocation;
}

function run(args: string[]) {
  const invocation = packageManagerInvocationOrThrow(args);
  execFileSync(invocation.command, invocation.args, {
    cwd: PACKAGE_ROOT,
    stdio: "inherit",
    timeout: PACK_TIMEOUT_MILLISECONDS
  });
}

// bun x, in the background: output is held and printed when it ends, so
// the checks that run side by side do not interleave.
function runAsync({ args, timeoutMilliseconds }: { args: string[]; timeoutMilliseconds: number }) {
  const invocation = packageManagerInvocationOrThrow(args);
  const child = spawn(invocation.command, invocation.args, { cwd: PACKAGE_ROOT });
  return new Promise<void>((resolve, reject) => {
    const output = holdOutput(child);
    const timer = setTimeout(() => {
      // /T ends the bun process tree this step started, and only that tree.
      execFileSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore" });
      reject(new Error(`bun ${args.join(" ")} hung for over ${timeoutMilliseconds / MILLISECONDS_PER_MINUTE} minutes and was stopped`));
    }, timeoutMilliseconds);
    child.on("close", code => {
      clearTimeout(timer);
      process.stdout.write(output());

      const isSuccess = code === 0;
      if (isSuccess) {
        resolve();
        return;
      }

      reject(new Error(`bun ${args.join(" ")} exited with ${code}`));
    });
  });
}

// The checker spends minutes creating a TypeScript program per entry point and
// resolution mode, so the entry points are dealt out to a process each.
// `--shard=2/6`: the third of six jobs checks every sixth entry point (CI runs
// the six side by side); `--tarball=<path>` checks a tarball packed before.
const shardSchema = z.string().regex(/^\d+\/\d+$/u).transform(text => text.split("/").map(Number));
const shardArgument = process.argv.find(argument => argument.startsWith("--shard="))?.slice("--shard=".length);
const [SHARD_INDEX = 0, SHARD_COUNT = 1] = shardArgument === undefined ? [] : shardSchema.parse(shardArgument);
const GIVEN_TARBALL = process.argv.find(argument => argument.startsWith("--tarball="))?.slice("--tarball=".length);

function entryPointShards() {
  const manifest: unknown = JSON.parse(readFileSync(path.join(PACKAGE_ROOT, "package.json"), "utf8"));
  const exportsMap = z.object({ exports: z.record(z.string(), z.unknown()) }).parse(manifest).exports;
  const shards: string[][] = Array.from({ length: ATTW_PROCESSES }, () => []);
  const entries = Object.keys(exportsMap).filter((_, iEntry) => iEntry % SHARD_COUNT === SHARD_INDEX);
  for (const [iEntry, entry] of entries.entries()) {
    shards[iEntry % ATTW_PROCESSES]?.push(entry);
  }

  return shards.filter(shard => shard.length > 0);
}

// Inside the repository (gitignored), so the check writes nowhere else.
const SCRATCH_FOLDER = path.join(PACKAGE_ROOT, ".verify");
mkdirSync(SCRATCH_FOLDER, { recursive: true });
const PACK_FOLDER = mkdtempSync(path.join(SCRATCH_FOLDER, "pack-"));
try {
  if (GIVEN_TARBALL === undefined) {
    run(["pm", "pack", "--destination", PACK_FOLDER]);
  }

  const tarball = GIVEN_TARBALL === undefined ? path.join(PACK_FOLDER, readdirSync(PACK_FOLDER).filter(name => name.endsWith(".tgz"))[0] ?? "") : path.resolve(GIVEN_TARBALL);
  const files = tarballFiles(tarball);
  const forbidden = files.filter(file => forbiddenInTarball.some(pattern => pattern.test(file)));
  const hasForbidden = forbidden.length > 0;
  if (hasForbidden) {
    throw new Error(`The tarball holds files that must not ship:\n${forbidden.slice(0, FORBIDDEN_LISTED).join("\n")}`);
  }

  const missing = requiredInTarball.filter(file => !files.includes(file));
  const isMissing = missing.length > 0;
  if (isMissing) {
    throw new Error(`The tarball lacks files the source maps need:\n${missing.join("\n")}`);
  }

  const kilobytes = Math.round(statSync(tarball).size / BYTES_PER_KILOBYTE);
  console.log(`Tarball: ${files.length} files, ${kilobytes} kB packed`);
  // The types import the bindings (#winui/*, dist/bindings) and what they
  // import (@microsoft/dynwinrt), which the checker's sandbox cannot resolve
  // from inside the tarball: that is its only complaint.
  const isFirstShard = SHARD_INDEX === 0;
  await Promise.all([
    ...isFirstShard ? [runAsync({
      args: ["x", "publint", "run", tarball, "--strict"],
      timeoutMilliseconds: PUBLINT_TIMEOUT_MILLISECONDS
    })] : [],
    ...entryPointShards().map(entryPoints => runAsync({
      args: [
        "x",
        "attw",
        tarball,
        "--profile",
        "esm-only",
        "--ignore-rules",
        "internal-resolution-error",
        "--entrypoints",
        ...entryPoints
      ],
      timeoutMilliseconds: ATTW_TIMEOUT_MILLISECONDS
    }))
  ]);
} finally {
  rmSync(PACK_FOLDER, {
    recursive: true,
    force: true
  });
}
