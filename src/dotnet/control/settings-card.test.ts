import { describeAssembly } from "#src/dotnet/generate/describe.js";
import { emitComponents } from "#src/dotnet/generate/emit.js";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

// The real thing end to end: the C# host built with a CommunityToolkit library, then used with no window.
const PROJECT = fileURLToPath(new URL("../../../dotnet-host/test-app/SettingsCardApp.csproj", import.meta.url));
const CHILD = fileURLToPath(new URL("../test-support/settings-card-child.ts", import.meta.url));
const LIBRARY = "CommunityToolkit.WinUI.Controls.SettingsControls";
const SDK_MAJOR = /^10\./mu;
const PACKAGE_REFERENCE = `Include="${LIBRARY}" Version="`;
const TEST_TIMEOUT_MILLISECONDS = 110_000;
const CHILD_TIMEOUT_MILLISECONDS = 30_000;

function findMissing() {
  try {
    createRequire(import.meta.url).resolve("node-api-dotnet/net10.0");
  } catch {
    return "node-api-dotnet is not installed";
  }

  let sdks: string;
  try {
    sdks = execFileSync("dotnet", ["--list-sdks"], {
      encoding: "utf8",
      windowsHide: true
    });
  } catch {
    return "no .NET SDK";
  }

  const hasSdk = SDK_MAJOR.test(sdks);
  if (!hasSdk) {
    return "no .NET 10 SDK";
  }

  const version = readFileSync(PROJECT, "utf8").split(PACKAGE_REFERENCE)[1]?.split("\"")[0] ?? "";
  const packages = process.env["NUGET_PACKAGES"] ?? join(homedir(), ".nuget", "packages");
  const hasPackage = existsSync(join(packages, LIBRARY.toLowerCase(), version));
  return hasPackage ? false : `${LIBRARY} is not in the NuGet cache`;
}

test("a real SettingsCard is generated, hosted without a window, and the process exits 0", {
  skip: findMissing(),
  timeout: TEST_TIMEOUT_MILLISECONDS
}, async context => {
  const folder = await mkdtemp(join(tmpdir(), "winui-svelte-dotnet-"));
  context.after(() => rm(folder, {
    recursive: true,
    force: true,
    maxRetries: 3
  }));
  const run = promisify(execFile);
  await run("dotnet", ["build", PROJECT, "--artifacts-path", folder, "--disable-build-servers"], {
    windowsHide: true
  });
  const output = join(folder, "bin", "SettingsCardApp", `debug_win-${process.arch}`);
  const hostPath = join(output, "WinuiSvelte.Host.dll");
  const assemblyPath = join(output, `${LIBRARY}.dll`);

  const description = await describeAssembly({
    hostPath,
    assemblyPath
  });
  const files = emitComponents({
    description,
    libraryPath: assemblyPath
  });
  assert.ok(files.some(({ name }) => name === "SettingsCard.svelte"));

  const { stdout, stderr } = await run(process.execPath, [CHILD, hostPath], {
    env: {
      ...process.env,
      WINUI_SVELTE_BACKGROUND: "1"
    },
    timeout: CHILD_TIMEOUT_MILLISECONDS,
    windowsHide: true
  });
  assert.equal(stdout, "controls SettingsCard,SettingsExpander\nevent\nchildren 1 width NaN max 400\nended\n", stderr);
});
