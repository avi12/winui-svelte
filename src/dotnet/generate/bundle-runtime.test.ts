import { bundleDotnetRuntime } from "./bundle-runtime.ts";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

async function fakeInstall(versions: readonly string[]) {
  const root = await mkdtemp(path.join(tmpdir(), "dotnet-"));
  for (const version of versions) {
    const framework = path.join(root, "shared", "Microsoft.NETCore.App", version);
    const host = path.join(root, "host", "fxr", version);
    await mkdir(framework, { recursive: true });
    await mkdir(host, { recursive: true });
    await writeFile(path.join(framework, "coreclr.dll"), version);
    await writeFile(path.join(host, "hostfxr.dll"), version);
  }

  return root;
}

test("copies the newest release of the major, numerically", async () => {
  const sourceRoot = await fakeInstall(["9.0.23", "10.0.8", "10.0.15", "10.0.9", "10.1.0-preview.1"]);
  const outputFolder = await mkdtemp(path.join(tmpdir(), "bundle-"));
  try {
    const { version, runtimeFolder } = await bundleDotnetRuntime({
      sourceRoot,
      outputFolder
    });
    assert.equal(version, "10.0.15");
    assert.deepEqual(await readdir(path.join(runtimeFolder, "shared", "Microsoft.NETCore.App")), ["10.0.15"]);
    assert.deepEqual(await readdir(path.join(runtimeFolder, "host", "fxr")), ["10.0.15"]);
  } finally {
    await rm(sourceRoot, { recursive: true });
    await rm(outputFolder, { recursive: true });
  }
});

test("rejects an install without the major", async () => {
  const sourceRoot = await fakeInstall(["9.0.23"]);
  const outputFolder = path.join(tmpdir(), "bundle-never");
  try {
    await assert.rejects(
      bundleDotnetRuntime({
        sourceRoot,
        outputFolder
      }),
      /No \.NET 10 runtime/u
    );
  } finally {
    await rm(sourceRoot, { recursive: true });
  }
});
