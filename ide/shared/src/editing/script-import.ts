import { type AST, parse } from "svelte/compiler";

/** What to import: a component's name from a module, as a named or the default import. */
export interface ImportRequest {
  name: string;
  from: string;
  /** `true` for `import Name from "from"`. */
  isDefault?: boolean | undefined;
}

const INDENT = "  ";

function isImported({ root, name }: {
  root: AST.Root;
  name: string;
}) {
  return [root.module, root.instance].some(script => script?.content.body.some(statement => statement.type === "ImportDeclaration"
    && statement.specifiers.some(specifier => specifier.local.name === name)));
}

// The offset right after the `>` that closes the opening `<script ...>`, past the attributes the compiler found
function openingEnd({ text, instance }: {
  text: string;
  instance: AST.Script;
}) {
  const afterAttributes = instance.attributes.at(-1)?.end ?? instance.start + "<script".length;
  return text.indexOf(">", afterAttributes) + 1;
}

/**
 * Where and what to insert to import a component, read from the file as the Svelte compiler parses it: at the start of
 * the instance `<script>`, or in a new `<script>` at the top when there is none. Nothing when a script already imports
 * the name, or when the file does not parse.
 * @example
 * importInsertOf({ text: "<p />", request: { name: "Card", from: "lib" } })?.offset; // 0
 * importInsertOf({ text: '<script>import { Card } from "lib";</script>', request: { name: "Card", from: "lib" } }); // undefined
 * importInsertOf({ text: "<script>\n</script>", request: { name: "Card", from: "lib" } })?.offset; // 8
 */
export function importInsertOf({ text, request, eol = "\n" }: {
  text: string;
  request: ImportRequest;
  eol?: string;
}) {
  try {
    const root = parse(text, {
      modern: true,
      loose: true
    });
    if (isImported({
      root,
      name: request.name
    })) {
      return undefined;
    }

    const { name, from, isDefault } = request;
    const statement = isDefault ? `import ${name} from "${from}";` : `import { ${name} } from "${from}";`;
    const { instance } = root;
    return instance === null || instance === undefined ? {
      offset: 0,
      text: `<script>${eol}${INDENT}${statement}${eol}</script>${eol}${eol}`
    } : {
      offset: openingEnd({
        text,
        instance
      }),
      text: `${eol}${INDENT}${statement}`
    };
  } catch {
    return undefined;
  }
}
