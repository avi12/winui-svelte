
import { classHosts, classNamesOf } from "#src/references/class-hosts.ts";
import { styleClasses } from "#src/references/style-classes.ts";
import { isOffsetIn } from "winui-svelte-ide/editing/offset-range.ts";

const SELECTOR_DOT = ".";

function firstRuleOfEach(text: string) {
  const rules = new Map<
    string,
    {
      start: number;
      end: number;
    }
  >();
  for (const rule of styleClasses(text)) {
    if (!rules.has(rule.name)) {
      rules.set(rule.name, rule);
    }
  }

  return rules;
}

/**
 * Links each class name a component's markup uses to the first rule of that name in the file's `<style>`; a name with
 * no rule is not linked. The target takes the selector's dot, so the IDE resolves it to the CSS class, and renaming
 * either side renames the other.
 */
export function componentClassReferences({ text, path }: { text: string; path: string }) {
  const rules = firstRuleOfEach(text);
  return classHosts(text)
    .flatMap(host => classNamesOf(host))
    .flatMap(({ name, start, end }) => {
      const rule = rules.get(name);
      return rule === undefined
        ? []
        : [
            {
              start,
              end,
              target: {
                path,
                start: rule.start - SELECTOR_DOT.length,
                end: rule.end
              },
              canRename: true
            }
          ];
    });
}

/** The class names the file's `<style>` has rules for, offered where the caret is in the class value of a component. */
export function componentClassCompletion({ text, offset }: { text: string; offset: number }) {
  const host = classHosts(text).find(({ start, end }) => isOffsetIn({
    start,
    end,
    offset
  }));
  if (host === undefined) {
    return [];
  }

  const written = classNamesOf(host).find(({ start, end }) => isOffsetIn({
    start,
    end,
    offset
  }));
  const replaceStart = written?.start ?? offset;
  const replaceEnd = written?.end ?? offset;
  return [...new Set(styleClasses(text).map(({ name }) => name))].map(name => ({
    label: name,
    detail: "class",
    insertText: name,
    replaceStart,
    replaceEnd
  }));
}
