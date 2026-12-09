import { activationManifest } from "./manifest.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const APPX = `<Extensions>
  <Extension><InProcessServer><Path>A.dll</Path>
    <ActivatableClass ActivatableClassId="N.First" ThreadingModel="both" />
  </InProcessServer></Extension>
  <Extension><ProxyStub ClassId="1111"><Path>A.dll</Path>
    <Interface Name="N.IFirst" InterfaceId="2222" />
  </ProxyStub></Extension>
</Extensions>`;

test("classes and proxy stubs of one library share its file element", () => {
  const manifest = activationManifest(APPX);
  assert.equal(manifest.split("<file ").length, 2);
  assert.ok(manifest.includes(`<activatableClass name="N.First" threadingModel="both"`));
  assert.ok(manifest.includes(`<comClass clsid="{1111}"`));
  assert.ok(manifest.includes(`<comInterfaceExternalProxyStub name="N.IFirst" iid="{2222}" proxyStubClsid32="{1111}"/>`));
});

test("a manifest with no class is refused", () => {
  assert.throws(() => activationManifest("<Package/>"), /no activatable class/u);
});
