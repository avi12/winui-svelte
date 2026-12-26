import { hotComponents, swapVersion } from "#src/renderer/testing/hmr/hot-components.js";
import { outline, probeRenderer } from "#src/renderer/testing/tree-probe.js";
import { isBun } from "#src/runtime/runtime-engine.js";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import assert from "node:assert/strict";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import type { Component } from "svelte";
import { VERSION } from "svelte/compiler";
import { z } from "zod";

// Components on a tree without a window, saved as a dev server saves them,
// for the tests of what a save keeps.

const SVELTE_INTERNALS = "svelte/internal/client";
const [, svelteMinor = "0"] = VERSION.split(".");
const FIRST_MINOR_THAT_GOES_ON = 53;

/** Whether this Svelte (5.51 and 5.52) loses later updates of a branch once something threw as it rendered. */
export const IS_FORGETTING = Number(svelteMinor) < FIRST_MINOR_THAT_GOES_ON;

/** What a component's script hands out through its `expose` prop. */
type ComponentActions = Record<string, () => unknown>;

/**
 * Sets the process up to swap components with their state, which it must do
 * before anything imports Svelte.
 *
 * @param options - Whether the components in a saved one move, as `dev.componentMoves` says.
 * @returns `show`, which mounts a component, `versions`, which loads several of one, `swap`, which saves one, and the folder they are in.
 */
export async function savedComponents({ isMoving = true }: { readonly isMoving?: boolean } = {}) {
  process.env["NODE_ENV"] = "development";
  registerSvelte({
    isKeepingState: true,
    isMoving
  });
  const { flushSync } = await import("svelte");
  const { HMR: hmrSymbol } = z.object({ HMR: z.symbol() }).parse(await import(SVELTE_INTERNALS));
  const { mountOnTree } = await import("#src/renderer/tree/document.js");
  const hot = hotComponents();

  function swap({ mounted, next }: { readonly mounted: object; readonly next: object }) {
    swapVersion({
      mounted,
      next,
      hmrSymbol
    });
    flushSync();
  }

  // Mounts a component whose script hands functions out through its `expose`
  // prop; `calls` always holds the latest version's.
  function show({ component, props = {} }: { component: Component<Record<string, unknown>>; props?: Record<string, unknown> }) {
    const target = probeRenderer.createFragment();
    const calls: ComponentActions = {};
    mountOnTree({
      component,
      props: {
        ...props,
        expose: (actions: ComponentActions) => Object.assign(calls, actions)
      },
      renderer: probeRenderer,
      target
    });
    flushSync();
    return {
      calls,
      text: () => [...outline(target).matchAll(/fake-text-block\(("[^"]*")\)/gu)].map(([, text]) => text).join(" "),
      run(name: string) {
        const result = calls[name]?.();
        flushSync();
        return result;
      },
      save(next: object) {
        swap({
          mounted: component,
          next
        });
      }
    };
  }

  async function versions({ name, sources }: { name: string; sources: readonly string[] }) {
    const loaded: Component<Record<string, unknown>>[] = [];
    for (const source of sources) {
      loaded.push(
        await hot.load({
        name,
        source
      })
      );
    }

    const [first, ...rest] = loaded;
    assert.ok(first !== undefined);
    return {
      first,
      rest
    };
  }

  return {
    hot,
    show,
    swap,
    versions
  };
}

/** A full garbage collection of the running engine, for tests that count what is still in memory. */
export function garbageCollector() {
  if (isBun()) {
    const { gc } = z.looseObject({ gc: z.custom<(isSynchronous: boolean) => void>(value => typeof value === "function") }).parse({ ...Bun });
    return () => gc(true);
  }

  setFlagsFromString("--expose-gc");
  return z.custom<() => void>(value => typeof value === "function").parse(runInNewContext("gc"));
}
