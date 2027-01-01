import { MADE_BY } from "./emit.ts";
import { openClosures } from "./runtime.ts";
import { isBun } from "#src/runtime/runtime-engine.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

const SAVES = 14;
// The newest code of a site and the four before it, which closures fall back on
const KEPT_VERSIONS = 5;
const SITE = "open>read";
const SHAPE = "0:count";

function collector() {
  setFlagsFromString("--expose-gc");
  const collect: unknown = runInNewContext("gc");
  assert.ok(typeof collect === "function");
  return () => {
    collect();
  };
}

// One evaluation of a module as the rewrite leaves it: `marker` stands for all its top-level values
function evaluate({ hot, version }: {
  hot: { readonly data: Record<string, unknown> };
  version: number;
}) {
  const marker = { version };
  const closures = openClosures({
    hot,
    file: "released.js",
    unswappable: []
  });
  closures.define({
    site: SITE,
    shape: SHAPE,
    factory: () => () => marker.version,
    declares: "read"
  });
  closures.lend({
    owner: "open",
    names: ["count"],
    shape: "",
    make: () => ({ count: marker.version })
  });
  closures.commit();
  return {
    reference: new WeakRef(marker),
    open: () => closures.arrow({
      site: SITE,
      shape: SHAPE,
      scope: {
        count: 0,
        [MADE_BY]: closures.version
      },
      self: undefined,
      name: "read",
      length: 0
    })
  };
}

test("the code of earlier saves is let go while a closure made by each of them lives on", { skip: isBun() && "Bun has no gc to call through V8" }, async () => {
  const hot = {
     data: {} 
  };
  const references: WeakRef<object>[] = [];
  const live: (() => unknown)[] = [];
  for (let iVersion = 1; iVersion <= SAVES; iVersion++) {
    const { reference, open } = evaluate({
      hot,
      version: iVersion
    });
    references.push(reference);
    live.push(open());
    assert.deepEqual(live.map(read => read()), live.map(() => iVersion));
  }

  const collect = collector();
  await new Promise(resolve => setImmediate(resolve));
  collect();
  const alive = references.filter(reference => reference.deref() !== undefined);
  assert.ok(alive.length <= KEPT_VERSIONS, `${alive.length} of ${SAVES} versions are alive`);
  assert.equal(live.length, SAVES);
});
