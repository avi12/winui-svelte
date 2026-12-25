import type { MakingSite, StateSite } from "./slot.ts";
import { componentSwaps } from "./slot.ts";

// What a component compiled under the dev server calls (`component-sites.ts`
// writes the calls): the way to the component swap of the Svelte runtime it
// was compiled against, and to the plain initialiser where there is none.

/**
 * The state of a `$state`: the one the component's version before this had,
 * when a hot update carries it over, or a new one.
 *
 * @param site - The state's site, the `push` function of the component's Svelte runtime and the initialiser.
 * @returns A Svelte source, or a state proxy.
 */
export function keepState<State>({ runtime, ...site }: StateSite & {
  readonly runtime: object;
  readonly create: () => State;
}) {
  return componentSwaps()?.get(runtime)?.keep(site) ?? site.create();
}

/**
 * Runs a statement of a component's script that may make state in a function
 * or a class, so that state is known by the statement.
 *
 * @param site - The statement, the `push` function of the component's Svelte runtime and what it runs.
 * @returns What the statement made.
 */
export function keepMade<Made>({ runtime, ...site }: MakingSite & {
  readonly runtime: object;
  readonly create: () => Made;
}) {
  const swap = componentSwaps()?.get(runtime);
  return swap === undefined ? site.create() : swap.within(site);
}
