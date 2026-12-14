import { inlinePictureSvg, pictureCaption, PLACEHOLDER_SVG } from "winui-svelte-ide/pictures/picture-image.ts";
import { useEditorTypeScript } from "@/utils/editor-typescript.ts";
import { PictureState } from "winui-svelte-ide/pictures/picture-load.ts";
import { createRemotePictures } from "winui-svelte-ide/pictures/picture-remote.ts";
import { backgroundOf, hoverGroup, resolvedPictures } from "winui-svelte-ide/pictures/picture-resolve.ts";
import type { ResolvedPicture } from "winui-svelte-ide/pictures/picture-resolve.ts";
import { pictureTables } from "winui-svelte-ide/picture-sources/picture-spec.ts";
import { documentCache } from "@/utils/document-cache.ts";
import { projectRootOf } from "winui-svelte-ide/editing/winui-project.ts";
import { Variant } from "winui-svelte-ide/picture-sources/picture-spots.ts";
import { loadPicture } from "winui-svelte-ide/pictures/picture-load.ts";
import { registerPictureCompletions } from "./picture-completions.ts";
import { imageUri } from "./image-uri.ts";
import { Setting, SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { editorsOf, scopedRefresh } from "@/utils/scoped-refresh.ts";
import path from "node:path";
import {
  Diagnostic,
  DiagnosticSeverity,
  Hover,
  languages,
  MarkdownString,
  Range,
  window,
  workspace
} from "vscode";
import type { ExtensionContext, TextDocument, ThemableDecorationAttachmentRenderOptions } from "vscode";

const SVELTE = { language: SVELTE_LANGUAGE };
const PICTURES = "picture";
const REMOTE_PICTURES = "remotePictures";
const INLINE_GAP = "0 3px 0 0";
const WARNING_SOURCE = "winui-svelte";

type Resolved = ResolvedPicture[];

function configuration() {
  return workspace.getConfiguration(Setting.SECTION);
}

function isEnabled() {
  return configuration().get<boolean>(`${Setting.PREVIEWS}.${PICTURES}`, true);
}

function isRemoteEnabled() {
  return configuration().get<boolean>(`${Setting.PREVIEWS}.${REMOTE_PICTURES}`, true) && workspace.isTrusted;
}

// The width the picture has at the hover's height, so the popup is laid out before the image has loaded
interface PictureSize {
  width: number;
  height: number;
}

function widthOf(size: PictureSize | undefined) {
  const isKnown = size !== undefined && size.width > 0 && size.height > 0;
  return isKnown ? ` width="${Math.round(size.width * pictureTables.limits.hoverSize / size.height)}"` : "";
}

function lineOf({ resolved, theme }: {
  resolved: ResolvedPicture;
  theme: string;
}) {
  const { picture, spot } = resolved;
  const hasPicture = picture.state === PictureState.SHOWN && picture.dataUri !== undefined;
  if (!hasPicture) {
    const lookedIn = picture.candidates.length > 0 ? `, looked in ${picture.candidates.join(", ")}` : "";
    return `**${picture.name}**${theme}: ${picture.note}${lookedIn}`;
  }

  const background = backgroundOf(spot.variant);
  const style = background === undefined ? "" : `background-color:${background};`;
  const caption = picture.size === undefined ? picture.name : pictureCaption({
    name: picture.name,
    size: picture.size,
    byteSize: picture.byteSize
  });
  return `<span style="${style}"><img src="${picture.dataUri}"${widthOf(picture.size)} height="${pictureTables.limits.hoverSize}"></span>\n\n${caption}${theme}`;
}

// The hover of one picture; a light or dark taskbar picture shows with its partner of the same object.
function hoverMarkdown({ resolved, target }: {
  resolved: Resolved;
  target: ResolvedPicture;
}) {
  return hoverGroup({
    resolved,
    target
  }).map(({ entry, theme }) => lineOf({
    resolved: entry,
    theme
  })).join("\n\n");
}

// VS Code draws `contentIconPath` at the picture's natural size whatever `width` says, so a picture is handed over
// inside an SVG of the inline size
function beforeOf(resolved: ResolvedPicture) {
  const { picture, spot } = resolved;
  const { inlineSize } = pictureTables.limits;
  const isShown = picture.state === PictureState.SHOWN && picture.dataUri !== undefined;
  const background = isShown ? backgroundOf(spot.variant) : undefined;
  const svg = isShown ? inlinePictureSvg({
    dataUri: picture.dataUri ?? "",
    size: inlineSize
  }) : PLACEHOLDER_SVG;
  return {
    contentIconPath: imageUri(svg),
    width: `${inlineSize}px`,
    height: `${inlineSize}px`,
    margin: INLINE_GAP,
    ...background === undefined ? {} : { backgroundColor: background }
  } satisfies ThemableDecorationAttachmentRenderOptions;
}

function pictureDecorations({ document, resolved }: {
  document: TextDocument;
  resolved: Resolved;
}) {
  return resolved.map(entry => {
    const position = document.positionAt(entry.spot.start);
    return {
      range: new Range(position, position),
      renderOptions: {
        before: beforeOf(entry)
      }
    };
  });
}

function missingWarnings({ document, resolved }: {
  document: TextDocument;
  resolved: Resolved;
}) {
  return resolved.filter(entry => entry.picture.state === PictureState.MISSING).map(entry => {
    const range = new Range(document.positionAt(entry.spot.start), document.positionAt(entry.spot.end));
    const diagnostic = new Diagnostic(range, `Picture file not found: ${entry.picture.name}`, DiagnosticSeverity.Warning);
    diagnostic.source = WARNING_SOURCE;
    return diagnostic;
  });
}

/**
 * The picture previews: the picture beside the path of every prop, option and object key the library types as a
 * picture (found in the shared IDE data), a larger hover with the name, size and, for an .ico, its frames, the light
 * and dark taskbar pictures side by side on their backgrounds, and a warning for a file that is not there.
 * Remote pictures are fetched only with winuiSvelte.previews.remotePictures on, with a timeout, a size cap and an
 * on-disk cache.
 */
export function registerPictureViews(context: ExtensionContext) {
  useEditorTypeScript();
  const type = window.createTextEditorDecorationType({});
  const diagnostics = languages.createDiagnosticCollection("winui-svelte-pictures");
  const cacheFolder = path.join(context.globalStorageUri.fsPath, pictureTables.remote.cacheFolder);
  const remote = createRemotePictures({
    cacheFolder,
    onSettled: refreshAll
  });
  const pictureCache = documentCache({
    compute: async document => isEnabled() ? resolvedPictures({
      text: document.getText(),
      file: document.uri.fsPath,
      isRemoteEnabled: isRemoteEnabled(),
      remote,
      isMarkup: true
    }) : []
  });
  const { refresh, refreshVisible } = scopedRefresh({
    context,
    compute: pictureCache.get,
    apply({ document, result }) {
      const decorations = pictureDecorations({
        document,
        resolved: result
      });
      for (const editor of editorsOf(document)) {
        editor.setDecorations(type, decorations);
      }

      diagnostics.set(
        document.uri, missingWarnings({
          document,
          resolved: result
        })
      );
    }
  });

  registerPictureCompletions({
    context,
    pictures: pictureCache.get,
    async describe(document, value) {
      const picture = await loadPicture({
        value,
        file: document.uri.fsPath,
        root: await projectRootOf(document.uri.fsPath),
        isRemoteEnabled: false,
        remote
      });
      return lineOf({
        resolved: {
          picture,
          spot: {
             value,
             start: 0,
             end: 0,
             variant: Variant.ANY,
             group: 0
          }
        },
        theme: ""
      });
    }
  });

  function refreshAll() {
    pictureCache.clear();
    refreshVisible();
  }

  refreshAll();
  context.subscriptions.push(
    type,
    diagnostics,
    window.onDidChangeVisibleTextEditors(refreshAll),
    workspace.onDidChangeTextDocument(change => refresh(change.document)),
    workspace.onDidChangeConfiguration(event => event.affectsConfiguration(Setting.SECTION) && refreshAll()),
    languages.registerHoverProvider(SVELTE, {
      async provideHover(document, position) {
        const resolved = await pictureCache.get(document);
        const offset = document.offsetAt(position);
        const found = resolved.find(entry => entry.spot.start <= offset && offset <= entry.spot.end);
        const hasNoPicture = found === undefined;
        if (hasNoPicture) {
          return undefined;
        }

        const markdown = new MarkdownString(hoverMarkdown({
          resolved,
          target: found
        }));
        markdown.supportHtml = true;
        const range = new Range(document.positionAt(found.spot.start), document.positionAt(found.spot.end));
        return new Hover(markdown, range);
      }
    })
  );
}
