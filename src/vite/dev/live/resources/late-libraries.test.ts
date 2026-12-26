import { assemblyToLoad, keepLateBuild, rebuildLine } from "./late-libraries.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a build no loaded library took is the one the first load of that file name gets", () => {
  assert.equal(assemblyToLoad("C:/app/bin/Cards.dll"), "C:/app/bin/Cards.dll");
  keepLateBuild("C:/temp/build-1/Cards.dll");
  assert.equal(assemblyToLoad("C:/app/bin/cards.dll"), "C:/temp/build-1/Cards.dll");
  keepLateBuild("C:/temp/build-2/Cards.dll");
  assert.equal(assemblyToLoad("C:/app/bin/Cards.dll"), "C:/temp/build-2/Cards.dll");
  assert.equal(assemblyToLoad("C:/app/bin/Other.dll"), "C:/app/bin/Other.dll");
});

test("rebuildLine says what happened to the build and never to restart the app", () => {
  const replaced = rebuildLine({
    file: "Cards.dll",
    isReplaced: true
  });
  assert.match(replaced, /controls are made again/u);
  const kept = rebuildLine({
    file: "Cards.dll",
    isReplaced: false
  });
  assert.match(kept, /build is kept and the library loads from it the first time the app uses it/u);
  assert.doesNotMatch(kept, /restart/u);
});
