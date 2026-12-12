import { CompletionItem, CompletionItemKind, languages, MarkdownString, Range, workspace } from "vscode";
import type { ExtensionContext, TextDocument } from "vscode";
import type { ResolvedPicture } from "winui-svelte-ide/pictures/picture-resolve.ts";
import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import path from "node:path";

const SVELTE = { language: SVELTE_LANGUAGE };
const PICTURE_FILES = "**/*.{png,jpg,jpeg,gif,webp,avif,bmp,svg,ico}";
const IGNORED_FOLDERS = "**/{node_modules,dist,build,.git,.svelte-kit}/**";
const MOST_FILES = 500;
const documents = new WeakMap<CompletionItem, TextDocument>();
const QUOTES = ["\"", "'", "`"];

interface Source {
  /** The pictures of a document the library types as a picture: where the previews are drawn. */
  pictures: (document: TextDocument) => Promise<ResolvedPicture[]>;
  /** The hover text of one picture value, with its image. */
  describe: (document: TextDocument, value: string) => Promise<string>;
}

function relativeFrom({ document, file }: {
  document: TextDocument;
  file: string;
}) {
  const relative = path.relative(path.dirname(document.uri.fsPath), file).replaceAll("\\", "/");
  return relative.startsWith(".") ? relative : `./${relative}`;
}

/**
 * Offers the picture files of the project in a value the library types as a picture, each with its image in the
 * details pane. Only where the type says it is a picture: a plain string, or any other prop, is left alone.
 */
export function registerPictureCompletions({ context, pictures, describe }: Source & {
  context: ExtensionContext;
}) {
  context.subscriptions.push(
    languages.registerCompletionItemProvider(SVELTE, {
      async provideCompletionItems(document, position) {
        const offset = document.offsetAt(position);
        const found = (await pictures(document)).find(({ spot }) => spot.start <= offset && offset <= spot.end);
        if (found === undefined) {
          return undefined;
        }

        // The value's own range, without a quote around it
        const text = document.getText(new Range(document.positionAt(found.spot.start), document.positionAt(found.spot.end)));
        const hasQuote = QUOTES.includes(text.charAt(0));
        const start = document.positionAt(found.spot.start + (hasQuote ? 1 : 0));
        const hasClosingQuote = hasQuote && QUOTES.includes(text.charAt(text.length - 1));
        const end = document.positionAt(found.spot.end - (hasClosingQuote ? 1 : 0));
        const range = new Range(start, end);
        const files = await workspace.findFiles(PICTURE_FILES, IGNORED_FOLDERS, MOST_FILES);
        return files.map(uri => {
          const value = relativeFrom({
            document,
            file: uri.fsPath
          });
          const item = new CompletionItem(value, CompletionItemKind.File);
          item.range = range;
          item.insertText = value;
          item.detail = "picture";
          item.sortText = value;
          documents.set(item, document);
          return item;
        });
      },
      async resolveCompletionItem(item) {
        const document = documents.get(item);
        const value = typeof item.label === "string" ? item.label : item.label.label;
        if (document === undefined) {
          return item;
        }

        const markdown = new MarkdownString(await describe(document, value));
        markdown.supportHtml = true;
        item.documentation = markdown;
        return item;
      }
    }, "\"", "'", "/")
  );
}
