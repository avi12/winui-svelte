import { previewMarkdown } from "vscode-svelte/markdown";
import { entriesOf } from "winui-svelte-ide/completions/completions.ts";
import { memberEnumOf } from "winui-svelte-ide/completions/member-context.ts";
import { useEditorTypeScript } from "@/utils/editor-typescript.ts";
import { registerSvelteCompletionDedupe } from "@/utils/previews/svelte-completions.ts";
import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { GLYPH_FONT_STYLE } from "winui-svelte-ide/previews/preview.ts";
import { editorsOf, scopedRefresh } from "@/utils/scoped-refresh.ts";
import { inlineDecorationsOf } from "winui-svelte-ide/previews/spots/spot-decorations.ts";
import type { InlineDecoration } from "winui-svelte-ide/previews/spots/spot-decorations.ts";
import { valuePageAt } from "winui-svelte-ide/previews/value-kinds/value-page.ts";
import { previewOfSpot } from "winui-svelte-ide/previews/spot-preview.ts";
import { spotAt, SpotKind, spotsOf } from "winui-svelte-ide/previews/spots.ts";
import {
  ColorThemeKind,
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
const ICON_GAP = "0 3px 0 0";
const SWATCH_SIZE = "0.85em";
const SWATCH_OUTLINE = "1px solid #88888888";
const DARK_FOREGROUND = "#d4d4d4";
const LIGHT_FOREGROUND = "#333333";
const TRIGGER_CHARACTERS = ["\"", "'", ":", " ", ","];

export function themeForeground() {
  const { kind } = window.activeColorTheme;
  const isLight = kind === ColorThemeKind.Light || kind === ColorThemeKind.HighContrastLight;
  return isLight ? LIGHT_FOREGROUND : DARK_FOREGROUND;
}

async function spotAtPosition({ document, position }: {
  document: TextDocument;
  position: Position;
}) {
  return spotAt({
    spots: await spotsOf({
      text: document.getText(),
      file: document.uri.fsPath
    }),
    offset: document.offsetAt(position)
  });
}

function beforeDecoration({ document, decoration, before }: {
  document: TextDocument;
  decoration: InlineDecoration;
  before: object;
}) {
  const position = document.positionAt(decoration.offset);
  return {
    range: new Range(position, position),
    renderOptions: {
      before
    }
  };
}

function glyphDecoration({ document, decoration }: {
  document: TextDocument;
  decoration: InlineDecoration;
}) {
  return beforeDecoration({
    document,
    decoration,
    before: {
      contentText: decoration.character,
      textDecoration: GLYPH_FONT_STYLE,
      margin: ICON_GAP
    }
  });
}

function colorDecoration({ document, decoration }: {
  document: TextDocument;
  decoration: InlineDecoration;
}) {
  return beforeDecoration({
    document,
    decoration,
    before: {
      contentText: " ",
      backgroundColor: decoration.color,
      border: SWATCH_OUTLINE,
      width: SWATCH_SIZE,
      height: SWATCH_SIZE,
      margin: ICON_GAP
    }
  });
}

function documentationOf(entry: {
  color: string | undefined;
  markdown: string | undefined;
}) {
  const hasColor = entry.color !== undefined;
  if (hasColor) {
    return entry.color;
  }

  return entry.markdown === undefined ? undefined : previewMarkdown(entry.markdown);
}

// Skips a document no editor shows: only a visible editor carries the icons and swatches
async function shownSpots(document: TextDocument) {
  const isHidden = editorsOf(document).length === 0;
  if (isHidden) {
    return undefined;
  }

  return spotsOf({
    text: document.getText(),
    file: document.uri.fsPath
  });
}

async function completionItems({ document, position }: {
  document: TextDocument;
  position: Position;
}) {
  const spot = await spotAtPosition({
    document,
    position
  });
  // A name (`{icon}`) is previewed by the value it stands for, never replaced by one
  const linePrefix = document.lineAt(position.line).text.slice(0, position.character);
  const hasNoValue = spot === undefined || spot.isReference === true || memberEnumOf(linePrefix) !== undefined;
  if (hasNoValue) {
    return [];
  }

  const range = new Range(document.positionAt(spot.start), document.positionAt(spot.end));
  const entries = await entriesOf({
    spot,
    foreground: themeForeground()
  });
  return entries.map(entry => {
    const isColor = entry.color !== undefined;
    const item = new CompletionItem(entry.label, isColor ? CompletionItemKind.Color : CompletionItemKind.Value);
    item.insertText = entry.insertText;
    item.detail = entry.detail;
    const documentation = documentationOf(entry);
    const hasDocumentation = documentation !== undefined;
    if (hasDocumentation) {
      item.documentation = documentation;
    }

    item.sortText = `0${entry.label}`;
    item.range = range;
    return item;
  });
}
/**
 * The attribute previews: the icon and color beside their values, and for glyphs, colors and font families the
 * hover preview and the completion with the preview beside each option.
 */
export function registerAttributePreviews(context: ExtensionContext) {
  useEditorTypeScript();
  registerSvelteCompletionDedupe(context).catch(error => console.error("The Svelte completions could not be deduplicated", error));
  const glyphType = window.createTextEditorDecorationType({});
  const colorType = window.createTextEditorDecorationType({});
  const { refresh, refreshVisible } = scopedRefresh({
    context,
    compute: shownSpots,
    apply({ document, result: spots }) {
      const decorations = inlineDecorationsOf(spots);
      const glyphs = decorations.filter(each => each.kind === SpotKind.GLYPH).map(decoration => glyphDecoration({
        document,
        decoration
      }));
      const colors = decorations.filter(each => each.kind === SpotKind.COLOR).map(decoration => colorDecoration({
        document,
        decoration
      }));
      for (const editor of editorsOf(document)) {
        editor.setDecorations(glyphType, glyphs);
        editor.setDecorations(colorType, colors);
      }
    }
  });

  refreshVisible();
  context.subscriptions.push(
    glyphType,
    colorType,
    window.onDidChangeVisibleTextEditors(refreshVisible),
    workspace.onDidChangeTextDocument(change => refresh(change.document)),
    languages.registerHoverProvider(SVELTE, {
      async provideHover(document, position) {
        const spot = await spotAtPosition({
          document,
          position
        });
        const markdown = spot === undefined ? undefined : previewOfSpot({
          spot,
          foreground: themeForeground()
        });
        if (markdown !== undefined) {
          return new Hover(previewMarkdown(markdown));
        }

        const page = valuePageAt({
          text: document.getText(),
          offset: document.offsetAt(position),
          foreground: themeForeground()
        });
        return page === undefined ? undefined : new Hover(previewMarkdown(page.markdown), new Range(document.positionAt(page.start), document.positionAt(page.end)));
      }
    }),
    languages.registerCompletionItemProvider(SVELTE, {
      provideCompletionItems: (document, position) => completionItems({
        document,
        position
      })
    }, ...TRIGGER_CHARACTERS)
  );
}
