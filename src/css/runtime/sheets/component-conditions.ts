import { resolveSupports } from "#src/css/conditions/supports/resolve-supports.js";
import type { ProblemsOf } from "#src/css/conditions/supports/supports.js";
import { templateAst } from "#src/css/parse/syntax/template-ast.js";
import { positionAt } from "#src/css/validate/diagnostic.js";
import { type Diagnostic, SEVERITY_ERROR } from "#src/css/translate/types.js";

// The `@supports` of a component's `<style>`, answered before the markup is
// matched against its rules: a rule that stays is then like any other.

const AT_SUPPORTS = /@supports/iu;

function styleOf(source: string) {
  try {
    return templateAst(source).css?.content ?? null;
  } catch {
    // Svelte reports a component it cannot read
    return null;
  }
}

/**
 * The component with every `@supports` of its `<style>` answered: the rules of
 * one that holds stay, the others are blanked, and every position is as it was.
 */
export function withSupportsAnswered({ source, file, problemsOf }: {
  source: string;
  file: string;
  problemsOf: ProblemsOf;
}) {
  const style = AT_SUPPORTS.test(source) ? styleOf(source) : null;
  const isUnconditional = style === null;
  if (isUnconditional) {
    return {
      source,
      diagnostics: []
    };
  }

  const { css, problems } = resolveSupports({
    css: source.slice(style.start, style.end),
    problemsOf
  });
  return {
    source: source.slice(0, style.start) + css + source.slice(style.end),
    diagnostics: problems.map(({ message, offset }) => {
      const { line, column } = positionAt({
        source,
        character: style.start + offset
      });
      return {
        severity: SEVERITY_ERROR,
        message,
        file,
        at: {
          line,
          column: column + 1
        }
      } satisfies Diagnostic;
    })
  };
}
