import { cssValuePictures } from "vscode-svelte/css-values";
import { previewMarkdown } from "vscode-svelte/markdown";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { PreviewFeature } from "winui-svelte-ide/previews/css-previews.ts";
import { imageOf } from "winui-svelte-ide/previews/preview.ts";
import { Setting, SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { Hover, languages, Range, workspace } from "vscode";
import type { ExtensionContext, Position, TextDocument } from "vscode";

const STYLE_LANGUAGES = ["css", "scss", "less", SVELTE_LANGUAGE];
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

async function hover({ document, position }: { document: TextDocument; position: Position }) {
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
      item.start <= offset &&
      offset <= item.end &&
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

/**
 * The drawing of a CSS value in the hover: gradients, `box-shadow` and `text-shadow`, `transform`, `filter`,
 * `clip-path`, easings, and the `font` shorthand and font families set in their own font, in `.css`, `.scss`, `.less`,
 * a Svelte `<style>` block and a `style` attribute. VS Code's own CSS hover shows only text and a link to MDN.
 */
export function registerCssValueHover(context: ExtensionContext) {
  context.subscriptions.push(
    languages.registerHoverProvider(STYLE_LANGUAGES, {
      provideHover: (document, position) =>
        hover({
          document,
          position,
        }),
    }),
  );
}
