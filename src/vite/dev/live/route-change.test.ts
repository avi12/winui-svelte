import { changeRouter, DOTNET_DEBOUNCE_MILLISECONDS } from "./route-change.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { mock, test } from "node:test";

function routerOver() {
  const assets: string[] = [];
  const builds: (readonly string[])[] = [];
  const later: string[] = [];
  const route = changeRouter({
    sendAsset: file => assets.push(file),
    rebuild: files => builds.push(files),
    later: file => later.push(file)
  });
  return {
    route,
    assets,
    builds,
    later
  };
}

test("an image is sent at once, not after the settle window", () => {
  const { route, assets, later } = routerOver();
  route("a/logo.png");
  assert.deepEqual(assets, [path.resolve("a/logo.png")]);
  assert.deepEqual(later, []);
});

test("saved C# files build once, after the 300 ms debounce", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { route, builds } = routerOver();
    route("a/One.cs");
    route("a/Two.cs");
    mock.timers.tick(DOTNET_DEBOUNCE_MILLISECONDS - 1);
    assert.equal(builds.length, 0);
    mock.timers.tick(1);
    assert.deepEqual(builds, [[path.resolve("a/One.cs"), path.resolve("a/Two.cs")]]);
    assert.equal(DOTNET_DEBOUNCE_MILLISECONDS, 300);
  } finally {
    mock.timers.reset();
  }
});

test("any other file waits for the shared window", () => {
  const { route, later } = routerOver();
  route("a/app.svelte");
  assert.deepEqual(later, ["a/app.svelte"]);
});
