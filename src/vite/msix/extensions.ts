import { ExtensionKind, type ParsedExtension } from "./options.ts";
import { fileTypeElements } from "./shell/file-handlers.ts";
import type { ShellServerKind } from "./shell-server.ts";
import { escapeXml } from "#src/runtime/xml.js";

// One function per kind: a new kind is a variant in options.ts and a case here.

function uapExtension({ category, body }: {
  category: string;
  body: string;
}) {
  return `<uap:Extension Category="${category}">${body}</uap:Extension>`;
}

/**
 * Writes one application extension.
 *
 * @param options - The extension, and the executable a COM server starts.
 * @returns The element.
 */
export function extensionElement({ extension, executableName }: {
  extension: Exclude<ParsedExtension, { kind: ShellServerKind | typeof ExtensionKind.FILE_TYPE }>;
  executableName: string;
}) {
  switch (extension.kind) {
    case ExtensionKind.PROTOCOL: {
      const label = `<uap:DisplayName>${escapeXml(extension.displayName ?? extension.name)}</uap:DisplayName>`;
      return uapExtension({
        category: "windows.protocol",
        body: `<uap:Protocol Name="${escapeXml(extension.name)}">${label}</uap:Protocol>`
      });
    }

    case ExtensionKind.SHARE_TARGET: {
      const types = fileTypeElements(extension.fileTypes);
      const formats = extension.dataFormats.map(format => `<uap:DataFormat>${escapeXml(format)}</uap:DataFormat>`).join("");
      return uapExtension({
        category: "windows.shareTarget",
        body: `<uap:ShareTarget>${types}${formats}</uap:ShareTarget>`
      });
    }

    case ExtensionKind.COM_SERVER: {
      const parameters = extension.arguments === undefined ? "" : ` Arguments="${escapeXml(extension.arguments)}"`;
      const classes = extension.classes
        .map(({ id, displayName }) => `<com:Class Id="${escapeXml(id)}" DisplayName="${escapeXml(displayName)}" />`)
        .join("");
      const server = `<com:ExeServer Executable="${escapeXml(executableName)}"${parameters} DisplayName="${escapeXml(extension.displayName)}">${classes}</com:ExeServer>`;
      return `<com:Extension Category="windows.comServer"><com:ComServer>${server}</com:ComServer></com:Extension>`;
    }
  }
}
