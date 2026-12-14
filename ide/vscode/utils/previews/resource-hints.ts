import { imageUri } from "@/utils/previews/image-uri.ts";
import { previewMarkdown } from "vscode-svelte/markdown";
import { drawnResourcesIn } from "winui-svelte-ide/resources/resource-swatch.ts";
import { Setting, SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { resourceMarkdown } from "winui-svelte-ide/previews/preview.ts";
import { referenceAt } from "winui-svelte-ide/resources/resource-reference.ts";
import { resourceOfProperty, winuiResources } from "winui-svelte-ide/resources/resource-table.ts";
import {
  CompletionItem,
  CompletionItemKind,
  Hover,
  Range,
  workspace
} from "vscode";
import type { Position, TextDocument } from "vscode";

export const TRIGGER_CHARACTERS = ["(", "-"];
const COLOR_KIND = "Color";

function isEnabled() {
  return workspace.getConfiguration(Setting.SECTION).get<boolean>(Setting.RESOURCE_HINTS, true);
}

function referenceAtPosition({ document, position }: {
  document: TextDocument;
  position: Position;
}) {
  return referenceAt({
    text: document.getText(),
    offset: document.offsetAt(position)
  });
}

export function completionItems({ document, position }: {
  document: TextDocument;
  position: Position;
}) {
  const reference = isEnabled() ? referenceAtPosition({
    document,
    position
  }) : undefined;
  const hasNoReference = reference === undefined;
  if (hasNoReference) {
    return [];
  }

  const range = new Range(document.positionAt(reference.start), document.positionAt(reference.end));
  return winuiResources().map(resource => {
    const isColor = resource.kind === COLOR_KIND;
    const item = new CompletionItem(resource.property, isColor ? CompletionItemKind.Color : CompletionItemKind.Value);
    item.detail = resource.kind;
    item.documentation = previewMarkdown(resourceMarkdown(resource));
    item.sortText = `1${resource.property}`;
    item.range = range;
    return item;
  });
}

export function hover({ document, position }: {
  document: TextDocument;
  position: Position;
}) {
  const reference = isEnabled() ? referenceAtPosition({
    document,
    position
  }) : undefined;
  const resource = reference === undefined ? undefined : resourceOfProperty(reference.property);
  const isWinuiResource = resource !== undefined;
  return isWinuiResource ? new Hover(previewMarkdown(resourceMarkdown(resource))) : undefined;
}

/** The swatch before each `var(--name)` that names a drawn color. */
export function resourceSwatches(document: TextDocument) {
  const isShown = document.languageId === SVELTE_LANGUAGE && isEnabled();
  if (!isShown) {
    return [];
  }

  return drawnResourcesIn(document.getText()).map(({ offset, svg }) => {
    const position = document.positionAt(offset);
    return {
      range: new Range(position, position),
      image: imageUri(svg)
    };
  });
}
