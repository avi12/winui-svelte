import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// A .cs file saved under a running app with no visible window: the same process makes the control again.
const REPOSITORY = fileURLToPath(new URL("../../../", import.meta.url));
const HOST_PROJECT = path.join(REPOSITORY, "dotnet-host", "test-app", "SettingsCardApp.csproj");
const CHILD = fileURLToPath(new URL("../test-support/hot-swap-child.ts", import.meta.url));
const SDK_MAJOR = /^10\./mu;
const TEST_TIMEOUT_MILLISECONDS = 300_000;

function findMissing() {
  try {
    createRequire(import.meta.url).resolve("node-api-dotnet/net10.0");
    const sdks = execFileSync("dotnet", ["--list-sdks"], {
      encoding: "utf8",
      windowsHide: true
    });
    return SDK_MAJOR.test(sdks) ? false : "no .NET 10 SDK";
  } catch {
    return "no node-api-dotnet or .NET SDK";
  }
}

function controlSource(version: string) {
  return `namespace Swapped;

/// <summary>A control the test swaps while it runs.</summary>
public sealed partial class Greeting : Microsoft.UI.Xaml.Controls.ContentControl
{
    /// <summary>Prints the version the build holds.</summary>
    public Greeting()
    {
        System.Console.WriteLine("control ${version}");
        System.Console.Out.Flush();
    }
}
`;
}

const PROJECT = `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net10.0-windows10.0.19041.0</TargetFramework>
    <UseWinUI>true</UseWinUI>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Microsoft.WindowsAppSDK" Version="2.7.0" />
  </ItemGroup>
</Project>
`;

function component(library: string) {
  return `<script lang="ts">
  import "./boot.ts";
  import { TextBlock } from "winui-svelte/components";
  import { HostControl } from "winui-svelte/dotnet/host-control";

  console.log("app made");
</script>

<HostControl events={{}} library={${JSON.stringify(library)}} properties={{}} type="Swapped.Greeting">
  <TextBlock {@attach () => console.log("child made")} text="kept" />
</HostControl>
`;
}

test("a saved .cs file is applied in the running process, and the Svelte state stays", {
  skip: findMissing(),
  timeout: TEST_TIMEOUT_MILLISECONDS
}, async context => {
  mkdirSync(path.join(REPOSITORY, ".verify"), { recursive: true });
  const folder = mkdtempSync(path.join(REPOSITORY, ".verify", "hot-swap-"));
  const app = path.join(folder, "app");
  const controls = path.join(app, "controls");
  mkdirSync(controls, { recursive: true });
  const source = path.join(controls, "Greeting.cs");
  writeFileSync(source, controlSource("one"));
  writeFileSync(path.join(controls, "Controls.csproj"), PROJECT);
  const output = path.join(folder, "output");
  // Artifacts keep the repository's project folder clean.
  const artifacts = path.join(output, "artifacts");
  const builds = [
    [HOST_PROJECT, "--artifacts-path", artifacts],
    [path.join(controls, "Controls.csproj"), `-p:OutDir=${path.join(output, "library")}${path.sep}`]
  ];
  for (const parameters of builds) {
    const build = spawnSync("dotnet", ["build", ...parameters, "--disable-build-servers"], {
      encoding: "utf8",
      windowsHide: true
    });
    const report = `${parameters[0]} did not build:
${build.stdout}${build.stderr}`;
    assert.equal(build.status, 0, report);
  }

  const host = path.join(artifacts, "bin", "SettingsCardApp", `debug_win-${process.arch}`);
  const loaded = JSON.stringify({
    hostAssembly: path.join(host, "WinuiSvelte.Host.dll"),
    resourcePriPath: path.join(host, "WinuiSvelte.Host.pri")
  });
  const boot = `import { loadDotnet } from "winui-svelte/dotnet";

await loadDotnet(${loaded});
`;
  writeFileSync(path.join(app, "boot.ts"), boot);
  writeFileSync(path.join(app, "App.svelte"), component(path.join(output, "library", "Controls.dll")));
  const child = spawn(process.execPath, [CHILD, app], {
    env: {
      ...process.env,
      WINUI_SVELTE_BACKGROUND: "1"
    },
    windowsHide: true
  });
  context.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }

    rmSync(folder, {
      recursive: true,
      force: true,
      maxRetries: 5
    });
  });
  let printed = "";
  child.stdout.on("data", chunk => printed += String(chunk));
  child.stderr.on("data", chunk => printed += String(chunk));
  async function printedLine(line: string) {
    while (!printed.includes(line)) {
      assert.equal(child.exitCode, null, printed);
      await Promise.race([once(child.stdout, "data"), once(child.stderr, "data"), once(child, "exit")]);
    }
  }

  await printedLine("child made");
  writeFileSync(source, controlSource("two"));
  await printedLine("its controls are made again");
  await printedLine("control two");
  assert.equal(printed.split("app made").length, 2, printed);
  assert.equal(printed.split("child made").length, 2, printed);
});
