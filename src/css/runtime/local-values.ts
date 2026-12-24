import { LOCAL_PROPERTIES, LocalKind } from "#src/css/runtime/engine/inline-locals.js";
import { parseColor } from "#src/components/values/values.js";
import type { ProjectedType } from "./native-members.ts";
import { memberOf, readMember } from "./native-members.ts";

/** A WinUI class that declares dependency properties (`Border.paddingProperty`). */
type PropertyOwner = ProjectedType<object>;

/** The classes the local values of a style attribute reach. */
export interface LocalValueWinui {
  projectAs(value: unknown, type: PropertyOwner): object;
  SolidColorBrush: new (color: { a: number; r: number; g: number; b: number }) => object;
  UIElement: PropertyOwner;
  FrameworkElement: PropertyOwner;
  Control: PropertyOwner;
  Border: PropertyOwner;
  Panel: PropertyOwner;
  Grid: PropertyOwner;
  StackPanel: PropertyOwner;
  RelativePanel: PropertyOwner;
  ContentPresenter: PropertyOwner;
  TextBlock: PropertyOwner;
}

type OwnerName = Exclude<keyof LocalValueWinui, "projectAs" | "SolidColorBrush">;

// The classes that declare each property, most likely first: Padding,
// Background and CornerRadius are declared again by each class that has them.
const OWNERS: Readonly<Record<string, readonly OwnerName[]>> = {
  Opacity: ["UIElement"],
  Padding: ["Control", "Border", "Grid", "StackPanel", "RelativePanel", "ContentPresenter", "TextBlock"],
  Background: ["Control", "Border", "Panel", "ContentPresenter"],
  CornerRadius: ["Control", "Border", "Grid", "StackPanel", "RelativePanel", "ContentPresenter"]
};

const FRAMEWORK_OWNERS: readonly OwnerName[] = ["FrameworkElement"];

function numbersOf(value: string) {
  const [first = 0, second = 0, third = 0, fourth = 0] = value.split(",").map(Number);
  return [first, second, third, fourth] as const;
}

/**
 * What sets and clears the local values of a style attribute (`LOCAL_PROPERTIES`),
 * converting their XAML text to what WinUI takes, without XAML's parser.
 */
export function createLocalValueWriter(winui: LocalValueWinui) {
  function nativeValueOf({ property, value }: {
    property: string;
    value: string;
  }) {
    const kind = LOCAL_PROPERTIES.get(property)?.kind;
    switch (kind) {
      case LocalKind.THICKNESS: {
        const [left, top, right, bottom] = numbersOf(value);
        return {
          left,
          top,
          right,
          bottom
        };
      }
      case LocalKind.CORNERS: {
        const [topLeft, topRight, bottomRight, bottomLeft] = numbersOf(value);
        return {
          topLeft,
          topRight,
          bottomRight,
          bottomLeft
        };
      }
      case LocalKind.COLOR: {
        const color = parseColor(value);
        return color === null ? null : new winui.SolidColorBrush(color);
      }
      default:
        return Number(value);
    }
  }

  // ClearValue with the property of the first class the control answers as.
  function clearLocal({ control, property }: {
    control: object;
    property: string;
  }) {
    const key = `${memberOf(property)}Property`;
    for (const name of OWNERS[property] ?? FRAMEWORK_OWNERS) {
      const owner = winui[name];
      try {
        const projected = winui.projectAs(control, owner);
        const clearValue = readMember({
          target: projected,
          key: "clearValue"
        });
        const dependencyProperty = readMember({
          target: owner,
          key
        });
        if (typeof clearValue === "function") {
          clearValue.call(projected, dependencyProperty);
          return;
        }
      } catch {
        // Not this class: QueryInterface refused it.
      }
    }
  }

  function setLocal({ control, property, value }: {
    control: object;
    property: string;
    value: string;
  }) {
    const member = memberOf(property);
    const nativeValue = nativeValueOf({
      property,
      value
    });
    const canSet = member in control && nativeValue !== null;
    if (!canSet) {
      return null;
    }

    Object.assign(control, { [member]: nativeValue });
    return () => clearLocal({
      control,
      property
    });
  }

  return {
    setLocal,
    clearLocal
  };
}
