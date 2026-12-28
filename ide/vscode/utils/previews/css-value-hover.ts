import { cssValuePictures } from "vscode-svelte/css-values";
import { previewMarkdown } from "vscode-svelte/markdown";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { PreviewFeature } from "winui-svelte-ide/previews/css-previews.ts";
import { imageOf } from "winui-svelte-ide/previews/preview.ts";
import { Setting, SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { Hover, Range, workspace } from "vscode";
import type { Position, TextDocument } from "vscode";
import { isOffsetIn } from "winui-svelte-ide/editing/offset-range.ts";

export const STYLE_LANGUAGES = ["css", "scss", "less", SVELTE_LANGUAGE];
const DRAWING_SCALE = 4;
// the easing curve in a Svelte file is drawn by the CSS previews, which also draw the timeline
const DRAWN_ELSEWHERE = new Set([
  "transition",
  "transition-timing-function",
  "animation",
  "animation-timing-function",
]);

function isEnabled() {
  return workspace
    .getConfiguration(Setting.SECTION)
    .get<boolean>(`${Setting.PREVIEWS}.${PreviewFeature.VALUE}`, true);
}

export async function hover({ document, position }: { document: TextDocument; position: Position }) {
  const isOff = !isEnabled() || !(await isWinuiFile(document.uri.fsPath));
  if (isOff) {
    return undefined;
  }

  const offset = document.offsetAt(position);
  const isSvelte = document.languageId === SVELTE_LANGUAGE;
  const picture = cssValuePictures({
    text: document.getText(),
    path: document.uri.fsPath,
    scale: DRAWING_SCALE,
  }).find(
    (item) =>
      isOffsetIn({
        start: item.start,
        end: item.end,
        offset
      }) &&
      !(isSvelte && DRAWN_ELSEWHERE.has(item.property)),
  );
  if (picture === undefined) {
    return undefined;
  }

  const markdown = previewMarkdown(
    `${imageOf({
      svg: picture.svg,
      alt: picture.property,
    })}\n\n\`${picture.property}\` drawn`,
  );
  return new Hover(
    markdown,
    new Range(document.positionAt(picture.start), document.positionAt(picture.end)),
  );
}
