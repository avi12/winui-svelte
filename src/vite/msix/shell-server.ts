// What the Explorer command and background task extensions add: their manifest
// elements, and beside the app the COM server (shell-server/) with the
// configuration it reads.

import { ExtensionKind, type PackageArchitecture, type ParsedExtension } from "./options.ts";
import { stageWidgets, widgetElements, WIDGETS_METADATA_NAME } from "./shell/widgets.ts";
import { escapeXml } from "#src/runtime/xml.js";
import { copyFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The COM server's file name in the app's folder. */
const SERVER_NAME = "winui-svelte-shell-server.exe";
const CONFIG_NAME = "shell-server.conf";
/** The in-process thumbnail handler's file name in the app's folder. */
const THUMBNAIL_NAME = "winui-svelte-thumbnail.dll";
// The same distance from src/vite/msix and dist/vite/msix
const SERVER_FOLDER = new URL("../../../shell-server/", import.meta.url);

const SHELL_SERVER_KINDS = [
  ExtensionKind.EXPLORER_COMMAND,
  ExtensionKind.BACKGROUND_TASK,
  ExtensionKind.WIDGET_PROVIDER,
  ExtensionKind.PREVIEW_HANDLER,
  ExtensionKind.THUMBNAIL_HANDLER
] as const;

/** The extension kinds the COM server implements. */
export type ShellServerKind = (typeof SHELL_SERVER_KINDS)[number];

type ShellExtension = Extract<ParsedExtension, { kind: ShellServerKind }>;

/** Whether the COM server implements an extension. */
export function isShellExtension(extension: ParsedExtension): extension is ShellExtension {
  return SHELL_SERVER_KINDS.some(kind => kind === extension.kind);
}

function contextMenuElement(extensions: readonly ShellExtension[]) {
  const verbsByItemType = new Map<string, string[]>();
  for (const extension of extensions) {
    const isCommand = extension.kind === ExtensionKind.EXPLORER_COMMAND;
    if (!isCommand) {
      continue;
    }

    const { id, itemTypes } = extension;
    const verb = `<desktop5:Verb Id="Verb${id.replaceAll("-", "")}" Clsid="${id}" />`;
    for (const itemType of itemTypes) {
      verbsByItemType.set(itemType, [...verbsByItemType.get(itemType) ?? [], verb]);
    }
  }

  const items = Array.from(verbsByItemType, ([itemType, verbs]) => `<desktop5:ItemType Type="${escapeXml(itemType)}">${verbs.join("")}</desktop5:ItemType>`).join("");
  return items === "" ? [] : [`<desktop4:Extension Category="windows.fileExplorerContextMenus"><desktop4:FileExplorerContextMenus>${items}</desktop4:FileExplorerContextMenus></desktop4:Extension>`];
}

// The owner and administrators, launch and activation for any interactively
// logged-on user (a package is installed by more than its builder), and a low
// integrity label so that the sandboxed preview host may activate
const PREVIEW_PERMISSION = "O:BAG:BAD:(A;;CCDCSW;;;IU)S:(ML;;NX;;;LW)";

// The thumbnail handler is a DLL in a surrogate; every other class is the server's
function comServerElement({ extensions, name }: {
  extensions: readonly ShellExtension[];
  name: string;
}) {
  const libraryClasses = extensions
    .filter(extension => extension.kind === ExtensionKind.THUMBNAIL_HANDLER)
    .map(({ id }) => `<com:Class Id="${id}" Path="${THUMBNAIL_NAME}" ThreadingModel="STA" />`)
    .join("");
  const classes = extensions
    .filter(extension => extension.kind !== ExtensionKind.THUMBNAIL_HANDLER)
    .map(({ id }) => `<com:Class Id="${id}" DisplayName="${name}" />`)
    .join("");
  const hasPreview = extensions.some(extension => extension.kind === ExtensionKind.PREVIEW_HANDLER);
  const permission = hasPreview ? ` LaunchAndActivationPermission="${PREVIEW_PERMISSION}"` : "";
  const server = classes === "" ? "" : `<com:ExeServer Executable="${SERVER_NAME}" DisplayName="${name}"${permission}>${classes}</com:ExeServer>`;
  const surrogate = libraryClasses === "" ? "" : `<com:SurrogateServer DisplayName="${name}">${libraryClasses}</com:SurrogateServer>`;
  return `<com:Extension Category="windows.comServer"><com:ComServer>${server}${surrogate}</com:ComServer></com:Extension>`;
}

/**
 * One COM server for every class it implements, the context menu entries of
 * the commands and the widgets of the providers.
 */
export function shellServerElements({ extensions, displayName, logoPath }: {
  extensions: readonly ParsedExtension[];
  displayName: string;
  logoPath: string;
}) {
  const served = extensions.filter(isShellExtension);
  const isEmpty = served.length === 0;
  if (isEmpty) {
    return [];
  }

  return [
    comServerElement({
      extensions: served,
      name: escapeXml(displayName)
    }),
    ...contextMenuElement(served),
    ...widgetElements({
      extensions,
      displayName,
      logoPath
    })
  ];
}

function configLine(extension: ShellExtension) {
  const { id } = extension;
  switch (extension.kind) {
    case ExtensionKind.EXPLORER_COMMAND:
      return `command\t${id}\t${extension.title}`;
    case ExtensionKind.BACKGROUND_TASK:
      return `task\t${id}`;
    case ExtensionKind.WIDGET_PROVIDER:
      return `widget\t${id}`;
    case ExtensionKind.PREVIEW_HANDLER:
      return `preview\t${id}`;
    case ExtensionKind.THUMBNAIL_HANDLER:
      return `thumbnail\t${id}`;
  }
}

/** The text of the configuration the COM server reads. */
export function shellServerConfig({ extensions, executableName, parameters }: {
  extensions: readonly ParsedExtension[];
  executableName: string;
  parameters: string;
}) {
  const classes = extensions.filter(isShellExtension).map(configLine);
  return [`app\t${executableName}\t${parameters}`, ...classes, ""].join("\n");
}

/**
 * Puts the COM server and its configuration into the app's folder, when an
 * extension needs them.
 *
 * @returns The paths of the binaries put there, which need signing.
 */
export async function stageShellServer({ folder, architecture, extensions, executableName, parameters, logo }: {
  folder: string;
  architecture: PackageArchitecture;
  extensions: readonly ParsedExtension[];
  executableName: string;
  parameters: string;
  logo: string;
}) {
  const isUnused = !extensions.some(isShellExtension);
  if (isUnused) {
    return [];
  }

  const serverPath = path.join(folder, SERVER_NAME);
  const hasThumbnail = extensions.some(extension => extension.kind === ExtensionKind.THUMBNAIL_HANDLER);
  const libraryPaths = hasThumbnail ? [path.join(folder, THUMBNAIL_NAME)] : [];
  // The package ships one build per architecture, such as name.x64.exe
  function built(name: string) {
    const { name: stem, ext } = path.parse(name);
    return fileURLToPath(new URL(`${stem}.${architecture}${ext}`, SERVER_FOLDER));
  }
  const config = shellServerConfig({
    extensions,
    executableName,
    parameters
  });
  await Promise.all([
    copyFile(built(SERVER_NAME), serverPath),
    ...libraryPaths.map(libraryPath => copyFile(built(THUMBNAIL_NAME), libraryPath)),
    writeFile(path.join(folder, CONFIG_NAME), config),
    stageWidgets({
      folder,
      extensions,
      logo,
      metadataPath: fileURLToPath(new URL(WIDGETS_METADATA_NAME, SERVER_FOLDER))
    })
  ]);
  return [serverPath, ...libraryPaths];
}
