import { UiaControlType } from "#src/automation/index.js";
import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import { act } from "./uia.ts";
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { z } from "zod";

// Custom layouts and automation peers end to end: the C# host built, a window off screen, read
// through UI Automation, then a layout edited on disk and hot swapped.
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FIXTURES = fileURLToPath(new URL("custom/", import.meta.url));
const PROJECT = path.join(ROOT, "dotnet-host", "test-app", "SettingsCardApp.csproj");
const TEST_TIMEOUT_MILLISECONDS = 300_000;
const REPORT_TIMEOUT_MILLISECONDS = 60_000;

const reportSchema = z.object({
  kind: z.string(),
  hwnd: z.string().optional(),
  count: z.number().optional(),
  made: z.number().optional(),
  places: z.array(z.array(z.number())).optional()
});

function hasDotnetSdk() {
  try {
    return /^10\./mu.test(
             execFileSync("dotnet", ["--list-sdks"], {
      encoding: "utf8",
      windowsHide: true
    })
           );
  } catch {
    return false;
  }
}

test("Svelte layouts and automation peers work in a window, and a layout edit hot swaps", {
  skip: !hasDotnetSdk(),
  timeout: TEST_TIMEOUT_MILLISECONDS
}, async context => {
  const parent = path.join(ROOT, ".verify");
  await mkdir(parent, { recursive: true });
  const folder = await mkdtemp(path.join(parent, "custom-"));
  // The window's process holds the folder, so it ends before the folder goes.
  const running: { end?(): Promise<unknown> } = {};
  context.after(async () => {
    await running.end?.();
    await rm(folder, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 500
    });
  });
  const build = path.join(folder, "dotnet");
  await promisify(execFile)("dotnet", ["build", PROJECT, "--artifacts-path", build, "--disable-build-servers"], {
    windowsHide: true
  });
  const app = path.join(folder, "app");
  await mkdir(app);
  for (const file of ["CustomApp.svelte", "layouts.ts", "custom-main.ts"]) {
    await copyFile(path.join(FIXTURES, file), path.join(app, file));
  }

  const hostAssembly = path.join(build, "bin", "SettingsCardApp", `debug_win-${process.arch}`, "WinuiSvelte.Host.dll");
  const child = spawn(process.execPath, [path.join(FIXTURES, "custom-child.ts"), hostAssembly, app.replaceAll("\\", "/")], {
    env: backgroundEnvironment(),
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  const exited = new Promise(resolve => child.once("exit", resolve));
  running.end = async () => {
    child.kill();
    await exited;
  };
  let errors = "";
  child.stderr.on("data", chunk => errors += String(chunk));
  const reports: z.infer<typeof reportSchema>[] = [];
  createInterface({ input: child.stdout }).on("line", line => {
    if (line.startsWith("{")) {
      reports.push(reportSchema.parse(JSON.parse(line)));
    }
  });
  async function until(isWanted: (report: z.infer<typeof reportSchema>) => boolean) {
    const deadline = Date.now() + REPORT_TIMEOUT_MILLISECONDS;
    for (;;) {
      const found = reports.find(isWanted);
      if (found) {
        return found;
      }

      assert.ok(Date.now() < deadline && child.exitCode === null, `no report; ${errors}`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  const { hwnd = "" } = await until(({ kind }) => kind === "window");
  const arranged = await until(({ kind }) => kind === "arranged");
  assert.deepEqual(arranged.places, [[0, 0, 30, 10], [20, 20, 30, 10]]);
  const virtual = await until(({ kind, made = 0 }) => kind === "virtual" && made > 0);
  assert.equal(virtual.count, 1000);
  assert.ok((virtual.made ?? 0) < 100, `made ${virtual.made}`);

  const { stdout } = await promisify(execFile)(process.execPath, [path.join(FIXTURES, "custom-uia.ts"), hwnd], {
    timeout: REPORT_TIMEOUT_MILLISECONDS,
    windowsHide: true
  });
  const seen: unknown = JSON.parse(stdout);
  assert.deepEqual(seen, {
    name: "Volume",
    controlType: UiaControlType.slider,
    value: "40"
  });

  const target = {
    pid: child.pid ?? 0,
    id: "volume"
  };
  act({
    ...target,
    action: "invoke"
  });
  await until(({ kind }) => kind === "invoked");
  const changed = act({
    ...target,
    action: "set-value",
    value: "70"
  });
  assert.equal(changed.value, "70");

  reports.length = 0;
  const layouts = path.join(app, "layouts.ts");
  const source = await readFile(layouts, "utf8");
  await writeFile(layouts, source.replace("STEP = 20", "STEP = 35"));
  const swapped = await until(({ kind }) => kind === "arranged");
  assert.deepEqual(swapped.places?.[1], [35, 35, 30, 10]);
  assert.equal(child.exitCode, null);
});
