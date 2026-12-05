import { appxManifest } from "./manifest.ts";
import { ExtensionKind, type ManifestOptions, PackageArchitecture, PackageLayout } from "./options.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const OPTIONS: ManifestOptions = {
  identity: {
    name: "WinuiSvelte.ManifestTest",
    publisher: 'CN=A & B, O="C"',
    version: "1.2.3.4"
  },
  displayName: "<Tom's> app",
  publisherDisplayName: "A & B",
  executableName: "app.exe",
  architecture: PackageArchitecture.X64,
  layout: PackageLayout.SPARSE
};

test("values are escaped and a sparse package allows external content", () => {
  const manifest = appxManifest(OPTIONS);
  assert.ok(manifest.includes('Publisher="CN=A &amp; B, O=&quot;C&quot;"'), manifest);
  assert.ok(manifest.includes("<DisplayName>&lt;Tom&apos;s&gt; app</DisplayName>"), manifest);
  assert.ok(manifest.includes("<uap10:AllowExternalContent>true<"), manifest);
});

test("a full package has no external content, and extensions are written", () => {
  const manifest = appxManifest({
    ...OPTIONS,
    layout: PackageLayout.FULL,
    parameters: 'main.js "x"',
    extensions: [{
      kind: ExtensionKind.PROTOCOL,
      name: "tom-app"
    }]
  });
  assert.ok(!manifest.includes("AllowExternalContent"), manifest);
  assert.ok(manifest.includes('uap10:Parameters="main.js &quot;x&quot;"'), manifest);
  assert.ok(manifest.includes('<uap:Protocol Name="tom-app">'), manifest);
});

test("a value XML cannot carry or a path for an executable is refused", () => {
  assert.throws(() => appxManifest({
    ...OPTIONS,
    displayName: "a\u0001"
  }));
  assert.throws(() => appxManifest({
    ...OPTIONS,
    executableName: "..\\app.exe"
  }));
});
