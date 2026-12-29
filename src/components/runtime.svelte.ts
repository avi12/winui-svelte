import type { Access, Given, PlainKey, Subscribe, Unsubscribe, Written } from "#src/components/xaml/linker-values.js";
import { isCallable, isEnumInput, isEnumTable, isKeyOf, ownerNamed } from "#src/components/xaml/owner-modules.js";
import { enumValue } from "./convert.ts";
import type { EnumTable } from "#src/components/xaml/owner-modules.js";
import { eventPropName } from "#src/renderer/tree/markup.js";
import { guarded, reportUiError } from "#src/runtime/ui-errors.js";
import { followedLinker } from "#src/dev/component-swap/link-slot.js";
import type { AttachedModules } from "#src/components/generated/attached/owners.js";
import type { Snippet } from "svelte";
import { isValue } from "#src/components/xaml/linker-values.js";
import { writeOutsideForcedLayout } from "#src/renderer/host/forced-layout.js";
import { isStructureSyncing } from "#src/renderer/host/structure-sync.js";
import { tick, untrack } from "svelte";

export { isSnippet } from "#src/components/xaml/linker-values.js";

export { rememberOwner, stubAttachedOwners } from "#src/components/xaml/owner-modules.js";

/** Links one control to the props of the component that renders it, and unlinks it. */
export class Linker {
  private readonly cleanups: Unsubscribe[] = [];
  // True while this class writes a property, so the change event that write
  // raises is not taken for the user's.
  private isWriting = false;
  private isLinked = true;

  constructor() {
    return followedLinker(this);
  }

  /** Runs `cleanup` when the control is unlinked. */
  add(cleanup: Unsubscribe) {
    this.cleanups.push(cleanup);
  }

  /**
   * Props given when the component is made get an effect each; a prop that
   * appears later is not followed (a spread that adds keys is not tracked).
   */
  property<Props extends object, Key extends keyof Props>({ props, key, apply }: {
    props: Props;
    key: Key;
    apply: (value: Written<Props[Key]>) => void;
  }) {
    this.follow({
      props,
      key,
      apply,
      isBlocked: () => false
    });
  }

  /**
   * Props the control takes as they are, each in the property of its name:
   * the same effect as `property` for each, from a list of names instead of
   * a function apiece, which a bundle of one control carries for every
   * property its classes have.
   */
  plain<Props extends object, Target extends object>({ props, control, keys }: {
    props: Props;
    control: Target;
    keys: readonly PlainKey<Props, Target>[];
  }) {
    for (const key of keys) {
      this.follow({
        props,
        key,
        apply(value) {
          Object.assign(control, { [key]: value });
        },
        isBlocked: () => false
      });
    }
  }

  /**
   * Props that take an enum's member by name or value (or, for flags, a list
   * of names), each written to the property of its name through the enum's
   * table: one call for the enum props of a class, not a function apiece.
   */
  enums<Props extends object, Target extends object>({ props, control, tables }: {
    props: Props;
    control: Target;
    tables: { [Key in keyof Props & keyof Target]?: Readonly<Record<string, Target[Key]>> };
  }) {
    for (const key of Object.keys(tables)) {
      const isTabled = isKeyOf(tables, key);
      if (isTabled) {
        this.followEnum({
          props,
          control,
          key,
          table: tables[key]
        });
      }
    }
  }

  private followEnum<
    Props extends object,
    Target extends object,
    Key extends keyof Props & keyof Target
  >({ props, control, key, table }: {
    props: Props;
    control: Target;
    key: Key;
    table: Readonly<Record<string, Target[Key]>> | undefined;
  }) {
    this.follow({
      props,
      key,
      apply(input) {
        const isConvertible = isEnumInput(input) && isEnumTable(table);
        if (isConvertible) {
          Object.assign(control, {
            [key]: enumValue<EnumTable>({
              table,
              input,
              prop: String(key)
            })
          });
        }
      },
      isBlocked: () => false
    });
  }

  /**
   * Props converted from what they give before the control takes them, each
   * written to the property of its name: one call for the converted props of a
   * class, not a function apiece.
   */
  converted<Props extends object, Target extends object>({ props, control, converters }: {
    props: Props;
    control: Target;
    converters: { [Key in keyof Props & keyof Target]?: (input: Written<Props[Key]>) => Target[Key] };
  }) {
    for (const key of Object.keys(converters)) {
      const isConverted = isKeyOf(converters, key);
      if (isConverted) {
        const convert = converters[key];
        this.follow({
          props,
          key,
          apply(value) {
            if (convert) {
              Object.assign(control, { [key]: convert(value) });
            }
          },
          isBlocked: () => false
        });
      }
    }
  }

  /**
   * The event props of a control, by WinUI event name (`KeyDown`): the handler
   * the app gave is called for every raise of its event, for the control's
   * life. A name in `names` hands the handler the control as its first
   * argument (WinUI passes the sender as a bare object, on which `sender.isOn`
   * is undefined, and the control raises every XAML event); one in `raw` gets
   * what WinUI passed. What a handler throws is reported (ui-errors.ts) and
   * does not reach WinUI.
   */
  events<Props extends object, Target extends object>({ props, control, names = [], raw = [] }: {
    props: Props;
    control: Target;
    names?: readonly string[];
    raw?: readonly string[];
  }) {
    for (const name of names) {
      this.subscribeEvent({
        props,
        control,
        name,
        isSender: true
      });
    }

    for (const name of raw) {
      this.subscribeEvent({
        props,
        control,
        name,
        isSender: false
      });
    }
  }

  private subscribeEvent<Props extends object, Target extends object>({ props, control, name, isSender }: {
    props: Props;
    control: Target;
    name: string;
    isSender: boolean;
  }) {
    const key = eventPropName(name);
    const method = `on${name}`;
    const isSubscribable = key in props && isKeyOf(control, method);
    if (!isSubscribable) {
      return;
    }

    const subscribe = control[method];
    const unsubscribe: unknown = isCallable(subscribe) ? subscribe.call(
      control, guarded({
        origin: `event "${key}"`,
        callback(...args: unknown[]) {
          const handler: unknown = isKeyOf(props, key) ? props[key] : undefined;
          if (isCallable(handler)) {
            handler(...isSender ? [control, ...args.slice(1)] : args);
          }
        }
      })
    ) : undefined;
    if (isCallable(unsubscribe)) {
      this.add(() => unsubscribe());
    }
  }

  /**
   * The attached properties of one owner, each written through the module
   * the app has loaded under `owner`'s name (`rememberOwner`): the compiler
   * has a component whose markup names such a prop load its owner first, so
   * an app that sets none never loads an owner's bindings, and the control
   * has its place when WinUI first lays it out.
   */
  attached<Props extends object, Name extends keyof AttachedModules>({ props, owner, setters }: {
    props: Props;
    owner: Name;
    setters: { [Key in keyof Props]?: (owner: AttachedModules[Name], value: Written<Props[Key]>) => void };
  }) {
    for (const key of Object.keys(setters)) {
      const isSetter = isKeyOf(setters, key);
      if (isSetter) {
        this.followAttached({
          props,
          key,
          owner,
          apply: setters[key]
        });
      }
    }
  }

  private followAttached<
    Props extends object,
    Key extends keyof Props,
    Name extends keyof AttachedModules
  >({ props, key, owner, apply }: {
    props: Props;
    key: Key;
    owner: Name;
    apply: ((owner: AttachedModules[Name], value: Written<Props[Key]>) => void) | undefined;
  }) {
    this.property({
      props,
      key,
      apply(value) {
        const loaded = ownerNamed(owner);
        const isLoaded = loaded !== undefined;
        if (!isLoaded) {
          throw new Error(`${String(key)} needs the ${owner} module: name the prop in a .svelte file, or await preloadAttachedOwners(["${owner}"])`);
        }

        apply?.(loaded, value);
      }
    });
  }

  /** The property the children are: a child, when there is one, is the value. */
  contentProperty<Props extends { children?: Snippet }, Key extends keyof Props>({ props, key, apply }: {
    props: Props;
    key: Key;
    apply: (value: Written<Props[Key]>) => void;
  }) {
    this.follow({
      props,
      key,
      apply,
      isBlocked: () => props.children !== undefined
    });
  }

  // The effect both kinds of property share: the prop's value is written to
  // the control unless it is unset, a snippet (a <property> element fills the
  // property) or `isBlocked` (read inside the effect, so it is tracked) says
  // something else holds the value.
  private follow<Props extends object, Key extends keyof Props>({ props, key, apply, isBlocked }: {
    props: Props;
    key: Key;
    apply: (value: Written<Props[Key]>) => void;
    isBlocked: () => boolean;
  }) {
    const isGiven = key in props;
    if (!isGiven) {
      return;
    }

    this.writeNowAndFollow({
      origin: `prop "${String(key)}"`,
      wanted() {
        const value = props[key];
        const isWritable = isValue(value) && value !== undefined && !isBlocked();
        return isWritable ? value : undefined;
      },
      apply
    });
  }

  // Writes the value now, while the control is still out of the window (the
  // renderer places a generated component's control once it is linked), then
  // each time it changes. A value that only an effect writes lands after WinUI
  // has applied the control's template, which then plays the visual state's
  // transition: a switch on from the start fades in from the "off" colours.
  // `undefined` writes nothing.
  private writeNowAndFollow<Value>({ origin, wanted, apply }: {
    origin: string;
    wanted: () => Value | undefined;
    apply: (value: Given<Value>) => void;
  }) {
    const writeIfWanted = (value: Value | undefined) => {
      if (value !== undefined) {
        this.write({
          origin,
          action: () => apply(value)
        });
      }
    };
    let written = untrack(wanted);
    writeIfWanted(written);
    $effect(() => {
      const value = wanted();
      const isWritten = value === written;
      written = undefined;

      if (!isWritten) {
        writeIfWanted(value);
      }
    });
  }

  /**
   * A property the app binds: the prop's value is written to the control, and
   * a change the user makes through `subscribers`' events is written back.
   */
  bindable<Bound extends object, Key extends keyof Bound>({ bound, key, access, subscribers }: {
    bound: Bound;
    key: Key;
    access: Access<Bound[Key]>;
    subscribers: readonly Subscribe[];
  }) {
    const origin = `bound prop "${String(key)}"`;
    const apply = () => {
      const value = bound[key];
      const isSet = value !== undefined;
      if (isSet) {
        this.write({
          origin,
          action: () => access.write(value)
        });
      }
    };
    this.writeNowAndFollow({
      origin,
      wanted: () => bound[key],
      apply: value => access.write(value)
    });
    for (const subscribe of subscribers) {
      this.add(
        subscribe(
          guarded({
            origin: `change of bound prop "${String(key)}"`,
            callback: () => this.changedByUser({
              bound,
              key,
              read: access.read,
              restore: apply
            })
          })
        )
      );
    }
  }

  private changedByUser<Bound extends object, Key extends keyof Bound>({ bound, key, read, restore }: {
    bound: Bound;
    key: Key;
    read: () => Bound[Key];
    restore: () => void;
  }) {
    if (this.isWriting) {
      return;
    }

    // The renderer changed the control's items: the app's value stands, and is
    // written again once the items are in place.
    if (isStructureSyncing()) {
      void tick().then(() => this.isLinked && restore());
      return;
    }

    writeOutsideForcedLayout(() => {
      const current = read();
      const isChanged = current !== bound[key];
      if (isChanged) {
        bound[key] = current;
        // The app has had its say on the change (its setter, its handlers):
        // when the prop does not hold what the control shows, the app refused it.
        void tick().then(() => {
          const isRefused = this.isLinked && bound[key] !== read();
          if (isRefused) {
            restore();
          }
        });
      }
    });
  }

  private write({ origin, action }: {
    origin: string;
    action: () => void;
  }) {
    const isAlreadyWriting = this.isWriting;
    this.isWriting = true;
    try {
      action();
    } catch (error) {
      reportUiError({
        error,
        origin
      });
    } finally {
      this.isWriting = isAlreadyWriting;
    }
  }

  /** Unlinks the control: every subscription ends. */
  dispose() {
    this.isLinked = false;
    for (const cleanup of this.cleanups.splice(0)) {
      cleanup();
    }
  }
}
