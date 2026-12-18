import { DEV_ENTRIES_ENV } from "#src/dev/attach/dev-variables.js";
import { onDevSwap } from "#src/dev/runtime/swap-report.js";
import type { DevSwapReport } from "#src/dev/runtime/swap-report.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { attachExtension } from "./attach.ts";
import { planSwap } from "./plan.ts";

const SETTLE_MILLISECONDS = 900;

function wait() {
  return new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
}

const manifest = JSON.stringify({
  background: {
     service_worker: "sw.js" 
  },
  content_scripts: [{ js: ["declared.js"] }]
});

function installed() {
  const root = mkdtempSync(path.join(tmpdir(), "winui-extension-swap-"));
  const installDir = path.join(root, "install");
  mkdirSync(installDir);
  writeFileSync(path.join(installDir, "manifest.json"), manifest);
  return {
    root,
    installDir
  };
}

test("logic files swap; the manifest, the service worker and declared content scripts reload", async () => {
  const { root, installDir } = installed();
  const plan = (changed: string[]) => planSwap({
    changed,
    installDir,
    shellFiles: ["shell-helper.js"]
  });
  assert.deepEqual(await plan(["logic.js", "content/live.js"]), {
    kind: "swap",
    files: ["logic.js", "content/live.js"]
  });
  assert.match((await plan(["manifest.json", "logic.js"])).kind === "reload" ? "reload" : "", /reload/u);
  const worker = await plan(["sw.js"]);
  assert.equal(worker.kind === "reload" && /cannot be replaced without a reload/u.test(worker.reason), true);
  const helper = await plan(["shell-helper.js"]);
  assert.equal(helper.kind, "reload");
  const declared = await plan(["declared.js"]);
  assert.equal(declared.kind === "reload" && /declares/u.test(declared.reason), true);
  rmSync(root, { recursive: true });
});

test("with requestSwap a logic change is swapped and reported, no reload", async () => {
  process.env[DEV_ENTRIES_ENV] = "{}";
  const { root, installDir } = installed();
  const buildDir = path.join(root, "build");
  mkdirSync(buildDir);
  writeFileSync(path.join(buildDir, "manifest.json"), manifest);
  writeFileSync(path.join(buildDir, "sw.js"), "shell");
  writeFileSync(path.join(buildDir, "logic.js"), "one");
  let reloads = 0;
  const swaps: (readonly string[])[] = [];
  const lines: string[] = [];
  const reports: DevSwapReport[] = [];
  const stop = onDevSwap(report => reports.push(report));
  const handle = await attachExtension({
    buildDir,
    installDir,
    requestReload() {
      reloads += 1;
      return Promise.resolve();
    },
    requestSwap({ files }) {
      swaps.push(files);
      return Promise.resolve({
        modules: [
          {
            name: "logic",
            outcome: "swapped",
            rebuilt: ["socket"]
          }
        ],
        contentScripts: [],
        problems: []
      });
    },
    log: line => lines.push(line)
  });

  writeFileSync(path.join(buildDir, "logic.js"), "two");
  await wait();
  assert.deepEqual(swaps, [["logic.js"]]);
  assert.equal(reloads, 0);
  assert.match(lines.join("\n"), /page script logic swapped, rebuilt socket; extension swapped live \(1 copied\)/u);
  assert.equal(reports[0]?.extension?.isReloaded, false);

  writeFileSync(path.join(buildDir, "sw.js"), "shell two");
  await wait();
  assert.equal(reloads, 1);
  assert.equal(swaps.length, 1);
  assert.match(lines.join("\n"), /not swapped: extension \(sw\.js is the service worker's; MV3 service worker code cannot be replaced without a reload\)/u);

  handle.close();
  stop();
  delete process.env[DEV_ENTRIES_ENV];
  rmSync(root, { recursive: true });
});

test("a module that threw is a rollback, and the swap is not reported as done", async () => {
  process.env[DEV_ENTRIES_ENV] = "{}";
  const { root, installDir } = installed();
  const buildDir = path.join(root, "build");
  mkdirSync(buildDir);
  writeFileSync(path.join(buildDir, "manifest.json"), manifest);
  writeFileSync(path.join(buildDir, "logic.js"), "one");
  const lines: string[] = [];
  const handle = await attachExtension({
    buildDir,
    installDir,
    requestReload: () => Promise.reject(new Error("never called")),
    requestSwap: () => Promise.resolve({
      modules: [
        {
          name: "logic",
          outcome: "rolled-back",
          rebuilt: [],
          error: "boom"
        }
      ],
      contentScripts: [],
      problems: []
    }),
    log: line => lines.push(line)
  });
  writeFileSync(path.join(buildDir, "logic.js"), "two");
  await wait();
  assert.match(lines.join("\n"), /logic did not swap: boom/u);
  handle.close();
  delete process.env[DEV_ENTRIES_ENV];
  rmSync(root, { recursive: true });
});
