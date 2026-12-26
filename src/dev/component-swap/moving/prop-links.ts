import { call, isRecord, read } from "#src/renderer/host/values/reflect.js";
import { nativeControl } from "#src/renderer/host/native-control.js";
import type { SvelteInternals } from "#src/dev/component-swap/internals.js";
import type { Effect } from "#src/dev/component-swap/records.js";
import type { LinkAttachment, LinkFollower, RowPlacer } from "#src/dev/component-swap/link-slot.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { resetProperty } from "./reset-property.ts";

// A component links its control to the props it is given as it is made. One
// that goes on under a new version of its parent links the props that version
// adds, and gives the control back what it had without those that are gone.

// A step of a control's link, by the method of the component's `Linker` that
// does it: it runs again for props the component is given later
interface LinkStep {
  readonly linker: object;
  readonly method: string;
  readonly options: object;
}

// The methods of a `Linker` that link what the props have (`runtime.svelte.ts`)
const BINDABLE = "bindable";
const CONTENT = "contentProperty";
const STEPS: ReadonlySet<PropertyKey> = new Set(["property", "plain", "enums", "converted", "events", "attached", CONTENT]);

// What the component reads from its style itself
const STYLED = new Set(["style"]);

interface Linked {
  readonly node: object;
  /** What ends the links made since. */
  readonly ends: (() => void)[];
  /** The effect the control is linked in. */
  readonly effect: Effect;
}

/**
 * What follows the link of one component's control.
 *
 * @param options - The Svelte runtime, how the rows of a list are mounted, and the component's props: their names (what reads them runs again when those change), whether a removed one leaves its property to be emptied, and what runs a link that sees only some.
 */
export function createPropLinks({ svelte, placeRows, keys, isEmptied, linkOnly }: {
  readonly svelte: SvelteInternals;
  readonly placeRows: () => RowPlacer;
  readonly keys: () => readonly string[];
  readonly isEmptied: (key: string) => boolean;
  readonly linkOnly: (options: {
    readonly keys: ReadonlySet<PropertyKey>;
    readonly link: () => void;
  }) => void;
}) {
  const attachments = new WeakMap<LinkAttachment, LinkAttachment>();
  const madeBy = new Set<string>();
  const resets = new Map<PropertyKey, () => void>();
  let steps: LinkStep[] = [];
  let contentKey: PropertyKey | undefined;
  // The control, until the names of its props are followed
  let linkedTo: Linked | undefined;

  function forget() {
    steps = [];
    resets.clear();
    madeBy.clear();
    contentKey = undefined;
  }

  // A bound property is given back what it held before the first value it was given
  function keepingInitial(options: object) {
    const key = String(read(options, "key"));
    const access = read(options, "access");
    let isFirst = isRecord(access);
    return {
      ...options,
      access: {
        read: () => call(access, "read"),
        write(value: NativeValue) {
          if (isFirst) {
            isFirst = false;
            const initial = call(access, "read");
            resets.set(key, () => {
              if (initial !== undefined) {
                call(access, "write", initial);
              }
            });
          }

          call(access, "write", value);
        }
      }
    };
  }

  function linkAdded(added: ReadonlySet<PropertyKey>) {
    return svelte.detached(() => svelte.effectRoot(() => {
      linkOnly({
        keys: added,
        link() {
          for (const { linker, method, options } of steps) {
            call(linker, method, options);
          }
        }
      });
    }));
  }

  function unlinkRemoved({ key, node }: { readonly key: string; readonly node: object }) {
    const [step] = steps;
    // The change event of a write that is no user's is not taken for one
    function write(action: () => void) {
      if (step !== undefined) {
        call(step.linker, "write", {
          origin: `prop "${key}", which is no longer given`,
          action
        });
      }
    }

    const reset = resets.get(key);
    if (reset !== undefined) {
      write(reset);
      return;
    }

    const control = nativeControl(node);
    const isFilled = key === contentKey && keys().includes("children");
    const isReset = step !== undefined && typeof control === "object" && control !== null && isEmptied(key) && !isFilled && !STYLED.has(key);
    if (isReset) {
      resetProperty({
        control,
        key,
        write,
        isGone: () => !keys().includes(key)
      });
    }
  }

  // Brings the links in line with the props, from the first time their names
  // change: most components are never given others
  function followKeys({ node, ends, before }: Linked & { readonly before: readonly string[] }) {
    let given = new Set(before);
    const linked = new Set<PropertyKey>(given);
    svelte.effect(() => {
      const now = new Set(keys());
      svelte.untrack(() => {
        const removed = [...given].filter(key => !now.has(key));
        const added = new Set([...now].filter(key => !linked.has(key)));
        given = now;

        for (const key of removed) {
          unlinkRemoved({
            key,
            node
          });
        }

        if (added.size > 0) {
          for (const key of added) {
            linked.add(key);
          }

          ends.push(linkAdded(added));
        }
      });
    });
  }

  const follower: LinkFollower = {
    linker: linker => new Proxy(linker, {
      get(target, key) {
        const method = String(key);
        if (key === BINDABLE) {
          return (options: object) => call(target, method, keepingInitial(options));
        }

        if (!STEPS.has(key)) {
          return read(target, method);
        }

        return (options: object) => {
          steps.push({
            linker: target,
            method,
            options
          });

          if (key === CONTENT) {
            contentKey = String(read(options, "key"));
          }

          call(target, method, options);
        };
      }
    }),
    madeBy(names) {
      for (const name of names) {
        madeBy.add(name);
      }
    },
    placeRows,
    follow({ link, run }) {
      const known = attachments.get(link);
      if (known !== undefined) {
        return known;
      }

      function attachment(node: object) {
        forget();
        const unlink = run(node);
        const ends: (() => void)[] = [];
        const effect = svelte.activeEffect;
        const isFollowed = steps.length > 0 && effect !== null;
        linkedTo = isFollowed ? {
          node,
          ends,
          effect
        } : undefined;
        return () => {
          linkedTo = undefined;
          for (const end of ends) {
            end();
          }

          unlink?.();
        };
      }

      attachments.set(link, attachment);
      return attachment;
    }
  };
  return {
    follower,
    /** Called before the component is given other props, with the names of those it has. */
    changing(before: readonly string[]) {
      const linked = linkedTo;
      linkedTo = undefined;

      if (linked !== undefined) {
        svelte.runIn({
          effect: linked.effect,
          run: () => followKeys({
            ...linked,
            before
          })
        });
      }
    },
    /** The props whose presence the control was made by. */
    madeBy: () => [...madeBy]
  };
}
