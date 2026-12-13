import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { parse } from "svelte/compiler";
import type TypeScript from "typescript";

import { releaseOnHotSwap } from "winui-svelte-ide/editing/hot-dispose.ts";

const LIBRARY_TYPES = "winui-svelte/components";
// TypeScript asks for `X.svelte.ts` for a relative `./X.svelte`, and `X.d.svelte.ts` for one a path alias maps
const SHIM_SUFFIXES = [".d.svelte.ts", ".svelte.ts"];
const PROBE_SUFFIX = ".winui-probe.ts";
const PROPS_ALIAS = "__WinuiProps";
const PROPS_RUNE = "$props";
/** The input types winui-svelte exports that a prop is asked about. */
const WANTED_TYPES = ["GlyphInput", "FontFamilyInput"];
/** For each input type, the narrower type a prop declared with only the library's own names (`FluentGlyphName`) holds. */
const NARROW_TYPES = new Map([
  ["GlyphInput", "FluentGlyphValue"],
  ["FontFamilyInput", "FontFamilyName"]
]);
const NARROW_PREFIX = "__WinuiNarrow";

let typescript: typeof TypeScript | undefined;
const sourceFiles = new Map<
  string,
  {
    text: string;
    file: TypeScript.SourceFile;
  }
>();

/**
 * Hands over the TypeScript the prop types are asked of: the editor's own copy, so that the extension does not ship
 * one. Until it is given, no prop of a component of the project has a type.
 */
export function useTypeScript(given: typeof TypeScript) {
  typescript = given;
}

// Each `<script>` block of a component as the Svelte compiler finds it (the markup is not needed): the code between
// its tags, and where that starts in the document
function scriptBlocksOf(source: string) {
  try {
    const { instance, module } = parse(source, { modern: true });
    return [module, instance].flatMap(script => {
      const isAbsent = script === null || script === undefined;
      if (isAbsent) {
        return [];
      }

      const element = source.slice(script.start, script.end);
      const open = element.indexOf(">") + 1;
      return [
        {
          start: script.start + open,
          text: element.slice(open, element.lastIndexOf("</"))
        }
      ];
    });
  } catch {
    return undefined;
  }
}

function scriptsOf(source: string) {
  return scriptBlocksOf(source)
    ?.map(block => block.text)
    .join("\n");
}

/**
 * Where each character of the joined scripts (what the probe holds) sits in the Svelte document: the blocks, in the
 * order they are joined, with the offset each starts at in the probe and in the document.
 */
export function scriptOffsetsOf(source: string) {
  let probeStart = 0;
  return (scriptBlocksOf(source) ?? []).map(block => {
    const entry = {
      probeStart,
      documentStart: block.start,
      length: block.text.length
    };
    probeStart += block.text.length + 1;
    return entry;
  });
}

// The type `$props()` is given in a script: `let { a }: Props = $props()` or `let props: Props = $props()`
function propsTypeOf({ tsApi, script }: { tsApi: typeof TypeScript; script: string }) {
  const file = tsApi.createSourceFile("props.ts", script, tsApi.ScriptTarget.Latest, false, tsApi.ScriptKind.TS);
  let found: string | undefined;
  function visit(node: TypeScript.Node) {
    const isCall =
      tsApi.isVariableDeclaration(node) && node.initializer !== undefined && tsApi.isCallExpression(node.initializer);
    const isRune = isCall && node.initializer?.expression.getText(file) === PROPS_RUNE;
    const call = isRune ? node.initializer : undefined;
    const hasCall = call !== undefined && tsApi.isVariableDeclaration(node);
    if (hasCall) {
      // `: Props = $props()` or `= $props<Props>()`
      found = (node.type ?? call.typeArguments?.[0])?.getText(file);
      return;
    }

    tsApi.forEachChild(node, visit);
  }

  visit(file);
  return found ?? "Record<string, never>";
}

// What TypeScript is shown for a `.svelte` file: its scripts, and a default export of a component of its props, in
// the shape of Svelte's own `Component`
function shimOf({ tsApi, svelteFile }: { tsApi: typeof TypeScript; svelteFile: string }) {
  const script = scriptsOf(readFileSync(svelteFile, "utf8")) ?? "";
  return `${script}\ntype ${PROPS_ALIAS} = ${propsTypeOf({
    tsApi,
    script
  })};\ndeclare const __WinuiComponent: (internals: unknown, props: ${PROPS_ALIAS}) => {};\nexport default __WinuiComponent;\n`;
}

function compilerOptions({ tsApi, documentFile }: { tsApi: typeof TypeScript; documentFile: string }) {
  const configFile = tsApi.findConfigFile(path.dirname(documentFile), tsApi.sys.fileExists);
  const config = configFile === undefined ? undefined : tsApi.readConfigFile(configFile, tsApi.sys.readFile).config;
  const parsed = tsApi.parseJsonConfigFileContent(config ?? {}, tsApi.sys, path.dirname(configFile ?? documentFile));
  return {
    ...parsed.options,
    noEmit: true,
    skipLibCheck: true,
    allowImportingTsExtensions: true,
    allowArbitraryExtensions: true,
    module: parsed.options.module ?? tsApi.ModuleKind.ESNext,
    moduleResolution: parsed.options.moduleResolution ?? tsApi.ModuleResolutionKind.Bundler,
    target: parsed.options.target ?? tsApi.ScriptTarget.ESNext
  };
}

// A host that reads a `.svelte` import as its shim (TypeScript looks for `X.svelte.ts` when resolving `./X.svelte`)
// and the probe from memory; a file it parses once is kept until its text changes
function hostOf({
  tsApi,
  options,
  probe
}: {
  tsApi: typeof TypeScript;
  options: TypeScript.CompilerOptions;
  probe: {
    file: string;
    text: string;
  };
}) {
  const host = tsApi.createCompilerHost(options);
  function shimmedSvelte(file: string) {
    const suffix = SHIM_SUFFIXES.find(each => file.endsWith(each));
    const svelteFile = suffix === undefined ? undefined : `${file.slice(0, -suffix.length)}.svelte`;
    const isShim = svelteFile !== undefined && !existsSync(file) && existsSync(svelteFile);
    return isShim ? svelteFile : undefined;
  }

  function textOf(file: string) {
    if (path.resolve(file) === path.resolve(probe.file)) {
      return probe.text;
    }

    const svelteFile = shimmedSvelte(file);
    return svelteFile === undefined
      ? tsApi.sys.readFile(file)
      : shimOf({
          tsApi,
          svelteFile
        });
  }

  return {
    ...host,
    fileExists: (file: string) =>
      path.resolve(file) === path.resolve(probe.file) ||
      shimmedSvelte(file) !== undefined ||
      tsApi.sys.fileExists(file),
    readFile: textOf,
    getSourceFile(file: string, languageVersion: TypeScript.ScriptTarget | TypeScript.CreateSourceFileOptions) {
      const text = textOf(file);
      if (text === undefined) {
        return undefined;
      }

      const kept = sourceFiles.get(file);
      if (kept?.text === text) {
        return kept.file;
      }

      const parsed = tsApi.createSourceFile(file, text, languageVersion);
      sourceFiles.set(file, {
        text,
        file: parsed
      });
      return parsed;
    }
  } satisfies TypeScript.CompilerHost;
}

// One program for each version of a document, kept while it is asked about; the last one is handed to the next as
// its old program, so that the files no edit touched are not read again
const programs = new Map<
  string,
  {
    text: string;
    program: TypeScript.Program;
  }
>();
let lastProgram: TypeScript.Program | undefined;
// Each program holds the checker of the library's thousands of declarations, so only the document being edited and
// the one before it keep theirs
const KEPT_PROGRAMS = 2;

// Drops the parsed files no kept program reads any more, which would otherwise stay for the life of the process
function evictUnusedSourceFiles() {
  const used = new Set([...programs.values()].flatMap(({ program }) => program.getSourceFiles().map(file => file.fileName)));
  for (const file of sourceFiles.keys()) {
    if (!used.has(file)) {
      sourceFiles.delete(file);
    }
  }
}

releaseOnHotSwap({
  meta: import.meta,
  release() {
    programs.clear();
    sourceFiles.clear();
    lastProgram = undefined;
  }
});

/** How many parsed files the prop-type probe holds, for the test that bounds its memory. */
export function cachedSourceFileCount() {
  return sourceFiles.size;
}

function programOf({
  tsApi,
  documentText,
  documentFile,
  script
}: {
  tsApi: typeof TypeScript;
  documentText: string;
  documentFile: string;
  script: string;
}) {
  const kept = programs.get(documentFile);
  if (kept?.text === documentText) {
    return kept.program;
  }

  const probe = {
    file: `${documentFile}${PROBE_SUFFIX}`,
    text: `${script}\n${WANTED_TYPES.map(name => `type __Winui${name} = import("${LIBRARY_TYPES}").${name};`).join("\n")}
${[...NARROW_TYPES].map(([name, narrow]) => `type ${NARROW_PREFIX}${name} = import("${LIBRARY_TYPES}").${narrow};`).join("\n")}
`
  };
  const options = compilerOptions({
    tsApi,
    documentFile
  });
  const program = tsApi.createProgram({
    rootNames: [probe.file],
    options,
    host: hostOf({
      tsApi,
      options,
      probe
    }),
    ...(lastProgram && {
      oldProgram: lastProgram
    })
  });
  lastProgram = program;
  programs.delete(documentFile);
  programs.set(documentFile, {
    text: documentText,
    program
  });
  for (const file of [...programs.keys()].slice(0, Math.max(0, programs.size - KEPT_PROGRAMS))) {
    programs.delete(file);
  }

  evictUnusedSourceFiles();
  return program;
}

// The props of the component the tag names, from the second parameter of its function, as Svelte 5 types it
function propsOfTag({
  tsApi,
  checker,
  probe,
  tag
}: {
  tsApi: typeof TypeScript;
  checker: TypeScript.TypeChecker;
  probe: TypeScript.SourceFile;
  tag: string;
}) {
  const [name = "", ...members] = tag.split(".");
  const anchor = probe.statements.at(-1) ?? probe;
  const found = checker
    .getSymbolsInScope(anchor, tsApi.SymbolFlags.Value | tsApi.SymbolFlags.Alias)
    .find(each => each.name === name);
  // An import is an alias of what the other module declares
  const isAlias = found !== undefined && (found.flags & tsApi.SymbolFlags.Alias) !== 0;
  const symbol = isAlias ? checker.getAliasedSymbol(found) : found;
  let type = symbol === undefined ? undefined : checker.getTypeOfSymbolAtLocation(symbol, anchor);
  for (const member of members) {
    const property = type?.getProperty(member);
    type = property === undefined ? undefined : checker.getTypeOfSymbol(property);
  }

  const [signature] = type?.getCallSignatures() ?? [];
  const parameter = signature?.parameters.at(-1);
  return parameter === undefined ? undefined : checker.getTypeOfSymbol(parameter);
}

function wantedType({
  tsApi,
  checker,
  probe,
  name
}: {
  tsApi: typeof TypeScript;
  checker: TypeScript.TypeChecker;
  probe: TypeScript.SourceFile;
  name: string;
}) {
  const declaration = probe.statements.find(
    statement => tsApi.isTypeAliasDeclaration(statement) && statement.name.text === `__Winui${name}`
  );
  return declaration === undefined ? undefined : checker.getTypeAtLocation(declaration);
}

/**
 * Whether the prop of a component the document uses is typed with the input type winui-svelte exports
 * (`GlyphInput`): TypeScript is asked, so an alias import, a wrapper and props taken on from another component
 * (`ComponentProps<typeof FontIcon>`) are all followed.
 */
export function propHasLibraryType({
  tag,
  attribute,
  inputType,
  documentText,
  documentFile
}: {
  tag: string;
  attribute: string;
  inputType: string;
  documentText: string;
  documentFile: string;
}) {
  const tsApi = typescript;
  const script = scriptsOf(documentText);
  if (tsApi === undefined || script === undefined) {
    return false;
  }

  const program = programOf({
    tsApi,
    documentText,
    documentFile,
    script
  });
  const checker = program.getTypeChecker();
  const probe = program.getSourceFile(`${documentFile}${PROBE_SUFFIX}`);
  if (probe === undefined) {
    return false;
  }

  const prop = propsOfTag({
    tsApi,
    checker,
    probe,
    tag
  })?.getProperty(attribute);
  if (prop === undefined) {
    return false;
  }

  const wanted = wantedType({
    tsApi,
    checker,
    probe,
    name: inputType
  });
  // A type the package does not export by that name (a generic such as PictureSource) is matched by the name its
  // declaration is written with
  const isUnknownWanted = wanted === undefined || (wanted.flags & tsApi.TypeFlags.Any) !== 0;
  if (isUnknownWanted) {
    const declared = prop.declarations?.find(tsApi.isPropertySignature)?.type;
    return declared !== undefined && checker.getTypeFromTypeNode(declared).aliasSymbol?.name === inputType;
  }

  return typeHasInput({
    tsApi,
    checker,
    probe,
    type: checker.getTypeOfSymbol(prop),
    inputType
  });
}

/**
 * Whether a type is the input type winui-svelte exports (`GlyphInput`), or narrower on purpose: only the library's own
 * names. A plain `string`, `any` and `never` are not.
 */
export function typeHasInput({
  tsApi,
  checker,
  probe,
  type: given,
  inputType
}: {
  tsApi: typeof TypeScript;
  checker: TypeScript.TypeChecker;
  probe: TypeScript.SourceFile;
  type: TypeScript.Type;
  inputType: string;
}) {
  const wanted = wantedType({
    tsApi,
    checker,
    probe,
    name: inputType
  });
  const isUnknownWanted = wanted === undefined || (wanted.flags & tsApi.TypeFlags.Any) !== 0;
  if (isUnknownWanted) {
    return false;
  }

  const type = checker.getNonNullableType(given);
  const isOpen =
    (type.flags & (tsApi.TypeFlags.Any | tsApi.TypeFlags.Unknown | tsApi.TypeFlags.Never | tsApi.TypeFlags.String)) !==
    0;
  if (isOpen) {
    return false;
  }

  // Both ways: a plain `string` takes every name a GlyphInput does, but not its arrays of code points
  if (checker.isTypeAssignableTo(type, wanted) && checker.isTypeAssignableTo(wanted, type)) {
    return true;
  }

  const narrow = narrowType({
    tsApi,
    checker,
    probe,
    name: inputType
  });
  return narrow !== undefined && checker.isTypeAssignableTo(type, narrow);
}

/**
 * The type checker and the probe file (the document's scripts and the wanted types) of a document, or undefined
 * until TypeScript is given. A TypeScript or JavaScript file is its own script.
 */
export function probeOf({
  documentText,
  documentFile,
  isScript
}: {
  documentText: string;
  documentFile: string;
  isScript: boolean;
}) {
  const tsApi = typescript;
  const script = isScript ? documentText : scriptsOf(documentText);
  if (tsApi === undefined || script === undefined) {
    return undefined;
  }

  const program = programOf({
    tsApi,
    documentText,
    documentFile,
    script
  });
  const probe = program.getSourceFile(`${documentFile}${PROBE_SUFFIX}`);
  return probe === undefined
    ? undefined
    : {
        tsApi,
        checker: program.getTypeChecker(),
        probe,
        scriptLength: script.length
      };
}

function narrowType({
  tsApi,
  checker,
  probe,
  name
}: {
  tsApi: typeof TypeScript;
  checker: TypeScript.TypeChecker;
  probe: TypeScript.SourceFile;
  name: string;
}) {
  const declaration = probe.statements.find(
    statement => tsApi.isTypeAliasDeclaration(statement) && statement.name.text === `${NARROW_PREFIX}${name}`
  );
  const narrow = declaration === undefined ? undefined : checker.getTypeAtLocation(declaration);
  const isUnknown = narrow === undefined || (narrow.flags & tsApi.TypeFlags.Any) !== 0;
  return isUnknown ? undefined : narrow;
}
