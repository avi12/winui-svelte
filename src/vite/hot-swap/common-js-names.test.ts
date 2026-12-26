import { followCommonJsNames, renewCommonJsNames, withCommonJsNames } from "./common-js-names.ts";
import { COMMON_JS_EXPORTS } from "#src/vite/dev/live/module-type.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function namespaceOf(exports: Record<string, unknown>) {
  return {
    default: exports,
    [COMMON_JS_EXPORTS]: exports,
    kept: exports["kept"]
  };
}

test("a name added to the exports, a constant that changed and a name that went are seen through the namespace the runner holds", () => {
  const exports: Record<string, unknown> = {
    kept: 1,
    gone: true
  };
  const held = followCommonJsNames({
    namespace: withCommonJsNames(namespaceOf(exports)),
    source: namespaceOf(exports)
  });
  assert.equal(held, held);
  exports["kept"] = 2;
  exports["added"] = "new";
  delete exports["gone"];
  renewCommonJsNames([exports]);
  const names: Record<string, unknown> = { ...held as object };
  assert.equal(names["kept"], 2);
  assert.equal(names["added"], "new");
  assert.equal("gone" in names, false);
  assert.equal(names["default"], exports);
});

test("the exports of another module leave a namespace as it is", () => {
  const exports: Record<string, unknown> = { kept: 1 };
  const held = followCommonJsNames({
    namespace: withCommonJsNames(namespaceOf(exports)),
    source: namespaceOf(exports)
  });
  renewCommonJsNames([{ kept: 9 }]);
  assert.equal((held as Record<string, unknown>)["kept"], 1);
});
