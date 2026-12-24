import { withAttachedOwners } from "./attached-owners.ts";
import { describeError, errorOf } from "./diagnostics.ts";
import { templateAst } from "#src/css/parse/syntax/template-ast.js";
import { compileSheetModule, scopedMarkup, SheetError } from "#src/css/runtime/sheets/sheet-module.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { stripTypes } from "#src/runtime/strip-types.js";
import { refuseInstanceUsing } from "#src/vite/ecmascript/instance-using.js";
import { acceptUsing } from "#src/vite/ecmascript/using-syntax.js";
import path from "node:path";
import type { CompileOptions as SvelteCompileOptions } from "svelte/compiler";
import { compile, compileModule } from "svelte/compiler";
import { z } from "zod";

const COMPONENT_EXTENSION = ".svelte";
const TYPESCRIPT_RUNES_EXTENSION = ".svelte.ts";
const RUNES_MODULE = /\.svelte\.[jt]s$/u;
const WINUI_CSS_RUNTIME = "winui-svelte/css";
const resources = loadWinuiCatalogue();
// What Svelte warns about markup written for HTML: WinUI's tags are not
// HTML's, so a self-closing <grid />, an unknown attribute or a click on a
// <border> is not a mistake.
const HTML_ONLY_WARNING = /^(?:a11y_|element_invalid_self_closing_tag$|attribute_illegal_colon$|attribute_avoid_is$|attribute_invalid_property_name$|css_unused_selector$)/u;

/**
 * What every component is compiled with, whoever compiles it: for the
 * client, whose runtime draws through the tree (see `installDom`), with
 * the scoping class the component's `<style>` rules name.
 */
export const WINUI_COMPILE_OPTIONS = {
  generate: "client",
  warningFilter: ({ code }) => !HTML_ONLY_WARNING.test(code)
} satisfies SvelteCompileOptions;

/**
 * How `.svelte` components (and the `.svelte.ts` modules that use runes)
 * become JavaScript where Vite is not in the way: a bundler building a
 * release (esbuild) and tests. The dev server does the same through the Vite
 * plugin (`plugin.ts`).
 */
export interface CompileOptions {
  /** Sheet ids and their diagnostics are paths relative to this. */
  root?: string;
  /** The module that exports registerStyleSheet, as the compiled component imports it. */
  cssRuntime?: string;
  /** The module that exports enableElementAnimation, as a component that uses a transition imports it. */
  animationRuntime?: string;
  /** The module that exports enableElementEffects, as a component that uses the blur or draw transition imports it. */
  effectsRuntime?: string;
  /** The module that exports enableElementStyling, as a module that writes a class or a style imports it. */
  stylingRuntime?: string;
}

const ELEMENT_ANIMATION_DIRECTIVES = ["TransitionDirective", "AnimateDirective"] as const;
const animationDirectiveSchema = z.looseObject({ type: z.enum(ELEMENT_ANIMATION_DIRECTIVES) });
const ELEMENT_ANIMATION_IMPORT = /\bfrom\s*["']svelte\/(?:transition|animate|motion)["']/u;
const ELEMENT_EFFECTS_IMPORT = /import\s*\{[^}]*\b(?:blur|draw)\b[^}]*\}\s*from\s*["']svelte\/transition["']/u;
// Only a source that writes one of these can have an animation directive, so the rest is never parsed.
const DIRECTIVE_TEXT = /\b(?:transition|in|out|animate)\s*:/u;
const ELEMENT_ANIMATION_RUNTIME = "winui-svelte/element-animation";
const ELEMENT_EFFECTS_RUNTIME = "winui-svelte/element-effects";
const ELEMENT_EFFECTS_BINDING = "winuiEnableElementEffects";
const ELEMENT_ANIMATION_BINDING = "winuiEnableElementAnimation";

function hasDirective(root: unknown) {
  const pending: unknown[] = [root];
  for (const node of pending) {
    const isObject = typeof node === "object" && node !== null;
    if (!isObject) {
      continue;
    }

    const isDirective = animationDirectiveSchema.safeParse(node).success;
    if (isDirective) {
      return true;
    }

    pending.push(...Object.values(node));
  }

  return false;
}

/**
 * Adds to a compiled module the statements that turn on the element
 * animation of `winui-svelte/element-animation`, when its source uses
 * `transition:`, `in:`, `out:` or `animate:`, or imports
 * `svelte/transition`, `svelte/animate` or `svelte/motion`: Svelte's
 * transitions then run on WinUI controls, and an app that uses none never
 * bundles any of it. A source that imports `blur` or `draw` of `svelte/transition`
 * also turns on `winui-svelte/element-effects`, which blurs for real and
 * measures a path. The calls are idempotent, so every such module may make them.
 *
 * @param options - The module's source and what it compiled to, whether it is a component,
 *   and the module that exports `enableElementAnimation`.
 * @returns The compiled module, with the registration appended when it needs one.
 */
export function withElementAnimation({
  source,
  code,
  isComponent,
  runtime = ELEMENT_ANIMATION_RUNTIME,
  effectsRuntime = ELEMENT_EFFECTS_RUNTIME
}: {
  source: string;
  code: string;
  isComponent: boolean;
  runtime?: string;
  effectsRuntime?: string;
}) {
  const isImported = ELEMENT_ANIMATION_IMPORT.test(source);
  const isNeeded = isImported || isComponent && DIRECTIVE_TEXT.test(source) && hasDirective(templateAst(source));
  if (!isNeeded) {
    return code;
  }

  const registration = `import { enableElementAnimation as ${ELEMENT_ANIMATION_BINDING} } from ${JSON.stringify(runtime)};\n${ELEMENT_ANIMATION_BINDING}();`;
  const isBlurOrDraw = ELEMENT_EFFECTS_IMPORT.test(source);
  const effects = isBlurOrDraw ? `\nimport { enableElementEffects as ${ELEMENT_EFFECTS_BINDING} } from ${JSON.stringify(effectsRuntime)};\n${ELEMENT_EFFECTS_BINDING}();` : "";
  return `${code}\n${registration}${effects}\n`;
}

// A source that writes none of these never styles an element, so it does not need the CSS engine; a word in a string
// or a prop name counts too, which errs towards importing it
const STYLING_TEXT = /\b(?:class|style)\b/u;
// A generated component only forwards the class and style it is given, so the module that gives them imports the engine
const GENERATED_COMPONENT = /[\\/]components[\\/]generated[\\/]/u;
const ELEMENT_STYLING_RUNTIME = "winui-svelte/element-styling";
// The function Svelte compiles a component to, whose body runs when it renders
const COMPONENT_FUNCTION = /export default function [\w$]+\([^)]*\)\s*\{/u;
const ELEMENT_STYLING_BINDING = "winuiEnableElementStyling";
// Under hot module replacement Svelte declares the component as a plain function and exports its name after it
const HOT_COMPONENT_EXPORT = /^export default ([\w$]+);$/mu;

// The opening of the function a compiled component is, whichever way Svelte wrote it
function componentHeader(code: string) {
  if (COMPONENT_FUNCTION.test(code)) {
    return COMPONENT_FUNCTION;
  }

  const name = HOT_COMPONENT_EXPORT.exec(code)?.[1];
  return name === undefined ? null : new RegExp(`^function ${name.replaceAll("$", "\\$")}\\([^)]*\\)\\s*\\{`, "mu");
}

/**
 * Appends the import and call of `enableElementStyling` to a compiled module whose source writes a `class`, a `style`
 * or a `<style>` block, so the CSS engine is bundled only by an app that styles something, and is installed before
 * the module renders, with no unstyled first paint.
 *
 * @param options - The module's source, what it compiled to, and the module that exports `enableElementStyling`.
 * @returns The compiled module, with the registration appended when it needs one.
 */
export function withElementStyling({ filename, source, code, runtime = ELEMENT_STYLING_RUNTIME }: {
  filename: string;
  source: string;
  code: string;
  runtime?: string;
}) {
  // Only a component's markup gives an element a class or a style; a runes module's `class` is JavaScript's
  const header = componentHeader(code);
  const isNeeded = filename.endsWith(COMPONENT_EXTENSION) && STYLING_TEXT.test(source) && !GENERATED_COMPONENT.test(filename) && header !== null;
  if (!isNeeded || header === null) {
    return code;
  }

  // The call runs as the component renders, before its elements get their class or style: a library component an app
  // never renders is then dropped whole by tree shaking, which a call at the top of the module would prevent
  const call = `${ELEMENT_STYLING_BINDING}();`;
  return `${code.replace(header, opening => `${opening}\n${call}`)}\nimport { enableElementStyling as ${ELEMENT_STYLING_BINDING} } from ${JSON.stringify(runtime)};\n`;
}

/** Whether a file is a component or a runes module. */
export function isSvelteFile(filename: string) {
  return filename.endsWith(COMPONENT_EXTENSION) || RUNES_MODULE.test(filename);
}

const SOURCE_MAP_PREFIX = "//# sourceMappingURL=data:application/json;base64,";

// Last, after anything appended to the component, so Node (--enable-source-maps),
// a bundler and the IDE's debugger read the component's own lines.
function withInlineSourceMap({ code, map }: {
  code: string;
  map: object;
}) {
  const encoded = Buffer.from(JSON.stringify(map)).toString("base64");
  return `${code}\n${SOURCE_MAP_PREFIX}${encoded}\n`;
}

function compileSource({ filename, source, options }: {
  filename: string;
  source: string;
  options: CompileOptions;
}) {
  acceptUsing();

  if (RUNES_MODULE.test(filename)) {
    const isTypeScript = filename.endsWith(TYPESCRIPT_RUNES_EXTENSION);
    const { js } = compileModule(isTypeScript ? stripTypes(source) : source, {
      filename,
      generate: "client"
    });
    return withInlineSourceMap({
      code: withElementAnimation({
        source,
        code: js.code,
        isComponent: false,
        ...options.animationRuntime && {
          runtime: options.animationRuntime
        },
        ...options.effectsRuntime && {
          effectsRuntime: options.effectsRuntime
        }
      }),
      map: js.map
    });
  }

  refuseInstanceUsing({
    source,
    filename
  });
  const markup = scopedMarkup({
    source,
    file: filename,
    filename
  });
  const { js } = compile(markup, {
    ...WINUI_COMPILE_OPTIONS,
    filename,
    runes: true
  });
  // The dev server registers the sheet through the Vite plugin (css/vite.ts);
  // here its statements are appended to the component.
  const sheet = compileSheetModule({
    filename,
    source,
    sheetId: path.relative(options.root ?? path.dirname(filename), filename).replaceAll("\\", "/"),
    resources,
    runtimeModule: options.cssRuntime ?? WINUI_CSS_RUNTIME
  });
  const animated = withElementAnimation({
    source,
    code: sheet === null ? js.code : `${js.code}\n${sheet.code}`,
    isComponent: true,
    ...options.animationRuntime && {
      runtime: options.animationRuntime
    },
    ...options.effectsRuntime && {
      effectsRuntime: options.effectsRuntime
    }
  });
  return withInlineSourceMap({
    code: withAttachedOwners({
      source,
      code: withElementStyling({
        filename,
        source,
        code: animated,
        ...options.stylingRuntime && {
          runtime: options.stylingRuntime
        }
      })
    }),
    map: js.map
  });
}

/**
 * Compiles a component or a runes module to JavaScript. A compile error is
 * thrown as one that names the file and line, which a bundler prints as it
 * is. A `<style>` WinUI cannot say fails the build with each rule's
 * `file:line:column: property has no WinUI meaning (why)`.
 */
export function compileSvelte({ filename, source, options = {} }: {
  filename: string;
  source: string;
  options?: CompileOptions;
}) {
  try {
    return compileSource({
      filename,
      source,
      options
    });
  } catch (error) {
    const failure = errorOf(error);
    throw new Error(failure instanceof SheetError ? failure.message : describeError(failure), { cause: error });
  }
}
