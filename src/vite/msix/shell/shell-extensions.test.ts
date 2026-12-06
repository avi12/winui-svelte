import { appxManifest } from "#src/vite/msix/manifest.js";
import { ExtensionKind, type ManifestOptions, manifestSchema, PackageArchitecture, PackageLayout, WidgetSize } from "#src/vite/msix/options.js";
import { shellServerConfig } from "#src/vite/msix/shell-server.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const WIDGET_ID = "6f1c2a8e-6a1d-4b5e-9a57-3b9a2f0c7d21";
const PREVIEW_ID = "6f1c2a8e-6a1d-4b5e-9a57-3b9a2f0c7d22";
const THUMBNAIL_ID = "6f1c2a8e-6a1d-4b5e-9a57-3b9a2f0c7d23";

const WIDGET = {
  kind: ExtensionKind.WIDGET_PROVIDER,
  id: WIDGET_ID,
  definitions: [{
    id: "Clock",
    displayName: "A & B",
    description: "Time",
    sizes: [WidgetSize.SMALL, WidgetSize.LARGE],
    allowsMultiple: false,
    icon: "art/clock.png"
  }]
};
const PREVIEW = {
  kind: ExtensionKind.PREVIEW_HANDLER,
  id: PREVIEW_ID,
  fileTypes: [".abc"]
};
const THUMBNAIL = {
  kind: ExtensionKind.THUMBNAIL_HANDLER,
  id: THUMBNAIL_ID,
  fileTypes: [".abc"]
};
const OPTIONS: ManifestOptions = {
  identity: {
    name: "WinuiSvelte.ShellTest",
    publisher: "CN=Test",
    version: "1.0.0.0"
  },
  displayName: "App",
  publisherDisplayName: "Test",
  executableName: "app.exe",
  architecture: PackageArchitecture.X64,
  layout: PackageLayout.SPARSE
};

test("a widget provider is an app extension with its class, assets and proxy", () => {
  const manifest = appxManifest({
    ...OPTIONS,
    extensions: [WIDGET]
  });
  for (const expected of [
    'Name="com.microsoft.windows.widgets"',
    'PublicFolder="Public"',
    `<CreateInstance ClassId="${WIDGET_ID}" />`,
    `<com:Class Id="${WIDGET_ID}"`,
    'DisplayName="A &amp; B" Description="Time" AllowMultiple="false"',
    '<Size Name="large" />',
    'InterfaceId="38C3A963-DD93-479D-9276-04BF84EE1816"',
    '<Icon Path="Assets\\Widgets\\Clock-icon.png" />',
    '<Screenshot Path="Assets\\Logo.png"',
    "windows.activatableClass.proxyStub"
  ]) {
    assert.ok(manifest.includes(expected), expected);
  }
});

test("only a customizable definition says so", () => {
  const customizable = appxManifest({
    ...OPTIONS,
    extensions: [
      {
        ...WIDGET,
        definitions: WIDGET.definitions.map(definition => ({
          ...definition,
          isCustomizable: true
        }))
      }
    ]
  });
  assert.ok(customizable.includes('IsCustomizable="true"'), customizable);
  const plain = appxManifest({
    ...OPTIONS,
    extensions: [WIDGET]
  });
  assert.ok(!plain.includes("IsCustomizable"), plain);
});

test("handlers share the association of their file types, in the right servers", () => {
  const manifest = appxManifest({
    ...OPTIONS,
    extensions: [
      {
        kind: ExtensionKind.FILE_TYPE,
        name: "abc",
        fileTypes: [".abc"]
      },
      PREVIEW,
      THUMBNAIL
    ]
  });
  assert.equal(manifest.split("<uap:FileTypeAssociation ").length, 2, manifest);
  for (const expected of [
    `<desktop2:DesktopPreviewHandler Clsid="${PREVIEW_ID}" />`,
    `<desktop2:ThumbnailHandler Clsid="${THUMBNAIL_ID}" />`,
    `LaunchAndActivationPermission="O:BAG:BAD:(A;;CCDCSW;;;IU)S:(ML;;NX;;;LW)"`,
    `<com:Class Id="${THUMBNAIL_ID}" Path="winui-svelte-thumbnail.dll" ThreadingModel="STA" />`
  ]) {
    assert.ok(manifest.includes(expected), expected);
  }
});

test("a thumbnail handler alone needs no executable server", () => {
  const manifest = appxManifest({
    ...OPTIONS,
    extensions: [THUMBNAIL]
  });
  assert.ok(manifest.includes("<com:SurrogateServer "), manifest);
  assert.ok(!manifest.includes("<com:ExeServer "), manifest);
});

test("overlapping file types are refused", () => {
  assert.throws(() => appxManifest({
    ...OPTIONS,
    extensions: [
      PREVIEW,
      {
        ...THUMBNAIL,
        fileTypes: [".abc", ".def"]
      }
    ]
  }), /overlap/u);
});

test("the server's configuration lists each class by kind", () => {
  const { extensions } = manifestSchema.parse({
    ...OPTIONS,
    extensions: [WIDGET, PREVIEW, THUMBNAIL]
  });
  const config = shellServerConfig({
    extensions,
    executableName: "app.exe",
    parameters: "main.js"
  });
  assert.equal(config, `app\tapp.exe\tmain.js\nwidget\t${WIDGET_ID}\npreview\t${PREVIEW_ID}\nthumbnail\t${THUMBNAIL_ID}\n`);
});
