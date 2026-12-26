import { call, read, write as writeMember } from "#src/renderer/host/values/reflect.js";
import { reportUiError } from "#src/runtime/ui-errors.js";

// Gives a control back what a property has without a value of the app's: the
// value of its style, or of a control just made where WinUI has no dependency
// property for it. Only a prop that a save removed is reset, so the bindings,
// where the classes that declare the properties are, load with the first.

interface Bindings {
  readonly owners: Readonly<Record<string, unknown>>;
  readonly projectAs: (value: object, owner: object) => unknown;
}

type Class = new () => object;

let loading: Promise<Bindings | undefined> | undefined;

function isClass(value: unknown): value is Class {
  return typeof value === "function";
}

function isProjection(value: unknown): value is Bindings["projectAs"] {
  return typeof value === "function";
}

async function loadBindings() {
  try {
    const [owners, { projectAs }] = await Promise.all([import("#src/components/generated/bindings.js"), import("#src/winui.js")]);
    const project: unknown = projectAs;
    return isProjection(project) ? {
      owners,
      projectAs: project
    } satisfies Bindings : undefined;
  } catch {
    // No bindings, as in a test: what the control's own class says is all there is
    return undefined;
  }
}

function withInitial({ text, change }: { readonly text: string; readonly change: (initial: string) => string }) {
  return change(text.slice(0, 1)) + text.slice(1);
}

// `canvasLeft` is the property `left` that Canvas gives to what is in it
function dependencyKey({ owner, key }: { readonly owner: Class; readonly key: string }) {
  const prefix = withInitial({
    text: owner.name,
    change: initial => initial.toLowerCase()
  });
  const attached = key.startsWith(prefix) ? withInitial({
    text: key.slice(prefix.length),
    change: initial => initial.toLowerCase()
  }) : "";
  return [key, attached].map(name => `${name}Property`).find(name => Object.hasOwn(owner, name));
}

// Whether a class declares the property and the control took its value back
function hasCleared({ control, owner, key, projected = control }: {
  readonly control: object;
  readonly owner: unknown;
  readonly key: string;
  readonly projected?: unknown;
}) {
  const name = isClass(owner) ? dependencyKey({
    owner,
    key
  }) : undefined;
  const isDeclared = name !== undefined && isClass(owner) && typeof projected === "object" && projected !== null;
  if (!isDeclared) {
    return false;
  }

  const canClear = typeof read(projected, "clearValue") === "function";
  if (canClear) {
    call(projected, "clearValue", read(owner, name));
  }

  return canClear;
}

function clear({ control, key, bindings }: {
  readonly control: object;
  readonly key: string;
  readonly bindings: Bindings;
}) {
  return Object.values(bindings.owners).some(owner => {
    const isOwner = isClass(owner) && dependencyKey({
      owner,
      key
    }) !== undefined;
    if (!isOwner) {
      return false;
    }

    try {
      const isAttached = !Object.hasOwn(owner, `${key}Property`);
      return hasCleared({
        control,
        owner,
        key,
        projected: isAttached ? control : bindings.projectAs(control, owner)
      });
    } catch {
      // Not this class: QueryInterface refused it
      return false;
    }
  });
}

function hasSetter({ target, key }: { readonly target: object; readonly key: string }) {
  const chain = [target];
  // Grows as it goes, up to the class every object is of
  for (const owner of chain) {
    const parent: unknown = Object.getPrototypeOf(owner);
    const hasParent = typeof parent === "object" && parent !== null;
    if (hasParent) {
      chain.push(parent);
    }
  }

  const descriptor = chain.map(owner => Object.getOwnPropertyDescriptor(owner, key)).find(own => own !== undefined);
  return descriptor?.set !== undefined || descriptor?.writable === true;
}

function takeFresh({ control, key }: { readonly control: object; readonly key: string }) {
  const owner: unknown = control.constructor;
  const isSettable = hasSetter({
    target: control,
    key
  });
  if (!isSettable) {
    return;
  }

  if (isClass(owner)) {
    writeMember(control, key, read(new owner(), key));
  }
}

/**
 * Takes the app's value off a control's property.
 *
 * @param options - The control, the prop that is gone, what runs a write of the control, and whether the prop is still gone.
 */
export function resetProperty({ control, key, write, isGone }: {
  readonly control: object;
  readonly key: string;
  readonly write: (action: () => void) => void;
  readonly isGone: () => boolean;
}) {
  loading ??= loadBindings();
  loading.then(bindings => {
    if (!isGone()) {
      return;
    }

    write(() => {
      const isCleared = bindings !== undefined && clear({
        control,
        key,
        bindings
      }) || hasCleared({
        control,
        owner: control.constructor,
        key
      });
      if (!isCleared) {
        takeFresh({
          control,
          key
        });
      }
    });
  }).catch((error: unknown) => {
    reportUiError({
      error,
      origin: `prop "${key}", which is no longer given`
    });
  });
}
