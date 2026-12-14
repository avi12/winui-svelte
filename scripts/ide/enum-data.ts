import { memberSentenceOf, setPageOf } from "./enum-docs.ts";
import { sourceProgram } from "./source-program.ts";
import path from "node:path";
import typescript from "typescript";

// Every closed set `winui-svelte/enums` exports, a WinUI enum or a package's
// `as const` object: its members with their value and the first sentence of
// the documentation they carry.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const ENUMS_FILE = path.join(PACKAGE_ROOT, "src", "enums.ts");
// The theme brushes are completed as the resources a `var(--name)` names.
const LEFT_OUT = new Set(["ThemeBrush"]);
const SENTENCE_END = /(?<=[.!?])\s/u;
// A WinRT enum's binding sits at `bindings/<namespace path>/<Name>`, which names its type
const BINDING_PATH = /\/bindings\/(?<path>.+?)(?:\.d)?\.[jt]s$/u;
// The namespaces' own casing, which the binding folders lowercase
const NAMESPACE_CASING = new Map([["microsoft", "Microsoft"], ["windows", "Windows"], ["ui", "UI"], ["xaml", "Xaml"]]);

function namespacePartOf(part: string) {
  return NAMESPACE_CASING.get(part) ?? `${part.charAt(0).toUpperCase()}${part.slice(1)}`;
}

// The full WinRT name of an enum (`Microsoft.UI.Xaml.TextReadingOrder`), from where its binding is declared; a set
// the package declares itself has none
function winrtTypeOf(symbol: typescript.Symbol) {
  const file = symbol.declarations?.[0]?.getSourceFile().fileName ?? "";
  const parts = BINDING_PATH.exec(file)?.groups?.["path"]?.split("/");
  const name = parts?.pop();
  return parts === undefined || name === undefined ? undefined : [...parts.map(namespacePartOf), name].join(".");
}

function firstSentence(text: string) {
  const oneLine = text.replaceAll(/\s+/gu, " ").trim();
  return oneLine.split(SENTENCE_END)[0] ?? "";
}

function literalValueOf(type: typescript.Type) {
  const isLiteral = type.isStringLiteral() || type.isNumberLiteral();
  return isLiteral ? type.value : undefined;
}

function memberOf({ checker, symbol, set }: {
  checker: typescript.TypeChecker;
  symbol: typescript.Symbol;
  set: string;
}) {
  const value = literalValueOf(checker.getTypeOfSymbol(symbol));
  const hasNoValue = value === undefined;
  if (hasNoValue) {
    return [];
  }

  const documented = firstSentence(typescript.displayPartsToString(symbol.getDocumentationComment(checker)));
  const description = documented === "" ? memberSentenceOf({
    set,
    member: {
      name: symbol.name,
      value
    }
  }) ?? "" : documented;
  return [{
    name: symbol.name,
    value,
    ...description !== "" && {
      description
    }
  }];
}

/** The closed sets of `winui-svelte/enums`, each with its members in the order they are declared. */
export function enumData() {
  const program = sourceProgram([ENUMS_FILE]);
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(ENUMS_FILE);
  const module = source === undefined ? undefined : checker.getSymbolAtLocation(source);
  const isModule = module !== undefined;
  if (!isModule) {
    throw new Error(`${ENUMS_FILE} is not a module`);
  }

  return checker.getExportsOfModule(module).flatMap(exported => {
    const symbol = exported.flags & typescript.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
    const isVariable = (symbol.flags & typescript.SymbolFlags.Variable) !== 0;
    const isSet = isVariable && !LEFT_OUT.has(exported.name);
    if (!isSet) {
      return [];
    }

    const members = checker.getPropertiesOfType(checker.getTypeOfSymbol(symbol)).flatMap(member => memberOf({
      checker,
      symbol: member,
      set: exported.name
    }));
    const hasMembers = members.length > 0;
    const type = winrtTypeOf(symbol);
    const page = setPageOf(exported.name);
    return hasMembers ? [{
      name: exported.name,
      ...type !== undefined && {
        type
      },
      ...page !== undefined && {
        page
      },
      isNumeric: typeof members[0]?.value === "number",
      members
    }] : [];
  });
}
