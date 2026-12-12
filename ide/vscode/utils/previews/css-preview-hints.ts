import { previewMarkdown } from "vscode-svelte/markdown";
import { Theme } from "winui-svelte-ide/css/css-media.ts";
import type { MediaEnvironment } from "winui-svelte-ide/css/css-media.ts";
import { previewTables } from "winui-svelte-ide/previews/css-preview-tables.ts";
import { cssPreviewsOf, PreviewFeature } from "winui-svelte-ide/previews/css-previews.ts";
import type { CssPreview } from "winui-svelte-ide/previews/css-previews.ts";
import { themeForeground } from "./attribute-previews.ts";
import { documentCache } from "@/utils/document-cache.ts";
import { imageUri } from "./image-uri.ts";
import { Setting, SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { editorsOf, scopedRefresh } from "@/utils/scoped-refresh.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import {
  EventEmitter,
  Hover,
  InlayHint,
  languages,
  Range,
  window,
  workspace
} from "vscode";
import type { ExtensionContext, Position, TextDocument } from "vscode";

const SVELTE = { language: SVELTE_LANGUAGE };
const INLINE_GAP = "0 3px 0 0";
const DEFAULT_WIDTH = 1024;
const DEFAULT_HEIGHT = 768;
const tables = previewTables();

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

function hover({ document, position, previews }: {
  document: TextDocument;
  position: Position;
  previews: CssPreview[];
}) {
  const offset = document.offsetAt(position);
  const here = previews.filter(preview => preview.start <= offset && offset <= preview.end);
  const [first] = here;
  const hasNoFirst = first === undefined;
  if (hasNoFirst) {
    return undefined;
  }

  const markdown = previewMarkdown(here.map(preview => preview.markdown).join("\n\n---\n\n"));
  return new Hover(markdown, new Range(document.positionAt(first.start), document.positionAt(first.end)));
}

function hints({ document, previews }: {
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

function inlineDecorations({ document, previews }: {
  document: TextDocument;
  previews: CssPreview[];
}) {
  return previews.flatMap(preview => {
    const { inline } = preview;
    const hasNoInline = inline === undefined;
    if (hasNoInline) {
      return [];
    }

    const position = document.positionAt(inline.offset);
    return [{
      range: new Range(position, position),
      renderOptions: {
        before: {
          contentIconPath: imageUri(inline.svg),
          margin: INLINE_GAP
        }
      }
    }];
  });
}

/**
 * The CSS and layout previews: a gradient bar and an easing curve beside their values, the contrast ratio and the
 * `@media` answer as inlay hints, and in the hover the box model, grid tracks, shadow depth, window material and
 * what a declaration becomes in WinUI. Each is a setting, and the `@media` answer reads an assumed environment from
 * the settings, never the OS.
 */
export function registerCssPreviews(context: ExtensionContext) {
  const type = window.createTextEditorDecorationType({});
  const changed = new EventEmitter<void>();
  const previewCache = documentCache(previewsOf);
  const { refresh, refreshVisible } = scopedRefresh({
    context,
    compute: previewCache.get,
    apply({ document, result }) {
      const options = inlineDecorations({
        document,
        previews: result
      });
      for (const editor of editorsOf(document)) {
        editor.setDecorations(type, options);
      }
    }
  });

  function refreshAll() {
    previewCache.clear();
    changed.fire();
    refreshVisible();
  }

  refreshAll();
  context.subscriptions.push(
    type,
    changed,
    window.onDidChangeVisibleTextEditors(refreshAll),
    window.onDidChangeActiveColorTheme(refreshAll),
    workspace.onDidChangeTextDocument(change => refresh(change.document)),
    workspace.onDidChangeConfiguration(event => event.affectsConfiguration(Setting.SECTION) && refreshAll()),
    languages.registerHoverProvider(SVELTE, {
      provideHover: async (document, position) => hover({
        document,
        position,
        previews: await previewCache.get(document)
      })
    }),
    languages.registerInlayHintsProvider(SVELTE, {
      onDidChangeInlayHints: changed.event,
      provideInlayHints: async document => hints({
        document,
        previews: await previewCache.get(document)
      })
    })
  );
}
