import { previewMarkdown } from "vscode-svelte/markdown";
import { entriesOf, memberPreviewOf } from "winui-svelte-ide/completions/completions.ts";
import { memberEnumOf } from "winui-svelte-ide/completions/member-context.ts";
import type { MemberEnumName } from "winui-svelte-ide/completions/member-context.ts";
import { spotAt, spotsOf } from "winui-svelte-ide/previews/spots.ts";
import { cursorRowsAt } from "@/utils/previews/cursor-completions.ts";
import { hookSvelteCompletions } from "vscode-svelte/svelte-completions";
import type { SvelteCompletions } from "vscode-svelte/svelte-completions";
import type { CompletionItem, ExtensionContext, Position, TextDocument } from "vscode";

type CompletionResult = SvelteCompletions;
const FOREGROUND = "#ffffff";
// The enum each listed member belongs to: the resolve of an item has no cursor to read it from
const enumOfItems = new WeakMap<CompletionItem, MemberEnumName>();

function enumOfItem(item: CompletionItem) {
  return enumOfItems.get(item);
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
 * place: the Svelte language server lists a glyph, a font or a color by name too, and each would show twice. A member
 * of a library enum keeps its preview after the server resolves it. Joined through vscode-svelte's hook.
 */
export async function registerSvelteCompletionDedupe(context: ExtensionContext) {
  const joined = await hookSvelteCompletions({
    async provide({ document, position, result }) {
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
    },
    // The language client answers with a new object, so the enum is read from the row that was asked about
    resolve({ asked, resolved }) {
      const enumName = enumOfItem(asked);
      if (enumName !== undefined) {
        enrichMember({
          item: resolved,
          enumName
        });
      }
    }
  });
  if (joined !== undefined) {
    context.subscriptions.push(joined);
  }
}
