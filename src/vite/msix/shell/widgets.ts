// What a widget provider adds besides its COM class: the widgets app extension,
// the proxy of the provider interface, and the images the Widgets board shows.

import { ExtensionKind } from "#src/vite/msix/extension-kinds.js";
import type { ParsedExtension } from "#src/vite/msix/options.js";
import { escapeXml } from "#src/runtime/xml.js";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";

/** The metadata the provider interface's proxy is read from. */
export const WIDGETS_METADATA_NAME = "Microsoft.Windows.Widgets.winmd";
// The app extension's public folder; an MSIX drops an empty one
const PUBLIC_FOLDER = "Public";
const ASSETS_FOLDER = "Assets\\Widgets";
const PROXY_STUB_CLASS = "00000355-0000-0000-C000-000000000046";
const PROVIDERS_NAMESPACE = "Microsoft.Windows.Widgets.Providers";
// Every interface the board calls the provider through
const PROVIDER_INTERFACES = [
  {
    name: "IWidgetProvider",
    id: "5C5774CC-72A0-452D-B9ED-075C0DD25EED"
  },
  {
    name: "IWidgetProvider2",
    id: "38C3A963-DD93-479D-9276-04BF84EE1816"
  },
  {
    name: "IWidgetProviderAnalytics",
    id: "661985A5-D187-482D-9EEF-6FDA05D21845"
  },
  {
    name: "IWidgetProviderErrors",
    id: "90C1B5F0-0D3A-4AC6-ABB7-C97B367B8FCC"
  },
  {
    name: "IWidgetProviderMessage",
    id: "EA4DC186-9E24-4B35-A5EF-A9F5DF72D6AC"
  }
];

const ImageRole = {
  ICON: "icon",
  SCREENSHOT: "screenshot"
} as const;
type ImageRole = (typeof ImageRole)[keyof typeof ImageRole];

type WidgetProvider = Extract<ParsedExtension, { kind: typeof ExtensionKind.WIDGET_PROVIDER }>;
type Definition = WidgetProvider["definitions"][number];

function providersOf(extensions: readonly ParsedExtension[]) {
  return extensions.filter(extension => extension.kind === ExtensionKind.WIDGET_PROVIDER);
}

// Where an image is in the package: its own copy, or the logo
function imagePath({ definition, role, logoPath }: {
  definition: Definition;
  role: ImageRole;
  logoPath: string;
}) {
  const source = definition[role];
  return source === undefined ? logoPath : `${ASSETS_FOLDER}\\${definition.id}-${role}${path.extname(source)}`;
}

function definitionElement({ definition, logoPath }: {
  definition: Definition;
  logoPath: string;
}) {
  const { id, displayName, description, sizes, allowsMultiple, isCustomizable } = definition;
  const customization = isCustomizable ? ' IsCustomizable="true"' : "";
  const [icon, screenshot] = [ImageRole.ICON, ImageRole.SCREENSHOT].map(role => {
    const target = imagePath({
      definition,
      role,
      logoPath
    });
    return escapeXml(target);
  });
  const capabilities = sizes.map(size => `<Capability><Size Name="${size}" /></Capability>`).join("");
  const theme = `<Icons><Icon Path="${icon}" /></Icons><Screenshots><Screenshot Path="${screenshot}" DisplayAltText="${escapeXml(displayName)}" /></Screenshots><DarkMode /><LightMode />`;
  return `<Definition Id="${escapeXml(id)}" DisplayName="${escapeXml(displayName)}" Description="${escapeXml(description)}" AllowMultiple="${allowsMultiple}"${customization}><Capabilities>${capabilities}</Capabilities><ThemeResources>${theme}</ThemeResources></Definition>`;
}

/** The widgets app extension of each provider. */
export function widgetElements({ extensions, displayName, logoPath }: {
  extensions: readonly ParsedExtension[];
  displayName: string;
  logoPath: string;
}) {
  return providersOf(extensions).map(({ id, definitions }) => {
    const listed = definitions.map(definition => definitionElement({
      definition,
      logoPath
    })).join("");
    const provider = `<ProviderIcons><Icon Path="${escapeXml(logoPath)}" /></ProviderIcons><Activation><CreateInstance ClassId="${id}" /></Activation><Definitions>${listed}</Definitions>`;
    const extensionId = `Widget${id.replaceAll("-", "")}`;
    return `<uap3:Extension Category="windows.appExtension"><uap3:AppExtension Name="com.microsoft.windows.widgets" DisplayName="${escapeXml(displayName)}" Id="${extensionId}" PublicFolder="${PUBLIC_FOLDER}"><uap3:Properties><WidgetProvider>${provider}</WidgetProvider></uap3:Properties></uap3:AppExtension></uap3:Extension>`;
  });
}

/** The package-level extension that marshals the provider interfaces to the widget host. */
export function widgetProxyElements(extensions: readonly ParsedExtension[]) {
  const isUnused = providersOf(extensions).length === 0;
  if (isUnused) {
    return [];
  }

  const interfaces = PROVIDER_INTERFACES.map(({ name, id }) => `<Interface Name="${PROVIDERS_NAMESPACE}.${name}" InterfaceId="${id}" />`).join("");
  return [`<Extension Category="windows.activatableClass.proxyStub"><ProxyStub ClassId="${PROXY_STUB_CLASS}"><Path>${WIDGETS_METADATA_NAME}</Path>${interfaces}</ProxyStub></Extension>`];
}

/** Puts the metadata, the public folder and the definitions' images into the app's folder. */
export async function stageWidgets({ folder, extensions, metadataPath, logo }: {
  folder: string;
  extensions: readonly ParsedExtension[];
  metadataPath: string;
  logo: string;
}) {
  const definitions = providersOf(extensions).flatMap(provider => provider.definitions);
  const isUnused = definitions.length === 0;
  if (isUnused) {
    return;
  }

  await Promise.all([PUBLIC_FOLDER, ASSETS_FOLDER].map(name => mkdir(path.join(folder, name), { recursive: true })));
  const images = definitions.flatMap(definition => Object.values(ImageRole).flatMap(role => {
    const source = definition[role];
    return source === undefined
      ? []
      : [{
         source,
         target: imagePath({
         definition,
         role,
         logoPath: "" 
      }) 
      }];
  }));
  await Promise.all([
    ...images.map(({ source, target }) => copyFile(source, path.join(folder, target))),
    copyFile(metadataPath, path.join(folder, WIDGETS_METADATA_NAME)),
    copyFile(logo, path.join(folder, PUBLIC_FOLDER, "Logo.png"))
  ]);
}
