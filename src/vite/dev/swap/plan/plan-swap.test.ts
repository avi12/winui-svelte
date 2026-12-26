import { SwapRestartReason } from "#src/vite/dev/swap/state/swap-result.js";
import { applyPlan, pendingLine } from "./apply-plan.ts";
import type { SwapShell } from "./apply-plan.ts";
import { planSwap } from "./plan-swap.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";

const root = path.resolve("app");
const graph = {
  manifestFolder: root,
  isModule: (file: string) => file.endsWith(".svelte") || file.endsWith(".ts") || file.endsWith("Imported.xaml"),
  isOwnContract: (file: string) => file.includes(`${path.sep}protocol${path.sep}`)
};
const inRoot = (name: string) => path.join(root, name);

const table: readonly (readonly [string, string, Partial<ReturnType<typeof planSwap>>])[] = [
  ["a component", "App.svelte", { modules: [inRoot("App.svelte")] }],
  ["an image", "logo.png", { assets: [inRoot("logo.png")] }],
  ["a C# file", "Host.cs", { dotnet: [inRoot("Host.cs")] }],
  ["the manifest", "package.json", { restart: [SwapRestartReason.DEPENDENCY] }],
  ["a lockfile", "bun.lock", { restart: [SwapRestartReason.DEPENDENCY] }],
  ["a native addon", "native.node", { restart: [SwapRestartReason.NATIVE_ADDON] }],
  ["a XAML file no module imports", "Theme.xaml", { restart: [SwapRestartReason.UNTRACKED_XAML] }],
  ["a XAML file a module imports", "Imported.xaml", { modules: [inRoot("Imported.xaml")] }],
  ["a resource source", "Resources.resw", { restart: [SwapRestartReason.RESOURCE_SOURCE] }],
  ["a compiled resource file", "app.pri", { resources: [inRoot("app.pri")] }],
  ["the package's host schema", path.join("protocol", "contract.json"), { restart: [SwapRestartReason.HOST_SCHEMA] }],
  ["a file of the app that is named like the host schema", "contract.json", {}]
];

for (const [name, file, expected] of table) {
  test(`planSwap: ${name}`, () => {
    const plan = planSwap({
      changes: [inRoot(file)],
      graph
    });
    assert.deepEqual(plan, {
      modules: [],
      assets: [],
      dotnet: [],
      resources: [],
      restart: [],
      ...expected
    });
  });
}

test("planSwap: a package.json in a subfolder is no dependency change", () => {
  const plan = planSwap({
    changes: [inRoot("sub/package.json")],
    graph
  });
  assert.deepEqual(plan.restart, []);
});

function shellOf(calls: string[]) {
  const shell: SwapShell = {
    report: () => calls.push("report"),
    sendResource: file => calls.push(`resource:${path.basename(file)}`),
    requestServer: reason => calls.push(`requestServer:${reason}`),
    sendAsset: file => calls.push(`asset:${path.basename(file)}`),
    noteRestart: reason => calls.push(`note:${reason}`),
    loadRebuilder() {
      calls.push("load");
      return Promise.resolve(files => calls.push(`rebuild:${files.length}`));
    }
  };
  return shell;
}

test("applyPlan: a reason that cannot swap is noted and nothing restarts", async () => {
  for (const reason of [SwapRestartReason.NATIVE_ADDON, SwapRestartReason.HOST_SCHEMA, SwapRestartReason.RESOURCE_SOURCE, SwapRestartReason.UNTRACKED_XAML]) {
    const calls: string[] = [];
    await applyPlan({
      plan: {
        modules: [],
        assets: [],
        dotnet: [],
        resources: [],
        restart: [reason]
      },
      shell: shellOf(calls)
    });
    assert.deepEqual(calls, ["report", `note:${reason}`]);
  }
});

test("applyPlan: a dependency restarts only the module server, in place", async () => {
  const calls: string[] = [];
  await applyPlan({
    plan: {
      modules: [],
      assets: [inRoot("a.png")],
      dotnet: [],
      resources: [],
      restart: [SwapRestartReason.DEPENDENCY]
    },
    shell: shellOf(calls)
  });
  assert.deepEqual(calls, ["report", "note:dependency", "requestServer:dependency", "asset:a.png"]);
});

test("applyPlan: the C# rebuild code loads only when a .cs file changed", async () => {
  const calls: string[] = [];
  const empty = {
    modules: [],
    assets: [],
    dotnet: [],
    resources: [],
    restart: []
  };
  await applyPlan({
    plan: empty,
    shell: shellOf(calls)
  });
  assert.deepEqual(calls, []);
  await applyPlan({
    plan: {
      ...empty,
      dotnet: [inRoot("A.cs"), inRoot("B.cs")]
    },
    shell: shellOf(calls)
  });
  assert.deepEqual(calls, ["load", "rebuild:2"]);
});

test("applyPlan: a saved .pri goes to the readers that opened it, and no restart is noted", async () => {
  const calls: string[] = [];
  await applyPlan({
    plan: {
      modules: [],
      assets: [],
      dotnet: [],
      resources: [inRoot("app.pri")],
      restart: []
    },
    shell: shellOf(calls)
  });
  assert.deepEqual(calls, ["report", "resource:app.pri"]);
});

test("pendingLine: each pending change says what waits and why, never to reload the app", () => {
  const expectations = [
    [SwapRestartReason.NATIVE_ADDON, /locked and in use.*loads when the app starts again/u],
    [SwapRestartReason.HOST_SCHEMA, /agree on one schema when they start.*old one until the app starts again/u],
    [SwapRestartReason.RESOURCE_SOURCE, /only from the \.pri that makepri builds.*build the \.pri again/u],
    [SwapRestartReason.UNTRACKED_XAML, /no module imports.*import it with \?raw/u]
  ] as const;
  for (const [reason, pattern] of expectations) {
    const line = pendingLine(reason);
    assert.match(line, pattern);
    assert.doesNotMatch(line, /reloaded/u);
  }
});
