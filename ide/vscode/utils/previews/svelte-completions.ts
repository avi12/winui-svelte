import { previewMarkdown } from "vscode-svelte/markdown";
import { entriesOf, memberPreviewOf } from "winui-svelte-ide/completions/completions.ts";
import { memberEnumOf } from "winui-svelte-ide/completions/member-context.ts";
import type { MemberEnumName } from "winui-svelte-ide/completions/member-context.ts";
import { spotAt, spotsOf } from "winui-svelte-ide/previews/spots.ts";
import { cursorRowsAt } from "@/utils/previews/cursor-completions.ts";
import { extensions } from "vscode";
import type { CancellationToken, CompletionContext, CompletionItem, CompletionList, ExtensionContext, Position, TextDocument } from "vscode";

const SVELTE_EXTENSION = "svelte.svelte-vscode";

type CompletionResult = CompletionItem[] | CompletionList | null | undefined;
type Provide = (
  document: TextDocument,
  position: Position,
  context: CompletionContext,
  token: CancellationToken,
  next: (document: TextDocument, position: Position, context: CompletionContext, token: CancellationToken) => Promise<CompletionResult> | CompletionResult
) => Promise<CompletionResult> | CompletionResult;

type Resolve = (item: CompletionItem, token: CancellationToken, next: (item: CompletionItem, token: CancellationToken) => Promise<CompletionItem | null | undefined> | CompletionItem | null | undefined) => Promise<CompletionItem | null | undefined> | CompletionItem | null | undefined;

const FOREGROUND = "#ffffff";
// The enum each listed member belongs to: the resolve of an item has no cursor to read it from
const enumOfItems = new WeakMap<CompletionItem, MemberEnumName>();

function enumOfItem(item: CompletionItem) {
  return enumOfItems.get(item);
}

// What the Svelte extension's language client is read as: its `middleware` is read on every request
interface Middleware {
  provideCompletionItem?: Provide | undefined;
  resolveCompletionItem?: Resolve | undefined;
}
interface MiddlewareHolder {
  middleware: Middleware;
}

function isMiddlewareHolder(value: unknown): value is MiddlewareHolder {
  return typeof value === "object" && value !== null && "middleware" in value
    && typeof value.middleware === "object" && value.middleware !== null;
}

function labelOf(item: CompletionItem) {
  return typeof item.label === "string" ? item.label : item.label.label;
}

function memberEnumAt({ document, position }: {
  document: TextDocument;
  position: Position;
}) {
  const line = document.lineAt(position.line).text.slice(0, position.character);
  return memberEnumOf(line);
}

// Gives each member the language server lists the preview of the string form of its value; the items stay its own
function withMemberPreviews({ result, enumName }: {
  result: CompletionResult;
  enumName: MemberEnumName;
}) {
  const items = Array.isArray(result) ? result : result?.items ?? [];
  for (const item of items) {
    enumOfItems.set(item, enumName);
    enrichMember({
      item,
      enumName
    });
  }
}

function enrichMember({ item, enumName }: {
  item: CompletionItem;
  enumName: MemberEnumName;
}) {
  const preview = memberPreviewOf({
    enumName,
    key: labelOf(item),
    foreground: FOREGROUND
  });
  if (preview === undefined) {
    return;
  }

  item.documentation = previewMarkdown(preview.markdown);
  item.detail = preview.detail;
}

/**
 * The names winui-svelte offers where the cursor is in a glyph, color or font value, with their previews; none
 * elsewhere, and none where the cursor is in a name that stands for a value.
 */
async function ownLabels({ document, position }: {
  document: TextDocument;
  position: Position;
}) {
  const cursors = await cursorRowsAt({
    document,
    position
  });
  if (cursors.length > 0) {
    return new Set(cursors.map(row => row.keyword));
  }

  const spot = spotAt({
    spots: await spotsOf({
      text: document.getText(),
      file: document.uri.fsPath
    }),
    offset: document.offsetAt(position)
  });
  const isOwnValue = spot !== undefined && spot.isReference !== true;
  if (!isOwnValue) {
    return undefined;
  }

  const entries = await entriesOf({
    spot,
    foreground: "#ffffff"
  });
  return new Set(entries.map(entry => entry.label));
}

function withoutLabels({ result, labels }: {
  result: CompletionResult;
  labels: Set<string>;
}) {
  if (!result) {
    return result;
  }

  const isList = !Array.isArray(result);
  const items = isList ? result.items : result;
  const kept = items.filter(item => !labels.has(labelOf(item)));
  if (!isList) {
    return kept;
  }

  return {
    ...result,
    items: kept
  };
}

/**
 * Takes out of the Svelte extension's own completions the names winui-svelte offers, with a preview, in the same
 * place: the Svelte language server lists a glyph, a font or a color by name too, and each would show twice. The
 * extension stays on; its other completions are untouched, and a swap or deactivation puts its middleware back.
 */
export async function registerSvelteCompletionDedupe(context: ExtensionContext) {
  const svelte = extensions.getExtension(SVELTE_EXTENSION);
  if (!svelte) {
    return;
  }

  // The Svelte extension marks this export private and may change it: with it gone, nothing is changed
  const exported: unknown = svelte.isActive ? svelte.exports : await svelte.activate();
  const getClient = typeof exported === "object" && exported !== null && "getLanguageServer" in exported ? exported.getLanguageServer : undefined;
  const client: unknown = typeof getClient === "function" ? getClient() : undefined;
  if (!isMiddlewareHolder(client)) {
    return;
  }

  const { middleware } = client;
  const previous = middleware.provideCompletionItem;
  const run: Provide = previous ?? ((document, position, completionContext, token, proceed) => proceed(document, position, completionContext, token));
  middleware.provideCompletionItem = async (document, position, completionContext, token, next) => {
    const result = await run(document, position, completionContext, token, next);
    const enumName = memberEnumAt({
      document,
      position
    });
    if (enumName !== undefined) {
      withMemberPreviews({
        result,
        enumName
      });
      return result;
    }

    const labels = await ownLabels({
      document,
      position
    });
    return labels === undefined ? result : withoutLabels({
      result,
      labels
    });
  };
  // A member resolves lazily, and the language server's answer would replace the preview
  const previousResolve = middleware.resolveCompletionItem;
  const resolve: Resolve = previousResolve ?? ((item, token, proceed) => proceed(item, token));
  middleware.resolveCompletionItem = async (item, token, next) => {
    const resolved = await resolve(item, token, next);
    // The language client answers with a new object, so the enum is read from the item that was asked about
    const enumName = resolved === null || resolved === undefined ? undefined : enumOfItem(item);
    if (resolved && enumName !== undefined) {
      enrichMember({
        item: resolved,
        enumName
      });
    }

    return resolved;
  };
  context.subscriptions.push({
    dispose() {
      // Only if nothing else wrapped it since
      middleware.provideCompletionItem = previous;
      middleware.resolveCompletionItem = previousResolve;
    }
  });
}
