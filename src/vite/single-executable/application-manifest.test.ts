import { manifestResource } from "./application-manifest.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a manifest that declares Windows 10 becomes resource 1 of type 24", () => {
  const data = Buffer.from(`<assembly><supportedOS Id="{8E0F7A12-BFB3-4FE8-B9A5-48FD50A15A9A}"/></assembly>`);
  assert.deepEqual(manifestResource(data), {
    type: 24n,
    name: 1n,
    language: 1033,
    data
  });
});

test("a manifest under which Node would refuse to start is refused", () => {
  assert.throws(() => manifestResource(Buffer.from("<assembly/>")), /must hold <supportedOS/u);
});
