// File type associations, with the preview and thumbnail handlers attached to
// them: Windows lets an app list a file type in one association only.

import { ExtensionKind } from "#src/vite/msix/extension-kinds.js";
import type { ParsedExtension } from "#src/vite/msix/options.js";
import { escapeXml } from "#src/runtime/xml.js";

type FileHandler = Extract<ParsedExtension, {
  kind: typeof ExtensionKind.PREVIEW_HANDLER | typeof ExtensionKind.THUMBNAIL_HANDLER;
}>;

interface Association {
  readonly name: string;
  readonly fileTypes: readonly string[];
  readonly handlers: FileHandler[];
}

/** The `SupportedFileTypes` element, or nothing for no types. */
export function fileTypeElements(fileTypes: readonly string[]) {
  const listed = fileTypes.map(fileType => `<uap:FileType>${escapeXml(fileType)}</uap:FileType>`).join("");
  return listed === "" ? "" : `<uap:SupportedFileTypes>${listed}</uap:SupportedFileTypes>`;
}

function typeSetKey(fileTypes: readonly string[]) {
  return Array.from(new Set(fileTypes)).sort().join("|");
}

/**
 * Attaches each handler to the association with exactly its file types, or
 * gives it one of its own.
 *
 * @returns The associations, and why a handler could not be placed.
 */
export function associateFileTypes(extensions: readonly ParsedExtension[]) {
  const associations: Association[] = [];
  const problems: string[] = [];
  for (const extension of extensions) {
    const isFileType = extension.kind === ExtensionKind.FILE_TYPE;
    if (isFileType) {
      const { name, fileTypes } = extension;
      associations.push({
        name,
        fileTypes,
        handlers: []
      });
    }
  }

  for (const extension of extensions) {
    const isHandler = extension.kind === ExtensionKind.PREVIEW_HANDLER || extension.kind === ExtensionKind.THUMBNAIL_HANDLER;
    if (!isHandler) {
      continue;
    }

    const { kind, id, fileTypes } = extension;
    const key = typeSetKey(fileTypes);
    const same = associations.find(association => typeSetKey(association.fileTypes) === key);
    if (same !== undefined) {
      const isTaken = same.handlers.some(handler => handler.kind === kind);
      if (isTaken) {
        problems.push(`two ${kind} extensions for ${fileTypes.join(", ")}`);
      }

      same.handlers.push(extension);
      continue;
    }

    const isOverlapping = associations.some(association => association.fileTypes.some(fileType => fileTypes.includes(fileType)));
    if (isOverlapping) {
      problems.push(`the file types of ${kind} ${id} overlap another extension's: list exactly the same ones, or none of them`);
      continue;
    }

    associations.push({
      name: `handler-${id.toLowerCase()}`,
      fileTypes,
      handlers: [extension]
    });
  }

  return {
    associations,
    problems
  };
}

function handlerElement({ kind, id }: FileHandler) {
  const isPreview = kind === ExtensionKind.PREVIEW_HANDLER;
  const element = isPreview ? "DesktopPreviewHandler" : "ThumbnailHandler";
  return `<desktop2:${element} Clsid="${id}" />`;
}

/** The file type association elements of an app. */
export function fileAssociationElements(extensions: readonly ParsedExtension[]) {
  return associateFileTypes(extensions).associations.map(({ name, fileTypes, handlers }) => {
    const body = `${fileTypeElements(fileTypes)}${handlers.map(handlerElement).join("")}`;
    return `<uap:Extension Category="windows.fileTypeAssociation"><uap:FileTypeAssociation Name="${escapeXml(name)}">${body}</uap:FileTypeAssociation></uap:Extension>`;
  });
}
