import type { ProjectedType } from "./native-members.ts";
import { memberOf, readMember } from "./native-members.ts";
import type { BoxedValue } from "#src/winrt/native-value.js";
import { call, isRecord } from "#src/renderer/host/values/reflect.js";

/** What styling a part of a text touches of WinUI. */
export interface PartWinui {
  Setter: ProjectedType<{ readonly property: object }>;
  XamlReader: { load(xaml: string): BoxedValue };
  projectAs<Instance extends object>(value: unknown, type: ProjectedType<Instance>): Instance;
}

/** A Style as it is given to a control, with what a part of a text is styled from instead. */
export interface StyleChange {
  control: object;
  style: object | null;
  /** The WinUI properties the Style sets, in its order. */
  properties: readonly string[];
  /** The XAML of an element that has those properties as its own values. */
  valuedXaml: () => string;
  /** The XAML of one that has none. */
  plainXaml: () => string;
}

/**
 * Styles the parts of a text (a run, a paragraph, a link), which WinUI gives
 * no Style: each property the Style would set is written on the part, from an
 * element of the same type that XAML's reader made, and cleared again when the
 * style stops setting it. A property a prop already set is left alone.
 */
export function createPartStyler(winui: PartWinui) {
  const written = new WeakMap<object, object[]>();

  function made({ control, xaml }: {
    control: object;
    xaml: string;
  }) {
    const type: ProjectedType<object> = control.constructor;
    return winui.projectAs(winui.XamlReader.load(xaml), type);
  }

  // WinUI answers with one object of its own for "no value here", which a projection wraps anew each time
  function hasSame({ control, other, property }: {
    control: object;
    other: object;
    property: object;
  }) {
    return String(call(control, "readLocalValue", property)) === String(call(other, "readLocalValue", property));
  }

  return ({ control, style, properties, valuedXaml, plainXaml }: StyleChange) => {
    for (const property of written.get(control) ?? []) {
      call(control, "clearValue", property);
    }

    written.delete(control);
    const setters = readMember({
      target: style,
      key: "setters"
    });
    if (!isRecord(setters)) {
      return;
    }

    const valued = made({
      control,
      xaml: valuedXaml()
    });
    const plain = made({
      control,
      xaml: plainXaml()
    });
    written.set(
      control, properties.flatMap((name, i) => {
      const { property } = winui.projectAs(call(setters, "getAt", i), winui.Setter);
      const isChosen = !hasSame({
        control,
        other: plain,
        property
      });
      if (isChosen) {
        return [];
      }

      const member = memberOf(name);
      Object.assign(control, {
        [member]: readMember({
          target: valued,
          key: member
        })
      });
      return [property];
    })
    );
  };
}
