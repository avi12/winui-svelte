/**
 * What a module the closure rewrite (`index.ts`) changed calls at run time,
 * under the dev server only. Each function written inside another is a site:
 * its body is hoisted to a factory the module registers (`define`) when it
 * evaluates, and the function itself is a forwarder (`arrow`, `call`) that runs
 * the newest body for its site against the scope object it was made with.
 * A swap registers the new factories, and every closure made before it runs the
 * new code from its next call; a call already running (an async function, a
 * generator) goes on with the code it started with.
 */
import { accessesOf, callSite, factoryOrigins, run, settled } from "./closure-code.ts";
import { counting, countLive, rename, storeOf, unmade, withHistory } from "./closure-store.ts";
import type { Declared, Factory, HotContext, Instance, Lent, Slot, Store } from "./closure-store.ts";
import { noteVariables } from "./replaced-variables.ts";
import type { FunctionVariables } from "./replaced-variables.ts";
import { publishClosureReport } from "./report.ts";
import { liveClass } from "#src/vite/hot-swap/live-class.js";
import { recordClosureOrigin } from "#src/dev/runtime/closure-origins.js";

interface Pending {
  readonly slot: Slot;
  readonly shape: string;
  readonly previous: ReadonlyMap<string, Factory>;
  readonly previousText: string;
}

// How many earlier factories of a site are kept to fall back on
const HISTORY_LIMIT = 4;

// Two shapes agree when no variable is reached through a different number of scopes.
function conflictOf({ older, newer }: {
  older: string;
  newer: string;
}) {
  const known = accessesOf(older);
  for (const [name, hops] of accessesOf(newer)) {
    const knownHops = known.get(name);
    if (knownHops !== undefined && knownHops !== hops) {
      return name;
    }
  }

  return undefined;
}

function fill({ slot, factories }: {
  slot: Slot;
  factories: ReadonlyMap<string, Factory>;
}) {
  slot.factories.clear();
  for (const [shape, factory] of factories) {
    slot.factories.set(shape, factory);
  }
}

/** One evaluation of a rewritten module: the bodies it registers and the closures it makes. */
export class ClosureModule {
  private readonly store: Store;
  private readonly file: string;
  private readonly unswappable: readonly (readonly [string, string])[];
  private readonly functions: readonly FunctionVariables[];
  // The bodies of this evaluation, which the scopes it makes can run
  private readonly own = new Map<string, Factory>();
  private readonly pending: Pending[] = [];
  private readonly changed = new Set<string>();
  private readonly kept: {
     site: string;
     reason: string 
  }[] = [];
  /** Which evaluation of the module this is, which the scope objects it makes carry. */
  readonly version: number;
  private isCommitted = false;
  // Puts back what this evaluation defined, for one that commits after a top-level `await`
  private applyAgain: (() => void) | undefined;
  private readonly lent: Lent[] = [];
  private readonly declared = new Map<string, Declared[]>();
  // What the store held before this evaluation, put back if it rolls back
  private before: Pick<Store, "lent" | "declared">;

  constructor({ hot, file, unswappable, functions = [] }: {
    hot: HotContext | undefined;
    file: string;
    unswappable: readonly (readonly [string, string])[];
    // Left out by a module an older version of the rewrite changed
    functions?: readonly FunctionVariables[];
  }) {
    this.store = storeOf(hot);
    this.file = file;
    this.store.file = file;
    this.unswappable = unswappable;
    this.functions = functions;
    this.version = (this.store.begun ?? this.store.version ?? 0) + 1;
    this.store.begun = this.version;
    const { lent = [], declared = new Map<string, Declared[]>() } = this.store;
    this.before = {
      lent,
      declared
    };
    this.store.lent = this.lent;
    this.store.declared = this.declared;

    if (this.store.hasEvaluated) {
      queueMicrotask(() => this.rollBackUnlessCommitted());
    }
  }

  /** Registers the body of a site: the newest body for every closure of the site that can run it. */
  define({ site, shape, factory, declares, length = 0 }: {
    site: string;
    shape: string;
    factory: Factory;
    declares?: string;
    length?: number;
  }) {
    const existing = this.store.slots.get(site);
    const slot = existing === undefined ? {
      id: site,
      factories: new Map<string, Factory>(),
      history: [],
      live: new Map<string, number>(),
      text: ""
    } : withHistory(existing);
    factoryOrigins.set(factory, {
      shape,
      version: this.version
    });
    this.own.set(site, factory);

    if (declares !== undefined) {
      this.declared.set(declares, [...this.declared.get(declares) ?? [], {
        site,
        shape,
        length,
        factory
      }]);
    }

    this.store.slots.set(site, slot);
    this.pending.push({
      slot,
      shape,
      previous: new Map(slot.factories),
      previousText: slot.text
    });
    const text = String(factory);
    if (slot.text !== "" && slot.text !== text) {
      this.changed.add(site);
    }

    slot.text = text;
    for (const replaced of new Set(slot.factories.values())) {
      const isKept = replaced !== factory && !slot.history.includes(replaced);
      if (isKept) {
        slot.history.push(replaced);
      }
    }

    slot.history.splice(0, Math.max(slot.history.length - HISTORY_LIMIT, 0));

    for (const older of slot.factories.keys()) {
      const name = conflictOf({
        older,
        newer: shape
      });
      if (name === undefined) {
        slot.factories.set(older, factory);
      } else if (!this.kept.some(entry => entry.site === site)) {
        this.kept.push({
          site,
          reason: `the variable '${name}' is reached through a different scope; closures made before keep their code`
        });
      }
    }

    slot.factories.set(shape, factory);
  }

  /** Registers how variables of a function begin, for the scopes older versions of it made (`lent-values.ts`). */
  lend(variables: Lent) {
    this.lent.push(variables);
  }

  /** The forwarder for an arrow made here, which keeps its `this` as `self`. */
  arrow({ site, shape, scope, self, name, length }: {
    site: string;
    shape: string;
    scope: unknown;
    self: unknown;
    name: string;
    length: number;
  }) {
    const slot = this.store.slots.get(site);
    if (slot === undefined) {
      throw new Error(`closure site ${site} was not defined`);
    }

    const { factories } = slot;
    const instance: Instance = {
      factory: undefined,
      base: this.own.get(site),
      callable: unmade
    };
    const { store } = this;
    const known = slot;
    function forwarder(...parameters: unknown[]) {
      const factory = factories.get(shape);
      const callable = settled({
        instance,
        factory
      }) ?? run({
        instance,
        factory,
        slot: known,
        store,
        scope,
        self
      });
      return callable(...parameters);
    }

    countLive({
      slot,
      shape
    });
    counting.register(forwarder, {
      slot,
      shape
    });
    recordClosureOrigin({
      closure: forwarder,
      file: this.file
    });
    return rename({
      forwarder,
      name,
      length
    });
  }

  /** Runs the newest body of a function, a method or an accessor of the scope it was made in. */
  call({ site, shape, scope, self, args }: {
    site: string;
    shape: string;
    scope: unknown;
    self: unknown;
    // The caller's `arguments`, handed on as they are
    args: unknown[];
  }) {
    return callSite({
      store: this.store,
      site,
      shape,
      scope,
      base: this.own.get(site)
    }).apply(self, args);
  }

  /** Applies the swap once the module has evaluated. */
  commit() {
    this.isCommitted = true;
    this.store.version = this.version;
    this.applyAgain?.();
    this.store.variables ??= new Map();
    noteVariables({
      history: this.store.variables,
      functions: this.functions
    });
    const sites = this.pending.length;
    // Nothing rolls back from here, and what an evaluation holds of the one before keeps every one of them
    this.pending.length = 0;
    this.before = {};
    this.applyAgain = undefined;

    if (!this.store.hasEvaluated) {
      this.store.hasEvaluated = true;
      return;
    }

    const repointed = [...this.changed].map(site => {
      const slot = this.store.slots.get(site);
      const counts = [...slot?.live.values() ?? []];
      let closures = 0;
      for (const count of counts) {
        closures += Math.max(count, 0);
      }

      return {
        site,
        closures
      };
    });
    publishClosureReport({
      file: this.file,
      sites,
      repointed,
      kept: this.kept,
      unswappable: this.unswappable.map(([site, reason]) => ({
        site,
        reason
      }))
    });
  }

  private rollBackUnlessCommitted() {
    if (this.isCommitted) {
      return;
    }

    const defined = this.pending.map(({ slot }) => ({
      slot,
      factories: new Map(slot.factories),
      text: slot.text
    }));
    this.applyAgain = () => {
      this.store.lent = this.lent;
      this.store.declared = this.declared;
      for (const { slot, factories, text } of defined) {
        slot.text = text;
        fill({
          slot,
          factories
        });
      }
    };
    Object.assign(this.store, this.before);
    for (const { slot, previous, previousText } of this.pending.reverse()) {
      slot.text = previousText;
      fill({
        slot,
        factories: previous
      });
    }
  }
}

/** Starts an evaluation of a rewritten module; the rewrite passes `import.meta.hot`. */
export function openClosures(options: {
  hot: HotContext | undefined;
  file: string;
  unswappable: readonly (readonly [string, string])[];
  functions?: readonly FunctionVariables[];
}) {
  // A swap of this runtime keeps serving swaps (`live-class.ts`).
  const closureModule = liveClass({
    key: Symbol.for("winui-svelte:hot-swap:closure-module"),
    own: () => ClosureModule,
    isClass: (value: unknown): value is typeof ClosureModule => typeof value === "function"
  });
  return new closureModule(options);
}
