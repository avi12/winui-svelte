import { definePart } from "./define-part.ts";
import { wiringSignature } from "./wiring-signature.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.__WINUI_DEV__ = true;

// The signature of a part whose `start` has this text once the hot swap rewrote it
function signatureOf({ text, uses = [] }: {
  readonly text: string;
  readonly uses?: readonly string[];
}) {
  return wiringSignature(
    definePart({
      name: "part",
      uses,
      start: Object.assign(() => undefined, { toString: () => text })
    })
  );
}

test("the signature ignores the names the swap makes up and sees every other edit", () => {
  const base = signatureOf({ text: "start() { __vite_ssr_import_0__.open({ site: \"f:1\" }); }" });
  assert.equal(signatureOf({ text: "start() { __vite_ssr_import_7__.open({ site: \"f:99\" }); }" }), base);
  assert.notEqual(signatureOf({ text: "start() { __vite_ssr_import_0__.close({ site: \"f:1\" }); }" }), base);
  assert.notEqual(
    signatureOf({
      text: "start() { __vite_ssr_import_0__.open({ site: \"f:1\" }); }",
      uses: ["other"]
    }), base
  );
});

test("imports that trade places inside start are an edit, though their numbers only moved", () => {
  const before = "start() { __vite_ssr_import_0__.default(); __vite_ssr_import_1__.default(); __vite_ssr_import_0__.default(); }";
  const shifted = "start() { __vite_ssr_import_3__.default(); __vite_ssr_import_4__.default(); __vite_ssr_import_3__.default(); }";
  const traded = "start() { __vite_ssr_import_0__.default(); __vite_ssr_import_1__.default(); __vite_ssr_import_1__.default(); }";
  assert.equal(signatureOf({ text: shifted }), signatureOf({ text: before }));
  assert.notEqual(signatureOf({ text: traded }), signatureOf({ text: before }));
});
