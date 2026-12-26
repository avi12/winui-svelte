import type { FilePatch } from "./runtime-patch.ts";
import { COMPONENT_SWAP_SLOT } from "#src/dev/component-swap/slot.js";

// The swap of the runtime a file belongs to, where one is filled in
const SLOT = `globalThis[Symbol.for(${JSON.stringify(COMPONENT_SWAP_SLOT)})]`;

const SWAP_MODULE = "winui-svelte:component-swap";

// What a dev server also edits in Svelte's runtime, on top of the edits every
// reading has, so that a saved component keeps its state
// (`src/dev/component-swap`). A context reports itself and what is read of it,
// an `{#each}` item marks its effect with its key, a branch another replaces
// may wait for the end of a swap, a prop may become a bound one, and a hot
// update mounts through the swap, which may ask for a second mount and moves
// live components instead of having new ones made. A release without an anchor
// swaps as it does without them: the swap checks the marks they leave.
const componentSwapPatches: readonly FilePatch[] = [
  {
    file: "internal/client/context.js",
    edits: [
      {
        from: "component_context.function = fn;",
        to: `component_context.function = fn;\n\t\t${SLOT}?.get(push)?.entered(component_context);`
      },
      {
        from: "(context_map.get(key));",
        to: `(context_map.get(key));\n\t${SLOT}?.get(push)?.readContexts({ context: component_context, keys: [key] });`
      },
      {
        from: "return context_map.has(key);",
        to: `${SLOT}?.get(push)?.readContexts({ context: component_context, keys: [key] });\n\treturn context_map.has(key);`
      },
      {
        from: "return /** @type {T} */ (context_map);",
        to: `${SLOT}?.get(push)?.readContexts({ context: component_context, keys: context_map.keys() });\n\treturn context_map;`
      },
      {
        from: "export function push(",
        to: "export const winui_reports_contexts = true;\nexport function push("
      }
    ]
  },
  {
    file: "internal/client/error-handling.js",
    edits: [
      {
        from: "invoke_error_boundary(error, effect);",
        to: `${SLOT}?.get(winui_push)?.threw(effect);\n\tinvoke_error_boundary(error, effect);`
      },
      {
        from: "export function handle_error(",
        to: "import { push as winui_push } from './context.js';\nexport function handle_error("
      }
    ]
  },
  {
    file: "internal/client/dom/elements/bindings/this.js",
    edits: [
      {
        from: "export function bind_this(",
        to: "var winui_bindings = new WeakMap();\nexport function bind_this("
      },
      {
        from: "var old_parts;",
        to: "var old_parts;\n\t\tvar winui_binding = {};\n\t\tif (element_or_component) winui_bindings.set(element_or_component, winui_binding);"
      },
      {
        // A component that moved may be bound again by the new version before
        // the `bind:this` of the old one is gone (before 5.53 that one clears later)
        from: "if (parts && is_bound_this(get_value(...parts), element_or_component)) {",
        to: "if (parts && (!element_or_component || winui_bindings.get(element_or_component) === winui_binding) && is_bound_this(get_value(...parts), element_or_component)) {"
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
    file: "internal/client/dom/blocks/branches.js",
    edits: [
      {
        from: "pause_effect(effect, on_destroy, false);",
        to: `pause_effect(effect, ${SLOT}?.get(winui_push)?.leaving({ effect, destroy: on_destroy }) ?? on_destroy, false);`
      },
      {
        from: "export class BranchManager {",
        to: "import { push as winui_push } from '../../context.js';\nexport const winui_defers_leaving = true;\nexport class BranchManager {"
      }
    ]
  },
  {
    file: "internal/client/reactivity/props.js",
    edits: [
      {
        from: "export function prop(props, key, flags, fallback) {",
        to: [
          "import { push as winui_push } from '../context.js';",
          "export const winui_follows_binds = true;",
          "export function prop(props, key, flags, fallback) {",
          "\tvar winui_make = () => winui_prop(props, key, flags, fallback);",
          "\tif ((flags & PROPS_IS_BINDABLE) === 0) return winui_make();",
          `\treturn ${SLOT}?.get(winui_push)?.bindable({ props, key, make: winui_make }) ?? winui_make();`,
          "}",
          "function winui_prop(props, key, flags, fallback) {"
        ].join("\n")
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
          "import * as winui_deriveds from '../reactivity/deriveds.js';",
          "import * as winui_operations from '../dom/operations.js';",
          "import * as winui_constants from '#client/constants';",
          "import * as winui_batch from '../reactivity/batch.js';",
          "import * as winui_props from '../reactivity/props.js';",
          "import * as winui_each from '../dom/blocks/each.js';",
          "import * as winui_branches from '../dom/blocks/branches.js';",
          `import { componentSwap as winui_component_swap } from "${SWAP_MODULE}";`,
          "const winui_internals = {",
          "\tget push() { return winui_context.push; },",
          "\tget fileSymbol() { return FILENAME; },",
          "\tget activeEffect() { return winui_runtime.active_effect; },",
          "\tget activeReaction() { return winui_runtime.active_reaction; },",
          "\tget isUntracking() { return winui_runtime.untracking; },",
          "\tget componentContext() { return winui_context.component_context; },",
          "\tget devStack() { return winui_context.dev_stack; },",
          "\tget untrack() { return winui_runtime.untrack; },",
          "\tget teardown() { return winui_effects.teardown; },",
          "\tget set() { return winui_sources.set; },",
          "\tget setNow() { return winui_sources.internal_set; },",
          "\tget source() { return winui_sources.source; },",
          "\tget derived() { return winui_deriveds.derived; },",
          "\tget get() { return winui_runtime.get; },",
          "\tget comment() { return winui_operations.create_comment; },",
          "\tget isDirty() { return winui_runtime.is_dirty; },",
          "\tget updateEffect() { return winui_runtime.update_effect; },",
          "\tget flags() {",
          "\t\tvar { BLOCK_EFFECT, BRANCH_EFFECT, RENDER_EFFECT, CLEAN, INERT, DESTROYED } = winui_constants;",
          "\t\treturn { BLOCK_EFFECT, BRANCH_EFFECT, RENDER_EFFECT, CLEAN, INERT, DESTROYED };",
          "\t},",
          "\twrittenOf: effect => effect.dev_stack,",
          "\trewrite({ effect, parent, written }) {",
          "\t\teffect.dev_stack = written ?? null;",
          "\t\teffect.component_function = parent.component_function;",
          "\t},",
          "\tget effect() { return winui_effects.user_effect; },",
          "\tget effectRoot() { return winui_effects.effect_root; },",
          // Not `previous_batch`, which stays after an effect that threw
          "\tget isFlushing() { return (winui_batch.collected_effects ?? null) !== null; },",
          "\tversionsOf: component => typeof component === 'function' ? component[HMR]?.current : undefined,",
          "\tdetached: run => winui_internals.runIn({ effect: null, run }),",
          "\trunIn({ effect: within, run }) {",
          "\t\tvar effect = winui_runtime.active_effect;",
          "\t\tvar reaction = winui_runtime.active_reaction;",
          "\t\twinui_runtime.set_active_effect(within);",
          "\t\twinui_runtime.set_active_reaction(null);",
          "\t\ttry {",
          "\t\t\treturn run();",
          "\t\t} finally {",
          "\t\t\twinui_runtime.set_active_effect(effect);",
          "\t\t\twinui_runtime.set_active_reaction(reaction);",
          "\t\t}",
          "\t},",
          "\tget isFollowingBinds() { return winui_props.winui_follows_binds === true; },",
          "\tget isDeferringLeaves() { return winui_branches.winui_defers_leaving === true; },",
          "\tget isReportingContexts() { return winui_context.winui_reports_contexts === true; },",
          "\tget isMarkingItems() { return winui_each.winui_has_item_keys === true; }",
          "};",
          "export function hmr(fn) {"
        ].join("\n")
      },
      {
        from: "let instance = {};",
        to: [
          "let instance = {};",
          // A wrapper made by a later version of the file still shows what the first one's source holds, which each save writes to
          "var current = wrapper[HMR].current;",
          "var winui_swap = winui_component_swap(winui_internals);",
          // Before 5.55 the wrapper's anchor is its parameter
          "var winui_anchor = typeof initial_anchor === 'undefined' ? anchor : initial_anchor;",
          "var winui_child = winui_swap?.render({ file: wrapper[FILENAME], current, exports: instance, anchor: winui_anchor, props, setAnchor(next) { anchor = next; } });",
          "if (winui_child !== undefined) {",
          "\tif (winui_child.exports !== instance) return winui_child.exports;",
          "\tprops = winui_child.live.props;",
          "}"
        ].join("\n\t\t")
      },
      {
        from: "var next_effect = branch(() => {",
        to: [
          "var next_effect;",
          "var winui_mount = winui_swap?.begin({ component, file: wrapper[FILENAME], child: winui_child });",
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
          "failure ??= winui_mount?.settle() ?? null;",
          "if (failure !== null) {",
          "\tdestroy_effect(next_effect);",
          "\twinui_mount?.rollBack();"
        ].join("\n\t\t\t")
      },
      {
        from: "if (previous_effect) destroy_effect(previous_effect);",
        // An `onDestroy` may throw, with the new version on screen
        to: "winui_mount?.settling();\n\t\t\ttry {\n\t\t\t\tif (previous_effect) destroy_effect(previous_effect);\n\t\t\t} finally {\n\t\t\t\twinui_mount?.commit();\n\t\t\t}"
      },
      {
        from: "set(wrapper[HMR].current, incoming[HMR].fn);",
        to: [
          "var winui_update = { shown: wrapper[HMR].current, next: incoming[HMR].fn };",
          "winui_update.apply = () => set(winui_update.shown, winui_update.next);",
          "var winui_updates = winui_component_swap(winui_internals);",
          "if (winui_updates === undefined) winui_update.apply(); else winui_updates.update(winui_update);"
        ].join("\n\t\t\t")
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
