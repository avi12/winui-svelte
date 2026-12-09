import { extensionElement } from "./extensions.ts";
import { ExtensionKind, type ManifestOptions, manifestSchema, PackageLayout } from "./options.ts";
import { isShellExtension, shellServerElements } from "./shell-server.ts";
import { fileAssociationElements } from "./shell/file-handlers.ts";
import { widgetProxyElements } from "./shell/widgets.ts";
import { escapeXml } from "#src/runtime/xml.js";

/** Where the logo is, from the app's folder. */
export const LOGO_PATH = "Assets\\Logo.png";

/** The manifest's file name in the app's folder. */
export const MANIFEST_NAME = "appxmanifest.xml";

const NAMESPACES = {
  uap: "http://schemas.microsoft.com/appx/manifest/uap/windows10",
  uap3: "http://schemas.microsoft.com/appx/manifest/uap/windows10/3",
  uap10: "http://schemas.microsoft.com/appx/manifest/uap/windows10/10",
  desktop2: "http://schemas.microsoft.com/appx/manifest/desktop/windows10/2",
  com: "http://schemas.microsoft.com/appx/manifest/com/windows10",
  desktop4: "http://schemas.microsoft.com/appx/manifest/desktop/windows10/4",
  desktop5: "http://schemas.microsoft.com/appx/manifest/desktop/windows10/5",
  rescap: "http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities",
  systemai: "http://schemas.microsoft.com/appx/manifest/systemai/windows10"
};
const FRAMEWORK = {
  name: "Microsoft.WindowsAppRuntime.2",
  minVersion: "2.0.0.0",
  publisher: "CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US"
};
// uap10 (external content, Parameters) starts at Windows 10 2004.
const MINIMUM_WINDOWS = "10.0.19041.0";
const TESTED_WINDOWS = "10.0.26100.0";
// The system AI models capability is refused below this tested version.
const TESTED_WINDOWS_WITH_AI = "10.0.26226.0";

/**
 * Writes the AppxManifest of a full-trust app that depends on the Windows App
 * SDK runtime. Every value is validated and escaped; `packageExtensions` alone
 * is XML of yours (such as `win2dActivatableClasses()`), written as it is.
 *
 * @param options - Identity, names, executable and extensions.
 * @returns The manifest's text.
 */
export function appxManifest(options: ManifestOptions) {
  const {
    identity,
    displayName,
    publisherDisplayName,
    description,
    executableName,
    parameters,
    applicationId,
    architecture,
    layout,
    extensions,
    packageExtensions,
    hasSystemAiModels
  } = manifestSchema.parse(options);
  const isSparse = layout === PackageLayout.SPARSE;
  const namespaces = Object.entries(NAMESPACES).map(([prefix, uri]) => `xmlns:${prefix}="${uri}"`).join("\n  ");
  const external = isSparse ? "\n    <uap10:AllowExternalContent>true</uap10:AllowExternalContent>" : "";
  const behavior = isSparse
    ? `uap10:TrustLevel="mediumIL" uap10:RuntimeBehavior="win32App"`
    : `EntryPoint="Windows.FullTrustApplication"`;
  const passed = parameters === undefined ? "" : ` uap10:Parameters="${escapeXml(parameters)}"`;
  const declared = [
    ...extensions.flatMap(extension => isShellExtension(extension) || extension.kind === ExtensionKind.FILE_TYPE
      ? []
      : [
          extensionElement({
            extension,
            executableName
          })
        ]),
    ...fileAssociationElements(extensions),
    ...shellServerElements({
      extensions,
      displayName,
      logoPath: LOGO_PATH
    })
  ].join("\n        ");
  const applicationExtensions = declared === "" ? "" : `\n      <Extensions>\n        ${declared}\n      </Extensions>`;
  const packageDeclared = [...widgetProxyElements(extensions), packageExtensions].filter(Boolean).join("\n");
  const packageLevel = packageDeclared === "" ? "" : `\n  <Extensions>\n${packageDeclared}\n  </Extensions>`;
  const aiCapability = hasSystemAiModels ? `
    <systemai:Capability Name="systemAIModels" />` : "";
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  ${namespaces}
  IgnorableNamespaces="uap uap3 uap10 com desktop2 desktop4 desktop5 rescap systemai">
  <Identity Name="${identity.name}" Publisher="${escapeXml(identity.publisher)}" Version="${identity.version}" ProcessorArchitecture="${architecture}" />
  <Properties>
    <DisplayName>${escapeXml(displayName)}</DisplayName>
    <PublisherDisplayName>${escapeXml(publisherDisplayName)}</PublisherDisplayName>
    <Logo>${LOGO_PATH}</Logo>${external}
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="${MINIMUM_WINDOWS}" MaxVersionTested="${hasSystemAiModels ? TESTED_WINDOWS_WITH_AI : TESTED_WINDOWS}" />
    <PackageDependency Name="${FRAMEWORK.name}" MinVersion="${FRAMEWORK.minVersion}" Publisher="${FRAMEWORK.publisher}" />
  </Dependencies>
  <Resources>
    <Resource Language="en-us" />
  </Resources>
  <Applications>
    <Application Id="${applicationId}" Executable="${escapeXml(executableName)}" ${behavior}${passed}>
      <uap:VisualElements DisplayName="${escapeXml(displayName)}" Description="${escapeXml(description ?? displayName)}" BackgroundColor="transparent" Square150x150Logo="${LOGO_PATH}" Square44x44Logo="${LOGO_PATH}" />${applicationExtensions}
    </Application>
  </Applications>${packageLevel}
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />${aiCapability}
  </Capabilities>
</Package>
`;
}
