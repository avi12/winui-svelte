import { inlinePictureSvg, pictureCaption, PLACEHOLDER_SVG } from "winui-svelte-ide/pictures/picture-image.ts";
import { PictureState } from "winui-svelte-ide/pictures/picture-load.ts";
import { backgroundOf, hoverGroup } from "winui-svelte-ide/pictures/picture-resolve.ts";
import type { ResolvedPicture } from "winui-svelte-ide/pictures/picture-resolve.ts";
import { pictureTables } from "winui-svelte-ide/picture-sources/picture-spec.ts";
import { imageUri } from "./image-uri.ts";
import { Setting } from "@/utils/ids.ts";
import {
  Diagnostic,
  DiagnosticSeverity,
  Hover,
  MarkdownString,
  Range,
  workspace
} from "vscode";
import type { Position, TextDocument, ThemableDecorationAttachmentRenderOptions } from "vscode";

const PICTURES = "picture";
const REMOTE_PICTURES = "remotePictures";
const INLINE_GAP = "0 3px 0 0";
const WARNING_SOURCE = "winui-svelte";

type Resolved = ResolvedPicture[];

function configuration() {
  return workspace.getConfiguration(Setting.SECTION);
}

export function isEnabled() {
  return configuration().get<boolean>(`${Setting.PREVIEWS}.${PICTURES}`, true);
}

export function isRemoteEnabled() {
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

export function lineOf({ resolved, theme }: {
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
export function hoverMarkdown({ resolved, target }: {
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

export function pictureDecorations({ document, resolved }: {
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

export function missingWarnings({ document, resolved }: {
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

/** The hover of the picture value at a position: its image, name and size, and the partner of a taskbar picture. */
export function pictureHover({ document, position, resolved }: {
  document: TextDocument;
  position: Position;
  resolved: Resolved;
}) {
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
  return new Hover(markdown, new Range(document.positionAt(found.spot.start), document.positionAt(found.spot.end)));
}
