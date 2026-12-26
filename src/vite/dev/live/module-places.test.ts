import { createModulePlaces } from "./module-places.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";

// Which copy of a file Node loads once the package was installed elsewhere.

const CLASS = path.join("dist", "bindings", "Button.js");
const ADDED_CLASS = path.join("dist", "bindings", "Added.js");
const OTHER = path.join("dist", "other.js");
let parent = "";
let from = "";
let to = "";

function write(file: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, "");
}

beforeEach(() => {
  parent = mkdtempSync(path.join(tmpdir(), "winui-places-"));
  from = path.join(parent, "old", "node_modules", "winui-svelte");
  to = path.join(parent, "node_modules", "winui-svelte");
  for (const file of [path.join(from, CLASS), path.join(to, CLASS), path.join(to, ADDED_CLASS), path.join(to, OTHER)]) {
    write(file);
  }
});

afterEach(() => removeFolder(parent));

test("a class of the bindings stays the copy the thread holds, also once its folder is gone, and an added one is the new copy's", () => {
  const places = createModulePlaces(() => []);
  assert.equal(places.copyOf(path.join(from, CLASS)), path.join(from, CLASS));
  places.follow([
    {
      from,
      to
    }
  ]);
  assert.equal(places.copyOf(path.join(to, CLASS)), path.join(from, CLASS));
  assert.equal(places.copyOf(path.join(to, ADDED_CLASS)), path.join(to, ADDED_CLASS));
  assert.equal(places.copyOf(path.join(to, OTHER)), path.join(to, OTHER));
  rmSync(from, { recursive: true });
  assert.equal(places.copyOf(path.join(to, CLASS)), path.join(from, CLASS));
});

test("a file of a folder that is gone is where the package is now", () => {
  const places = createModulePlaces(() => []);
  assert.equal(places.placeNow(path.join(from, OTHER)), undefined);
  places.follow([
    {
      from,
      to
    }
  ]);
  assert.equal(places.placeNow(path.join(from, OTHER)), path.join(to, OTHER));
  assert.equal(places.placeNow(path.join(from, "dist", "nowhere.js")), undefined);
  assert.equal(places.placeNow(path.join(parent, "elsewhere.js")), undefined);
});

test("the projection stays the copy that loaded first", () => {
  const first = path.join(from, "node_modules", "@microsoft", "dynwinrt", "index.js");
  const second = path.join(to, "node_modules", "@microsoft", "dynwinrt", "index.js");
  write(first);
  write(second);
  const places = createModulePlaces(() => [first]);
  assert.equal(places.copyOf(second), first);
});
