import { imageUri } from "@/utils/previews/image-uri.ts";
import { editorsOf, scopedRefresh } from "@/utils/scoped-refresh.ts";
import { previewMarkdown } from "vscode-svelte/markdown";
import { colorResourcesIn, resourceSwatchSvg } from "winui-svelte-ide/resources/resource-swatch.ts";
import { Setting, SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { resourceMarkdown } from "winui-svelte-ide/previews/preview.ts";
import { referenceAt } from "winui-svelte-ide/resources/resource-reference.ts";
import { resourceOfProperty, winuiResources } from "winui-svelte-ide/resources/resource-table.ts";
import {
  CompletionItem,
  CompletionItemKind,
  Hover,
  languages,
  Range,
  window,
  workspace
} from "vscode";
import type { ExtensionContext, Position, TextDocument } from "vscode";

const SVELTE = { language: SVELTE_LANGUAGE };
const TRIGGER_CHARACTERS = ["(", "-"];
const COLOR_KIND = "Color";
const SWATCH_GAP = "0 4px 0 0";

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

function completionItems({ document, position }: {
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

function hover({ document, position }: {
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

function swatchDecorations(document: TextDocument) {
  return colorResourcesIn(document.getText()).map(({ offset, resource }) => {
    const position = document.positionAt(offset);
    return {
      range: new Range(position, position),
      renderOptions: {
        before: {
          contentIconPath: imageUri(resourceSwatchSvg(resource)),
          margin: SWATCH_GAP
        }
      }
    };
  });
}

/**
 * Completes and explains the WinUI resource names written as `var(--name)`: the list of names with a light and dark
 * swatch beside each color, the same swatches in the hover, and the swatch drawn before each `var(--name)` in the
 * editor.
 */
export function registerResourceHints(context: ExtensionContext) {
  const swatchType = window.createTextEditorDecorationType({});
  const { refresh, refreshVisible } = scopedRefresh({
    context,
    async compute(document) {
      const isShown = document.languageId === SVELTE_LANGUAGE && isEnabled();
      return isShown ? document : undefined;
    },
    apply({ document }) {
      for (const editor of editorsOf(document)) {
        editor.setDecorations(swatchType, swatchDecorations(document));
      }
    }
  });
  refreshVisible();
  context.subscriptions.push(
    swatchType,
    window.onDidChangeVisibleTextEditors(refreshVisible),
    workspace.onDidChangeTextDocument(change => refresh(change.document)),
    languages.registerHoverProvider(SVELTE, {
      provideHover: (document, position) => hover({
        document,
        position
      })
    }),
    languages.registerCompletionItemProvider(SVELTE, {
      provideCompletionItems: (document, position) => completionItems({
        document,
        position
      })
    }, ...TRIGGER_CHARACTERS)
  );
}
