import { previewMarkdown } from "vscode-svelte/markdown";
import { Theme } from "winui-svelte-ide/css/css-media.ts";
import type { MediaEnvironment } from "winui-svelte-ide/css/css-media.ts";
import { previewTables } from "winui-svelte-ide/previews/css-preview-tables.ts";
import { cssPreviewsOf, PreviewFeature } from "winui-svelte-ide/previews/css-previews.ts";
import type { CssPreview } from "winui-svelte-ide/previews/css-previews.ts";
import { themeForeground } from "./attribute-previews.ts";
import { documentCache } from "@/utils/document-cache.ts";
import { imageUri } from "./image-uri.ts";
import { Setting } from "@/utils/ids.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import {
  Hover,
  InlayHint,
  Range,
  workspace
} from "vscode";
import type { Position, TextDocument } from "vscode";
import { isOffsetIn } from "winui-svelte-ide/editing/offset-range.ts";

const DEFAULT_WIDTH = 1024;
const DEFAULT_HEIGHT = 768;
const tables = previewTables();

const previewCache = documentCache({
  compute: previewsOf,
  stamp: () => JSON.stringify([[...enabledFeatures()], assumedEnvironment(), themeForeground()])
});

/** The previews of a document, kept until its next edit or a change of the settings or the theme. */
export const cachedPreviewsOf = previewCache.get;

function configuration() {
  return workspace.getConfiguration(Setting.SECTION);
}

function enabledFeatures() {
  const settings = configuration();
  return new Set(Object.values(PreviewFeature).filter(feature => settings.get<boolean>(`${Setting.PREVIEWS}.${feature}`, true)));
}

function assumedEnvironment() {
  const settings = configuration();
  return {
    theme: settings.get<string>(`${Setting.MEDIA}.theme`, Theme.DARK) === Theme.LIGHT ? Theme.LIGHT : Theme.DARK,
    isReducedMotion: settings.get<boolean>(`${Setting.MEDIA}.reducedMotion`, false),
    width: settings.get<number>(`${Setting.MEDIA}.width`, DEFAULT_WIDTH),
    height: settings.get<number>(`${Setting.MEDIA}.height`, DEFAULT_HEIGHT)
  } satisfies MediaEnvironment;
}

async function previewsOf(document: TextDocument) {
  const isWinui = await isWinuiFile(document.uri.fsPath);
  return isWinui ? cssPreviewsOf({
    text: document.getText(),
    features: enabledFeatures(),
    environment: assumedEnvironment(),
    tables,
    foreground: themeForeground()
  }) : [];
}

export function hover({ document, position, previews }: {
  document: TextDocument;
  position: Position;
  previews: CssPreview[];
}) {
  const offset = document.offsetAt(position);
  const here = previews.filter(preview => isOffsetIn({
    start: preview.start,
    end: preview.end,
    offset
  }));
  const [first] = here;
  const hasNoFirst = first === undefined;
  if (hasNoFirst) {
    return undefined;
  }

  const markdown = previewMarkdown(here.map(preview => preview.markdown).join("\n\n---\n\n"));
  return new Hover(markdown, new Range(document.positionAt(first.start), document.positionAt(first.end)));
}

export function hints({ document, previews }: {
  document: TextDocument;
  previews: CssPreview[];
}) {
  return previews.flatMap(preview => {
    const { hint } = preview;
    const hasNoHint = hint === undefined;
    if (hasNoHint) {
      return [];
    }

    const inlay = new InlayHint(document.positionAt(hint.offset), hint.label);
    inlay.paddingLeft = true;
    inlay.tooltip = previewMarkdown(preview.markdown);
    return [inlay];
  });
}

/** The gradient bars, easing curves and other drawings the CSS previews put before their values. */
export async function cssInlinePreviews(document: TextDocument) {
  const previews = await cachedPreviewsOf(document);
  return previews.flatMap(preview => {
    const { inline } = preview;
    const hasNoInline = inline === undefined;
    if (hasNoInline) {
      return [];
    }

    const position = document.positionAt(inline.offset);
    return [{
      range: new Range(position, position),
      image: imageUri(inline.svg)
    }];
  });
}
