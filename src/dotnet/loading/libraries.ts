import { dotnetDescriptionSchema } from "#src/dotnet/host/contract.js";
import type { DotnetHost } from "#src/dotnet/host/contract.js";
import { DotnetContractMismatch, DotnetError } from "#src/dotnet/loading/errors.js";
import { subscribeDotnetEvent } from "#src/dotnet/host/events.js";
import type { DotnetEventArguments } from "#src/dotnet/host/events.js";
import { DOTNET_REBUILT_HOOK } from "#src/vite/dev/live/events.js";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

/** How controls cross between the host's addresses and this thread's projections. */
export interface ElementPointers<TElement> {
  /** Takes over the one reference the host added to the pointer at `address`. */
  adopt(address: string): TElement;

  /** Calls `use` with the element's address, which stays valid until `use` returns. */
  lend(element: TElement, use: (address: string) => void): void;
}

/** A value `setProperty` takes; `null` clears the property. */
export type DotnetValue = boolean | number | string | null;

function parseDescription(json: string) {
  try {
    return dotnetDescriptionSchema.parse(JSON.parse(json));
  } catch (error) {
    throw new DotnetContractMismatch("The .NET host's description does not match the contract", { cause: error });
  }
}

/** The .NET libraries of this thread, over the C# host. */
export function createDotnetLibraries<TElement>({ host, pointers }: {
  readonly host: DotnetHost;
  readonly pointers: ElementPointers<TElement>;
}) {
  function controlOf(element: TElement) {
    return {
      /** The control itself, for `<host element={...}>`. */
      element,
      setProperty({ property, value }: {
        readonly property: string;
        readonly value: DotnetValue;
      }) {
        pointers.lend(element, address => host.SetProperty(address, property, JSON.stringify(value)));
      },
      setElement({ property, child }: {
        readonly property: string;
        readonly child: TElement;
      }) {
        pointers.lend(element, address => {
          pointers.lend(child, childAddress => host.SetElement(address, property, childAddress));
        });
      },
      /** Returns what ends the subscription. */
      subscribe({ eventName, handler }: {
        readonly eventName: string;
        readonly handler: (eventArguments: DotnetEventArguments) => void;
      }) {
        let unsubscribe: (() => void) | undefined;
        pointers.lend(element, control => {
          unsubscribe = subscribeDotnetEvent({
            host,
            control,
            eventName,
            handler
          });
        });
        return () => unsubscribe?.();
      }
    };
  }

  const replacementListeners = new Set<() => void>();

  return {
    /** Puts a rebuilt assembly in place of the loaded library of the same file name. */
    replaceLibrary(builtPath: string) {
      const isReplaced = host.ReplaceLibrary(builtPath);
      if (isReplaced) {
        for (const listener of replacementListeners) {
          listener();
        }
      }

      return isReplaced;
    },
    /** Calls `listener` after a library was replaced; returns what stops that. */
    onReplaced(listener: () => void) {
      replacementListeners.add(listener);
      return () => {
        replacementListeners.delete(listener);
      };
    },
    /** Loads a control library by absolute path; repeating it does nothing. */
    useLibrary(assemblyPath: string) {
      host.LoadLibrary(assemblyPath);
    },
    /** Loads a control library by absolute path and returns what it holds. */
    loadLibrary(assemblyPath: string) {
      host.LoadLibrary(assemblyPath);
      return parseDescription(host.Describe(assemblyPath));
    },
    /** Gives a `ScriptPanel` its measure and arrange. */
    setPanelLayout({ element, measure, arrange }: {
      readonly element: TElement;
      readonly measure: (size: string) => string;
      readonly arrange: (size: string) => string;
    }) {
      pointers.lend(element, address => host.SetPanelLayout(address, measure, arrange));
    },
    /** Lays an `ItemsRepeater` out by `measure`. */
    setRepeaterLayout({ element, measure }: {
      readonly element: TElement;
      readonly measure: (request: string) => string;
    }) {
      pointers.lend(element, address => host.SetRepeaterLayout(address, measure));
    },
    /** A new control of the full .NET type name. */
    create(typeName: string) {
      return controlOf(pointers.adopt(host.Create(typeName)));
    }
  };
}

/** What `createDotnetLibraries` returns. */
export type DotnetLibraries<TElement> = ReturnType<typeof createDotnetLibraries<TElement>>;

const published: { libraries?: DotnetLibraries<FrameworkElement> } = {};

/** Makes the thread's libraries the ones generated components use. */
export function publishDotnetLibraries(libraries: DotnetLibraries<FrameworkElement>) {
  published.libraries = libraries;
  // Under the dev server, a rebuilt C# project arrives here.
  Object.assign(globalThis, { [DOTNET_REBUILT_HOOK]: libraries.replaceLibrary });
}

/** The thread's libraries; throws before `loadDotnet`. */
export function loadedDotnetLibraries() {
  const { libraries } = published;
  if (!libraries) {
    throw new DotnetError("Await loadDotnet() before using a .NET component");
  }

  return libraries;
}
