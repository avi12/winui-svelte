import type { FilePatch } from "./runtime-patch.ts";
import { COMPONENT_SWAP_SLOT } from "#src/dev/component-swap/slot.js";

const SWAP_MODULE = "winui-svelte:component-swap";

// What a dev server also edits in Svelte's runtime, on top of the edits every
// reading has, so that a saved component keeps its state
// (`src/dev/component-swap`). A context reports itself, an `{#each}` item
// marks its effect with its key, and a hot update mounts through the swap,
// which may ask for a second mount. A release without an anchor swaps as it
// does without them: the swap checks the marks they leave.
const componentSwapPatches: readonly FilePatch[] = [
  {
    file: "internal/client/context.js",
    edits: [
      {
        from: "component_context.function = fn;",
        to: `component_context.function = fn;\n\t\tglobalThis[Symbol.for(${JSON.stringify(COMPONENT_SWAP_SLOT)})]?.get(push)?.entered(component_context);`
      },
      {
        from: "export function push(",
        to: "export const winui_reports_contexts = true;\nexport function push("
      }
    ]
  },
  {
    file: "internal/client/dom/blocks/each.js",
    edits: [
      {
        from: "render_fn(anchor, v ?? value, i ?? index, get_collection);",
        to: "winui_active_effect.winuiItemKey = key;\n\t\t\trender_fn(anchor, v ?? value, i ?? index, get_collection);"
      },
      {
        from: "export function each(",
        to: "import { active_effect as winui_active_effect } from '../../runtime.js';\nexport const winui_has_item_keys = true;\nexport function each("
      }
    ]
  },
  {
    file: "internal/client/dev/hmr.js",
    edits: [
      {
        from: "export function hmr(fn) {",
        to: [
          "import * as winui_runtime from '../runtime.js';",
          "import * as winui_context from '../context.js';",
          "import * as winui_effects from '../reactivity/effects.js';",
          "import * as winui_sources from '../reactivity/sources.js';",
          "import * as winui_each from '../dom/blocks/each.js';",
          `import { componentSwap as winui_component_swap } from "${SWAP_MODULE}";`,
          "const winui_internals = {",
          "\tget push() { return winui_context.push; },",
          "\tget fileSymbol() { return FILENAME; },",
          "\tget activeEffect() { return winui_runtime.active_effect; },",
          "\tget activeReaction() { return winui_runtime.active_reaction; },",
          "\tget componentContext() { return winui_context.component_context; },",
          "\tget devStack() { return winui_context.dev_stack; },",
          "\tget untrack() { return winui_runtime.untrack; },",
          "\tget teardown() { return winui_effects.teardown; },",
          "\tget set() { return winui_sources.set; },",
          "\tget source() { return winui_sources.source; },",
          "\tget isReportingContexts() { return winui_context.winui_reports_contexts === true; },",
          "\tget isMarkingItems() { return winui_each.winui_has_item_keys === true; }",
          "};",
          "function winui_begin(mounting) {",
          "\treturn winui_component_swap(winui_internals)?.(mounting);",
          "}",
          "export function hmr(fn) {"
        ].join("\n")
      },
      {
        from: "var next_effect = branch(() => {",
        to: [
          "var next_effect;",
          "var winui_mount = winui_begin({ instance, component, file: wrapper[FILENAME] });",
          "do {",
          "next_effect = branch(() => {",
          "\twinui_mount?.enter();"
        ].join("\n\t\t\t")
      },
      {
        from: "});\nif (failure !== null) {\ndestroy_effect(next_effect);",
        to: [
          "});",
          "} while (failure === null && winui_mount?.isRetryNeeded() && (destroy_effect(next_effect), true));",
          "if (failure !== null) {",
          "\tdestroy_effect(next_effect);",
          "\twinui_mount?.rollBack();"
        ].join("\n\t\t\t")
      },
      {
        from: "if (previous_effect) destroy_effect(previous_effect);",
        to: "winui_mount?.settling();\n\t\t\tif (previous_effect) destroy_effect(previous_effect);\n\t\t\twinui_mount?.commit();"
      }
    ]
  }
];

/**
 * The edits that keep a saved component's state, with the module that does it
 * named as the runtime imports it.
 *
 * @param swapModule - The import specifier of `src/dev/component-swap/index`.
 */
export function componentSwapEdits(swapModule: string) {
  return componentSwapPatches.map(({ file, edits }) => ({
    file,
    edits: edits.map(({ from, to }) => ({
      from,
      to: to.replace(JSON.stringify(SWAP_MODULE), () => JSON.stringify(swapModule))
    })),
    isBestEffort: true
  } satisfies FilePatch));
}

/** The files of Svelte's runtime only a dev server reads with edits. */
export function componentSwapFiles() {
  return componentSwapPatches.map(({ file }) => file);
}
