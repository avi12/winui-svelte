// What the Explorer command and background task extensions add: their manifest
// elements, and beside the app the COM server (shell-server/) with the
// configuration it reads.

import { ExtensionKind, type PackageArchitecture, type ParsedExtension } from "./options.ts";
import { escapeXml } from "#src/xml.js";
import { copyFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The COM server's file name in the app's folder. */
const SERVER_NAME = "winui-svelte-shell-server.exe";
const CONFIG_NAME = "shell-server.conf";
// The same distance from src/vite/msix and dist/vite/msix
const SERVER_FOLDER = new URL("../../../shell-server/", import.meta.url);

/** The extension kinds the COM server implements. */
export type ShellServerKind = typeof ExtensionKind.EXPLORER_COMMAND | typeof ExtensionKind.BACKGROUND_TASK;

type ShellExtension = Extract<ParsedExtension, { kind: ShellServerKind }>;

/** Whether the COM server implements an extension. */
export function isShellExtension(extension: ParsedExtension): extension is ShellExtension {
  const { kind } = extension;
  return kind === ExtensionKind.EXPLORER_COMMAND || kind === ExtensionKind.BACKGROUND_TASK;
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

/**
 * One COM server for every class it implements, and the context menu entries of
 * the commands.
 */
export function shellServerElements({ extensions, displayName }: {
  extensions: readonly ParsedExtension[];
  displayName: string;
}) {
  const served = extensions.filter(isShellExtension);
  const isEmpty = served.length === 0;
  if (isEmpty) {
    return [];
  }

  const name = escapeXml(displayName);
  const classes = served.map(({ id }) => `<com:Class Id="${id}" DisplayName="${name}" />`).join("");
  const server = `<com:ExeServer Executable="${SERVER_NAME}" DisplayName="${name}">${classes}</com:ExeServer>`;
  return [
    `<com:Extension Category="windows.comServer"><com:ComServer>${server}</com:ComServer></com:Extension>`,
    ...contextMenuElement(served)
  ];
}

/** The text of the configuration the COM server reads. */
function shellServerConfig({ extensions, executableName, parameters }: {
  extensions: readonly ParsedExtension[];
  executableName: string;
  parameters: string;
}) {
  const classes = extensions.filter(isShellExtension).map(extension => {
    const isCommand = extension.kind === ExtensionKind.EXPLORER_COMMAND;
    return isCommand ? `command\t${extension.id}\t${extension.title}` : `task\t${extension.id}`;
  });
  return [`app\t${executableName}\t${parameters}`, ...classes, ""].join("\n");
}

/**
 * Puts the COM server and its configuration into the app's folder, when an
 * extension needs them.
 *
 * @returns The server's path, or none.
 */
export async function stageShellServer({ folder, architecture, extensions, executableName, parameters }: {
  folder: string;
  architecture: PackageArchitecture;
  extensions: readonly ParsedExtension[];
  executableName: string;
  parameters: string;
}) {
  const isUnused = !extensions.some(isShellExtension);
  if (isUnused) {
    return [];
  }

  const serverPath = path.join(folder, SERVER_NAME);
  const built = fileURLToPath(new URL(`winui-svelte-shell-server.${architecture}.exe`, SERVER_FOLDER));
  const config = shellServerConfig({
    extensions,
    executableName,
    parameters
  });
  await Promise.all([
    copyFile(built, serverPath),
    writeFile(path.join(folder, CONFIG_NAME), config)
  ]);
  return [serverPath];
}
