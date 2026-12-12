import { readdir } from "node:fs/promises";
import path from "node:path";

import { isTypedProp } from "winui-svelte-ide/convert/typed-prop.ts";
import { scanAttributes, scanExpressionAttributes } from "winui-svelte-ide/editing/markup-scan.ts";
import type { AttributeValue } from "winui-svelte-ide/editing/markup-nodes.ts";
import { isWinuiFile, projectRootOf } from "winui-svelte-ide/editing/winui-project.ts";
import { isPictureAttribute, WRAPPER_TYPE } from "winui-svelte-ide/picture-sources/picture-data.ts";
import { Variant } from "winui-svelte-ide/picture-sources/picture-spots.ts";
import { loadPicture } from "winui-svelte-ide/pictures/picture-load.ts";
import type { ResolvedPicture } from "winui-svelte-ide/pictures/picture-resolve.ts";

import { pictureHtml } from "#src/hover/picture-html.ts";
import { remotePictures } from "#src/pictures/remote-pictures.ts";

const PICTURE_FILE = /\.(?:png|jpe?g|gif|webp|avif|bmp|svg|ico)$/iu;
const IGNORED_FOLDERS = new Set(["node_modules", "dist", "build", ".git", ".svelte-kit", ".idea"]);
const MOST_FILES = 200;
const ABOVE_PLATFORM = 100;

async function pictureFiles(root: string) {
  const found: string[] = [];
  const pending = [root];
  while (pending.length > 0 && found.length < MOST_FILES) {
    const folder = pending.shift() ?? root;
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const file = path.join(folder, entry.name);
      const isFolderToEnter = entry.isDirectory() && !IGNORED_FOLDERS.has(entry.name);
      const isPicture = entry.isFile() && PICTURE_FILE.test(entry.name);
      if (isFolderToEnter) {
        pending.push(file);
      } else if (isPicture) {
        found.push(file);
      }
    }
  }

  return found.slice(0, MOST_FILES);
}

function relativeFrom({ document, file }: { document: string; file: string }) {
  const relative = path.relative(path.dirname(document), file).replaceAll("\\", "/");
  return relative.startsWith(".") ? relative : `./${relative}`;
}

const STRING_LITERAL = /(["'`])([^"'`$]*)?/gu;

// The range between the quotes of the string of an expression the offset is in, which may still be unclosed
function stringRangeIn({ found, offset }: { found: AttributeValue; offset: number }) {
  return [...found.value.matchAll(STRING_LITERAL)]
    .map(literal => {
      const start = found.valueStart + literal.index + 1;
      return {
        start,
        end: start + (literal[2] ?? "").length
      };
    })
    .find(range => range.start <= offset && offset <= range.end);
}

function isPictureProp({ found, text, path: file }: { found: AttributeValue; text: string; path: string }) {
  return isTypedProp({
    isOwn: isPictureAttribute(found),
    inputType: WRAPPER_TYPE,
    tag: found.tag,
    attribute: found.attribute,
    documentText: text,
    documentFile: file
  });
}

/**
 * The value the offset is in when its prop's declared type is a picture, between its quotes: the attribute itself
 * (`icon="|"`) or a string of its expression (`icon={cond ? "|" : x}`). A plain string, or any other prop, has none.
 */
async function pictureValueAt({ text, path: file, offset }: { text: string; path: string; offset: number }) {
  const plain = scanAttributes(text).filter(found => found.valueStart <= offset && offset <= found.valueEnd);
  const expressions = scanExpressionAttributes(text).filter(
    found => found.valueStart <= offset && offset <= found.valueEnd
  );
  for (const found of [...plain, ...expressions]) {
    const isExpression = expressions.includes(found);
    const range = isExpression
      ? stringRangeIn({
          found,
          offset
        })
      : {
          start: found.valueStart,
          end: found.valueEnd
        };
    const isPicture =
      range !== undefined &&
      (await isPictureProp({
        found,
        text,
        path: file
      }));
    if (isPicture) {
      return range;
    }
  }

  return undefined;
}

async function describe({ value, document, root }: { value: string; document: string; root: string }) {
  const picture = await loadPicture({
    value,
    file: document,
    root,
    isRemoteEnabled: false,
    remote: remotePictures()
  });
  const resolved: ResolvedPicture = {
    picture,
    spot: {
      value,
      start: 0,
      end: 0,
      variant: Variant.ANY,
      group: 0
    }
  };
  return pictureHtml({
    resolved: [resolved],
    target: resolved
  });
}

/**
 * The project's picture files, relative to the document, in a value the library types as a picture, each with its
 * image in the documentation popup. Nothing in a plain string or any other prop, or in a project that does not use
 * the library.
 */
export async function pictureCompletion({ text, path: document, offset }: { text: string; path: string; offset: number }) {
  const isDependent = await isWinuiFile(document);
  const range = isDependent
    ? await pictureValueAt({
        text,
        path: document,
        offset
      })
    : undefined;
  if (range === undefined) {
    return [];
  }

  const root = await projectRootOf(document);
  const files = await pictureFiles(root);
  return Promise.all(
    files.map(async file => {
      const value = relativeFrom({
        document,
        file
      });
      return {
        label: value,
        detail: "picture",
        documentation: await describe({
          value,
          document,
          root
        }),
        priority: ABOVE_PLATFORM,
        insertText: value,
        replaceStart: range.start,
        replaceEnd: range.end
      };
    })
  );
}
