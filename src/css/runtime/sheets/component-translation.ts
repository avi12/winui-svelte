import { DerivedMap } from "#src/runtime/derived-map.js";
import type { ResourceCatalogue } from "./resources.ts";
import type { SheetModuleInput } from "./sheet-module.ts";
import { withSupportsAnswered } from "./component-conditions.ts";
import { createImportReader, isUpToDate } from "./import-reader.ts";
import { sharedStylesheetsOf, withSharedResources } from "./shared-sheets.ts";
import type { SheetScope } from "#src/css/conditions/scope/sheet-scope.js";
import { withInstancesAsElements } from "#src/css/relational/selectors/scope.js";
import { resolveRelationalSelectors } from "#src/css/relational/relational.js";
import { errorsOf, translateStyleSheet } from "#src/css/translate/translate.js";
import { type Diagnostic, SEVERITY_WARNING } from "#src/css/translate/types.js";
import { acceptUsing } from "#src/vite/ecmascript/using-syntax.js";
import type { CompileOptions, Warning } from "svelte/compiler";
import { compile } from "svelte/compiler";

// A component's `<style>` as the build reads it: its conditions answered, its
// selectors matched against the markup, scoped by Svelte, then translated.

const UNUSED_SELECTOR = "css_unused_selector";

/** Names the stylesheets the build asks itself about. */
const PROBE = "@supports";

/** What to translate: a component's source, and the names it goes by. */
export type ComponentInput = Omit<SheetModuleInput, "hotRoot" | "runtimeModule">;

const TRANSLATION_CACHE_SIZE = 64;

interface CachedTranslation {
  /** The stylesheets it read, with what they said. */
  reads: readonly ReadonlyMap<string, string | null>[];
  resources: ResourceCatalogue;
  compilerOptions: CompileOptions | undefined;
  translation: ReturnType<typeof translateUncached>;
}

const translations = new DerivedMap<string, CachedTranslation>();

// A property some elements have only, or that a container sets for what it
// holds, is asked about in each of these: one that takes it is enough.
const PROBED_MARKUP = [
  "<grid class=\"x\"><border class=\"y\"></border><text-block class=\"t\" text=\"a\"></text-block></grid>",
  "<grid class=\"wsc-probe\"><border class=\"x\"></border></grid>",
  "<stack-panel class=\"wsc-probe\"><border class=\"x\"></border></stack-panel>"
];
const PROBED_CONTAINER = ".wsc-probe { display: flex }";
const answers = new WeakMap<ResourceCatalogue, Map<string, readonly string[]>>();

function errorMessages(diagnostics: readonly Diagnostic[]) {
  return errorsOf({ diagnostics: [...diagnostics] }).map(({ message }) => message);
}

// What the build says of a stylesheet: alone, then in a component, whose markup decides about more.
function problemsInComponent({ css, resources }: {
  css: string;
  resources: ResourceCatalogue;
}) {
  const known = answers.get(resources) ?? new Map<string, readonly string[]>();
  answers.set(resources, known);
  const answered = known.get(css);
  const isAnswered = answered !== undefined;
  if (isAnswered) {
    return answered;
  }

  let problems: readonly string[] = errorMessages(
    translateStyleSheet({
      file: PROBE,
      css,
      resources
    }).diagnostics
  );
  for (const markup of PROBED_MARKUP) {
    const isTaken = problems.length === 0;
    if (isTaken) {
      break;
    }

    const translation = translateUncached({
      filename: "probe.svelte",
      sheetId: PROBE,
      source: `${markup}<style>${PROBED_CONTAINER} ${css}</style>`,
      resources
    });
    problems = errorMessages(translation?.diagnostics ?? []);
  }

  known.set(css, problems);
  return problems;
}

/**
 * The component with every `@supports` of its `<style>` answered by what this
 * build does with the declaration, selector or at-rule it asks about, at the
 * same length and lines; `diagnostics` are the conditions that cannot be read.
 */
export function answeredComponent({ source, file, resources }: {
  source: string;
  file: string;
  resources: ResourceCatalogue;
}) {
  return withSupportsAnswered({
    source,
    file,
    problemsOf: css => problemsInComponent({
      css,
      resources
    })
  });
}

// Svelte's own report of a rule that matches no element or component instance.
function unusedSelectors({ warnings, file }: {
  warnings: readonly Warning[];
  file: string;
}) {
  return warnings.map(({ message, start }) => ({
    severity: SEVERITY_WARNING,
    message,
    file,
    at: {
      line: start?.line ?? 1,
      column: (start?.column ?? 0) + 1
    }
  }));
}

/**
 * The messages of Svelte's `css_unused_selector` warnings for a component read
 * with its instances as elements: what remains unused once a rule may match
 * `<TextBlock class="title">`. The plain compiler, which `svelte-check` and the
 * editor run, cannot see those instances and warns for every such rule.
 */
export function unusedSelectorMessages(input: {
  source: string;
  filename: string;
}) {
  return unusedWarnings(input).map(({ message }) => message);
}

// Svelte's verdict on the component as the author wrote it, instances read as elements: the
// selectors are the author's own, never the generated classes the relational pass puts in their place.
function unusedWarnings({ source, filename }: {
  source: string;
  filename: string;
}) {
  acceptUsing();
  return compile(withInstancesAsElements(source), {
    runes: true,
    filename,
    generate: "client",
    css: "external",
    warningFilter: ({ code }) => code === UNUSED_SELECTOR
  }).warnings;
}

/**
 * Translates a component's `<style>` the way the build does (relational
 * selectors resolved, Svelte compiling and scoping the CSS, then the
 * translation); null when the component has none. The one place the
 * validator and the build share, so they cannot disagree. `markup` is the
 * component as the translation read it, relational selectors resolved.
 */
export function translateComponent(input: ComponentInput) {
  const shared = sharedStylesheetsOf(input);
  const key = [input.filename, input.sheetId, input.source, ...shared.map(sheet => sheet.css)].join("|");
  const cached = translations.get(key);
  const isCached = cached?.resources === input.resources && cached.compilerOptions === input.compilerOptions && cached.reads.every(isUpToDate);
  if (isCached) {
    return cached.translation;
  }

  const { resources, scopes, reads } = withSharedResources({
    resources: input.resources,
    shared
  });
  const translation = translateUncached({
    ...input,
    resources,
    scopes
  });
  translations.delete(key);
  translations.set(key, {
    reads: translation === null ? reads : [...reads, translation.reads],
    resources: input.resources,
    compilerOptions: input.compilerOptions,
    translation
  });
  const isFull = translations.size > TRANSLATION_CACHE_SIZE;
  if (isFull) {
    translations.delete(translations.keys().next().value ?? key);
  }

  return translation;
}

// What is wrong before the stylesheet is translated: nothing is known of its rules.
function untranslated({ source, diagnostics }: {
  source: string;
  diagnostics: Diagnostic[];
}) {
  return {
    sheet: null,
    fontFaces: [],
    imports: [],
    reads: new Map<string, string | null>(),
    fileOf: () => undefined,
    markup: source,
    diagnostics
  };
}

function translateUncached(input: ComponentInput & {
  /** What the stylesheets it imports from the script declare. */
  scopes?: readonly SheetScope[];
}) {
  const answered = answeredComponent({
    source: input.source,
    file: input.sheetId,
    resources: input.resources
  });
  const isUnreadable = answered.diagnostics.length > 0;
  if (isUnreadable) {
    return untranslated(answered);
  }

  const relational = resolveRelationalSelectors({
    source: answered.source,
    file: input.sheetId
  });
  const hasRelationalErrors = errorsOf(relational).length > 0;
  if (hasRelationalErrors) {
    return untranslated({
      source: input.source,
      diagnostics: relational.diagnostics
    });
  }

  acceptUsing();
  const result = compile(withInstancesAsElements(relational.source), {
    runes: true,
    ...input.compilerOptions,
    filename: input.filename,
    generate: "client",
    css: "external",
    warningFilter: ({ code }) => code === UNUSED_SELECTOR
  });
  const css = result.css;
  const hasStyles = css !== null && css.code.trim() !== "";
  if (!hasStyles) {
    return null;
  }

  const imports = createImportReader(input);
  const translation = translateStyleSheet({
    file: input.sheetId,
    css: css.code,
    map: css.map,
    resources: input.resources,
    scopes: input.scopes,
    imports
  });
  return {
    ...translation,
    reads: imports.reads,
    markup: relational.source,
    diagnostics: [...relational.diagnostics, ...unusedSelectors({
      warnings: unusedWarnings({
        source: answered.source,
        filename: input.filename
      }),
      file: input.sheetId
    }), ...translation.diagnostics]
  };
}
