import { catchUp, takeStamps } from "./file-stamps.ts";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { appendFileSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

function watched() {
  const root = mkdtempSync(path.join(tmpdir(), "winui-stamps-"));
  const graphFile = path.join(root, "part.ts");
  writeFileSync(graphFile, "export const a = 1;\n");
  writeFileSync(path.join(root, "winui.config.ts"), "export default {};\n");
  const watcher = new EventEmitter();
  const told: string[] = [];
  watcher.on("all", (event: string, file: string) => told.push(`${event} ${path.basename(file)}`));
  return {
    root,
    graphFile,
    watcher,
    told,
    stamps: takeStamps({
      root,
      files: [graphFile]
    })
  };
}

test("the stamps hold the config file and the graph files", () => {
  const { root, stamps } = watched();
  try {
    assert.deepEqual(Object.keys(stamps).map(file => path.basename(file)).toSorted((first, second) => first.localeCompare(second)), ["part.ts", "winui.config.ts"]);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});

test("a file written, or removed, before the watcher is ready is told of when it is, once", () => {
  const { root, graphFile, watcher, told, stamps } = watched();
  try {
    catchUp({
      watcher,
      stamps
    });
    assert.deepEqual(told, []);
    appendFileSync(path.join(root, "winui.config.ts"), "\n");
    unlinkSync(graphFile);
    watcher.emit("ready");
    watcher.emit("ready");
    assert.deepEqual(Array.from<string>(told).toSorted((first, second) => first.localeCompare(second)), ["change winui.config.ts", "unlink part.ts"]);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});

test("a file written before the server took over is told of at once, and not again at ready", () => {
  const { root, graphFile, watcher, told, stamps } = watched();
  try {
    appendFileSync(graphFile, "export const b = 2;\n");
    catchUp({
      watcher,
      stamps
    });
    watcher.emit("ready");
    assert.deepEqual(told, ["change part.ts"]);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
