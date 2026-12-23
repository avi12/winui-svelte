import typescript from "typescript";

/**
 * WebStorm reads a string that starts with a tag as HTML, and the script in it
 * as JavaScript: the Svelte components the tests keep in strings, and the
 * markup the generator writes, are then code in a language they are not. What
 * it says of the text of such a string is not about this repository's code;
 * what it says of the expressions in a template's `${}` still is.
 */
const MARKUP_START = /^\s*</u;

// The string a node is the text of, whole or as a piece of a template.
function textAround(node: typescript.Node) {
  if (typescript.isStringLiteralLike(node)) {
    return node.text;
  }

  if (typescript.isTemplateHead(node)) {
    return node.text;
  }

  const isLaterPiece = typescript.isTemplateMiddle(node) || typescript.isTemplateTail(node);
  return isLaterPiece ? node.parent.parent.head.text : "";
}

/**
 * Whether a place in a TypeScript file is inside the text of a string that holds markup.
 *
 * @param options - The file's name and text, and the place, counted from 1 as an IDE counts.
 */
export function isInMarkupString({ file, source, line, column }: {
  readonly file: string;
  readonly source: string;
  readonly line: number;
  readonly column: number;
}) {
  const parsed = typescript.createSourceFile(file, source, typescript.ScriptTarget.Latest, true);
  const isInFile = line >= 1 && line <= parsed.getLineStarts().length;
  if (!isInFile) {
    return false;
  }

  const position = parsed.getPositionOfLineAndCharacter(line - 1, 0) + column - 1;
  let deepest: typescript.Node = parsed;
  let next: typescript.Node | undefined = parsed;
  while (next !== undefined) {
    deepest = next;
    next = typescript.forEachChild(deepest, child => {
      const isAround = child.getStart(parsed) <= position && position < child.getEnd();
      return isAround ? child : undefined;
    });
  }

  return MARKUP_START.test(textAround(deepest));
}
