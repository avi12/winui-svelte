import { CopilotKeyTrigger } from "#src/app/copilot-key/copilot-key.js";
import { settingsFileIn } from "./spike-log.ts";
import type { SpikeSettings } from "./spike-log.ts";
import { exportAliases, ExportTarget } from "#scripts/export-aliases.ts";
import { escapeXml } from "#src/runtime/xml.js";
import { buildApp } from "#src/vite/build.js";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The package of the spike: the app as one executable, and a manifest that
// offers it for the Copilot key. The identity is the spike's own.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const LINK_SCHEME = "winui-svelte-copilot-key-spike";
const LOGO = "logo.png";
// A 1 by 1 transparent PNG: the manifest's logos must exist.
const LOGO_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==";

/** The spike's executable. */
export const EXECUTABLE = "copilot-key-spike.exe";

/** The name of the spike's package. */
export const PACKAGE_NAME = "WinuiSvelte.CopilotKeySpike";

/** The id of the application in the package. */
export const APPLICATION_ID = "App";

/** The link Windows opens for a trigger when it does not tell the window. */
export function linkOf(trigger: CopilotKeyTrigger) {
  return `${LINK_SCHEME}://key?trigger=${trigger}`;
}

function manifestOf(publisher: string) {
  const name = "Copilot key spike";
  const look = `DisplayName="${name}" Description="${name}"`;
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:uap3="http://schemas.microsoft.com/appx/manifest/uap/windows10/3"
  xmlns:desktop6="http://schemas.microsoft.com/appx/manifest/desktop/windows10/6"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap uap3 desktop6 rescap">
  <Identity Name="${PACKAGE_NAME}" Publisher="${escapeXml(publisher)}" Version="1.0.0.0" ProcessorArchitecture="${process.arch}" />
  <Properties>
    <DisplayName>${name}</DisplayName>
    <PublisherDisplayName>winui-svelte</PublisherDisplayName>
    <Logo>${LOGO}</Logo>
    <desktop6:FileSystemWriteVirtualization>disabled</desktop6:FileSystemWriteVirtualization>
    <desktop6:RegistryWriteVirtualization>disabled</desktop6:RegistryWriteVirtualization>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.22621.0" MaxVersionTested="10.0.26100.0" />
    <PackageDependency Name="Microsoft.WindowsAppRuntime.2" MinVersion="2.0.0.0" Publisher="CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US" />
  </Dependencies>
  <Resources>
    <Resource Language="en-us" />
  </Resources>
  <Applications>
    <Application Id="${APPLICATION_ID}" Executable="${EXECUTABLE}" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements ${look} BackgroundColor="transparent" Square150x150Logo="${LOGO}" Square44x44Logo="${LOGO}" />
      <Extensions>
        <uap3:Extension Category="windows.protocol" Executable="${EXECUTABLE}" EntryPoint="Windows.FullTrustApplication">
          <uap3:Protocol Name="${LINK_SCHEME}" Parameters="&quot;%1&quot;" />
        </uap3:Extension>
        <uap3:Extension Category="windows.appExtension">
          <uap3:AppExtension Name="com.microsoft.windows.copilotkeyprovider" Id="CopilotKeySpike" ${look} PublicFolder="Public">
            <uap3:Properties>
              <SingleTap MessageWParam="${CopilotKeyTrigger.TAP}">${linkOf(CopilotKeyTrigger.TAP)}</SingleTap>
              <PressAndHoldStart MessageWParam="${CopilotKeyTrigger.HOLD_START}">${linkOf(CopilotKeyTrigger.HOLD_START)}</PressAndHoldStart>
              <PressAndHoldStop MessageWParam="${CopilotKeyTrigger.HOLD_STOP}">${linkOf(CopilotKeyTrigger.HOLD_STOP)}</PressAndHoldStop>
            </uap3:Properties>
          </uap3:AppExtension>
        </uap3:Extension>
      </Extensions>
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
    <rescap:Capability Name="unvirtualizedResources" />
  </Capabilities>
</Package>
`;
}

/**
 * Builds the spike into a folder that can be registered or packed.
 *
 * @param options - The folder, the publisher the package names, and what the app is told.
 * @returns The manifest's path.
 */
export async function writeLayout({ folder, publisher, settings }: {
  readonly folder: string;
  readonly publisher: string;
  readonly settings: SpikeSettings;
}) {
  await buildApp({
    root: PACKAGE_ROOT,
    entries: {
      main: fileURLToPath(new URL("./main.ts", import.meta.url)),
      window: fileURLToPath(new URL("./window.ts", import.meta.url)),
      link: fileURLToPath(new URL("./link.ts", import.meta.url))
    },
    outDirectory: folder,
    executable: {
      fileName: EXECUTABLE,
      nodeExecutable: process.execPath,
      hostModes: [{
        argumentPrefix: `${LINK_SCHEME}:`,
        entry: "link"
      }]
    },
    config: {
      resolve: {
        alias: exportAliases(ExportTarget.BUILT)
      }
    }
  });
  const manifest = path.join(folder, "AppxManifest.xml");
  await mkdir(path.join(folder, "Public"));
  await Promise.all([
    writeFile(manifest, manifestOf(publisher)),
    writeFile(path.join(folder, LOGO), Buffer.from(LOGO_PNG, "base64")),
    writeFile(settingsFileIn(folder), JSON.stringify(settings))
  ]);
  return manifest;
}
