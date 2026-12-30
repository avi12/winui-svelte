import { createStamps, stampOf } from "./file-stamps.ts";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";

const LOOK_MILLISECONDS = 500;
const BLIND_MILLISECONDS = 30_000;
const DELIVERY_LIMIT_MILLISECONDS = 15_000;

function app(context: TestContext) {
  const root = mkdtempSync(path.join(tmpdir(), "winui-stamps-"));
  context.after(() => rmSync(root, {
    recursive: true,
    force: true
  }));
  const graphFile = path.join(root, "part.ts");
  const configFile = path.join(root, "winui.config.ts");
  writeFileSync(graphFile, "export const a = 1;\n");
  writeFileSync(configFile, "export default {};\n");
  return {
    root,
    graphFile,
    configFile
  };
}

// A generation's watcher that is silent about every file, and whose `ready` came long ago and said nothing
function silentGeneration({ inherited }: { readonly inherited?: Readonly<Record<string, string>> | undefined } = {}) {
  const watcher = new EventEmitter();
  const told: string[] = [];
  watcher.on("all", (event: string, file: string) => told.push(`${event} ${path.basename(file)}`));
  const stamps = createStamps({ inherited });
  return {
    stamps,
    watcher,
    told
  };
}

test("the stamps hold the config file and the graph files", context => {
  const { root, graphFile } = app(context);
  const stamps = createStamps().take({
    root,
    files: [graphFile]
  });
  assert.deepEqual(Object.keys(stamps).map(file => path.basename(file)).toSorted((first, second) => first.localeCompare(second)), ["part.ts", "winui.config.ts"]);
});

test("a file written before the server took over is told of at once, and not again", context => {
  context.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const { root, graphFile } = app(context);
  const inherited = createStamps().take({
    root,
    files: [graphFile]
  });
  appendFileSync(graphFile, "export const b = 2;\n");
  const { stamps, watcher, told } = silentGeneration({ inherited });
  stamps.watch(watcher);
  watcher.emit("ready");
  context.mock.timers.tick(LOOK_MILLISECONDS * 4);
  assert.deepEqual(told, ["change part.ts"]);
});

test("a file removed while the watcher is blind is told of as removed", context => {
  context.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const { root, graphFile } = app(context);
  const { stamps, watcher, told } = silentGeneration({
    inherited: createStamps().take({
      root,
      files: [graphFile]
    })
  });
  stamps.watch(watcher);
  unlinkSync(graphFile);
  context.mock.timers.tick(LOOK_MILLISECONDS);
  assert.deepEqual(told, ["unlink part.ts"]);
});

test("a write the watcher never tells of, with ready already emitted, is found by looking", context => {
  context.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const { root, graphFile, configFile } = app(context);
  const { stamps, watcher, told } = silentGeneration({
    inherited: createStamps().take({
      root,
      files: [graphFile]
    })
  });
  stamps.watch(watcher);
  context.mock.timers.tick(LOOK_MILLISECONDS * 2);
  assert.deepEqual(told, []);
  appendFileSync(configFile, "\n");
  context.mock.timers.tick(LOOK_MILLISECONDS);
  assert.deepEqual(told, ["change winui.config.ts"]);
});

test("a write told of by nobody survives two replacements in a row, with no module requested between them", context => {
  context.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const { root, graphFile, configFile } = app(context);
  const first = createStamps();
  const handedFirst = first.take({
    root,
    files: [graphFile]
  });
  // The second generation has loaded nothing yet when its own successor is asked for the stamps
  const second = silentGeneration({ inherited: handedFirst });
  second.stamps.watch(second.watcher);
  appendFileSync(configFile, "\n");
  const handedSecond = second.stamps.take({
    root,
    files: []
  });
  const third = silentGeneration({ inherited: handedSecond });
  third.stamps.watch(third.watcher);
  assert.deepEqual(third.told, ["change winui.config.ts"]);
});

test("a file written after it was loaded and before the server was replaced is told of by the next one", context => {
  context.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const { root, graphFile } = app(context);
  const first = createStamps();
  first.noteLoaded(graphFile);
  appendFileSync(graphFile, "export const b = 2;\n");
  first.noteLoaded(graphFile);
  const second = silentGeneration({
    inherited: first.take({
      root,
      files: []
    })
  });
  second.stamps.watch(second.watcher);
  assert.deepEqual(second.told, ["change part.ts"]);
});

test("a write the watcher did tell of is not told of again", context => {
  context.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const { root, graphFile } = app(context);
  const { stamps, watcher, told } = silentGeneration({
    inherited: createStamps().take({
      root,
      files: [graphFile]
    })
  });
  stamps.watch(watcher);
  appendFileSync(graphFile, "export const b = 2;\n");
  watcher.emit("change", graphFile);
  context.mock.timers.tick(LOOK_MILLISECONDS * 4);
  assert.deepEqual(told, []);
});

test("the looking stops after the blind time, and when told to", context => {
  context.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const { root, graphFile, configFile } = app(context);
  const inherited = createStamps().take({
    root,
    files: [graphFile]
  });
  const late = silentGeneration({ inherited });
  late.stamps.watch(late.watcher);
  context.mock.timers.tick(BLIND_MILLISECONDS + LOOK_MILLISECONDS);
  appendFileSync(configFile, "\n");
  context.mock.timers.tick(LOOK_MILLISECONDS * 4);
  assert.deepEqual(late.told, []);
  const closed = silentGeneration({
    inherited: createStamps().take({
      root,
      files: [graphFile]
    })
  });
  closed.stamps.watch(closed.watcher);
  closed.stamps.stop();
  appendFileSync(graphFile, "export const c = 3;\n");
  context.mock.timers.tick(LOOK_MILLISECONDS * 4);
  assert.deepEqual(closed.told, []);
});

test("a file a package manager writes again under node_modules is not told of as a save", context => {
  context.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const { root } = app(context);
  const installedFolder = path.join(root, "node_modules", "package");
  mkdirSync(installedFolder, { recursive: true });
  const installedFile = path.join(installedFolder, "index.js");
  writeFileSync(installedFile, "export const a = 1;\n");
  const { stamps, watcher, told } = silentGeneration({
    inherited: createStamps().take({
      root,
      files: [installedFile]
    })
  });
  stamps.watch(watcher);
  appendFileSync(installedFile, "export const b = 2;\n");
  context.mock.timers.tick(LOOK_MILLISECONDS * 4);
  assert.deepEqual(told, []);
});

// A generation whose watcher told of a write, replaced before the update of it was delivered to the runners
function replacedBeforeDelivery(context: TestContext) {
  context.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const { root, graphFile, configFile } = app(context);
  const { stamps, watcher } = silentGeneration({
    inherited: createStamps().take({
      root,
      files: [graphFile]
    })
  });
  stamps.watch(watcher);
  appendFileSync(graphFile, "export const b = 2;\n");
  watcher.emit("change", graphFile);
  return {
    root,
    graphFile,
    configFile,
    stamps,
    handedOver: () => stamps.take({
      root,
      files: [graphFile]
    })
  };
}

test("a write whose update was not delivered before the server was replaced is told of again by the next one", context => {
  const { graphFile, handedOver } = replacedBeforeDelivery(context);
  const next = silentGeneration({ inherited: handedOver() });
  next.stamps.watch(next.watcher);
  assert.deepEqual(next.told, [`change ${path.basename(graphFile)}`]);
});

test("a write whose update was delivered is not told of again by the next server", context => {
  const { graphFile, stamps, handedOver } = replacedBeforeDelivery(context);
  stamps.delivered({
    file: graphFile,
    stamp: stampOf(graphFile)
  });
  const next = silentGeneration({ inherited: handedOver() });
  next.stamps.watch(next.watcher);
  assert.deepEqual(next.told, []);
});

test("a write nobody reported delivered counts as delivered after a while", context => {
  const { handedOver } = replacedBeforeDelivery(context);
  context.mock.timers.tick(DELIVERY_LIMIT_MILLISECONDS);
  const next = silentGeneration({ inherited: handedOver() });
  next.stamps.watch(next.watcher);
  assert.deepEqual(next.told, []);
});

test("a write of the config file is handed over at once, since the replacement it asks for is its delivery", context => {
  context.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const { root, graphFile, configFile } = app(context);
  const { stamps, watcher } = silentGeneration({
    inherited: createStamps().take({
      root,
      files: [graphFile]
    })
  });
  stamps.watch(watcher);
  appendFileSync(configFile, "\n");
  watcher.emit("change", configFile);
  const next = silentGeneration({
    inherited: stamps.take({
      root,
      files: [graphFile]
    })
  });
  next.stamps.watch(next.watcher);
  assert.deepEqual(next.told, []);
});

test("a manifest write that asked for the replacement is handed over as it was seen, so one made while the next server starts is told of", context => {
  context.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const { root, graphFile } = app(context);
  const manifest = path.join(root, "package.json");
  writeFileSync(manifest, "{}\n");
  const { stamps, watcher } = silentGeneration({
    inherited: createStamps().take({
      root,
      files: [graphFile]
    })
  });
  stamps.watch(watcher);
  appendFileSync(manifest, "\n");
  watcher.emit("change", manifest);
  appendFileSync(manifest, "\n");
  const next = silentGeneration({
    inherited: stamps.take({
      root,
      files: [graphFile]
    })
  });
  next.stamps.watch(next.watcher);
  assert.deepEqual(next.told, ["change package.json"]);
});
