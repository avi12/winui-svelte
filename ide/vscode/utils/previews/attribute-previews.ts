import type { EditorPreview } from "vscode-svelte/entrypoint";
import type { InlineDecoration } from "winui-svelte-ide/previews/spots/spot-decorations.ts";
import { previewMarkdown } from "vscode-svelte/markdown";
import { entriesOf } from "winui-svelte-ide/completions/completions.ts";
import { memberEnumOf } from "winui-svelte-ide/completions/member-context.ts";
import { useEditorTypeScript } from "@/utils/editor-typescript.ts";
import { GLYPH_FONT_STYLE } from "winui-svelte-ide/previews/preview.ts";
import { inlineDecorationsOf } from "winui-svelte-ide/previews/spots/spot-decorations.ts";
import { valuePageAt } from "winui-svelte-ide/previews/value-kinds/value-page.ts";
import { previewOfSpot } from "winui-svelte-ide/previews/spot-preview.ts";
import { spotAt, SpotKind, spotsOf } from "winui-svelte-ide/previews/spots.ts";
import {
  ColorThemeKind,
  CompletionItem,
  CompletionItemKind,
  Hover,
  Range,
  window
} from "vscode";
import type { Position, TextDocument } from "vscode";

const ICON_GAP = "0 3px 0 0";
const DARK_FOREGROUND = "#d4d4d4";
const LIGHT_FOREGROUND = "#333333";
export const TRIGGER_CHARACTERS = ["\"", "'", ":", " ", ","];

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
export async function completionItems({ document, position }: {
  document: TextDocument;
  position: Position;
}) {
  useEditorTypeScript();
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

const PREVIEW_OF_KIND = {
  [SpotKind.GLYPH]: ({ decoration, range }) => ({
    type: "glyph",
    range,
    renderOptions: {
      before: {
        contentText: decoration.character ?? "",
        textDecoration: GLYPH_FONT_STYLE,
        margin: ICON_GAP
      }
    }
  }),
  [SpotKind.COLOR]: ({ decoration, range }) => ({
    type: "color",
    range,
    color: decoration.color ?? ""
  })
} satisfies Record<InlineDecoration["kind"], (spot: {
  decoration: InlineDecoration;
  range: Range;
}) => EditorPreview>;

/** The icon and color beside their values: the glyphs and swatches the editor draws before them. */
export async function attributePreviews(document: TextDocument) {
  useEditorTypeScript();
  const spots = await spotsOf({
    text: document.getText(),
    file: document.uri.fsPath
  });
  return inlineDecorationsOf(spots).map(decoration => {
    const position = document.positionAt(decoration.offset);
    return PREVIEW_OF_KIND[decoration.kind]({
      decoration,
      range: new Range(position, position)
    });
  });
}

/** The hover of the glyph, color or font family value at a position. */
export async function attributeHover({ document, position }: {
  document: TextDocument;
  position: Position;
}) {
  useEditorTypeScript();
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
