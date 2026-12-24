import type { TextElement } from "#winui/microsoft/ui/xaml/documents/TextElement";
import { FrameworkElement, projectAs, RichTextBlock, Shape, SolidColorBrush, TextBlock, VisualTreeHelper } from "#src/components/generated/bindings.js";

// What WinUI says of the controls the example styled.

const HEXADECIMAL = 16;
const CHANNEL_DIGITS = 2;

/** The controls whose templates draw an accent, and the part of each that is all of it. */
const ACCENTED_PARTS = new Map([
  ["check", "NormalRectangle"],
  ["toggle", "SwitchKnobBounds"],
  ["slider", "HorizontalDecreaseRect"],
  ["progress", "DeterminateProgressBarIndicator"]
]);

function answered<Result>(read: () => Result) {
  try {
    return read();
  } catch {
    return null;
  }
}

/** The size of a control and, for a text block, what its style set. */
export function readingOf(control: FrameworkElement) {
  const block = answered(() => projectAs(control, TextBlock));
  const rich = block === null ? answered(() => projectAs(control, RichTextBlock)) : null;
  return {
    width: control.actualWidth,
    height: control.actualHeight,
    ...block !== null && {
      text: block.text,
      fontSize: block.fontSize,
      fontStretch: block.fontStretch,
      fontStyle: block.fontStyle,
      decorations: block.textDecorations,
      isColorFont: block.isColorFontEnabled,
      isTextScaled: block.isTextScaleFactorEnabled,
      contrast: block.highContrastAdjustment,
      readingOrder: block.textReadingOrder
    },
    ...rich !== null && {
      indent: rich.textIndent
    }
  };
}

function hex({ color }: SolidColorBrush) {
  return [color.r, color.g, color.b].map(channel => channel.toString(HEXADECIMAL).padStart(CHANNEL_DIGITS, "0")).join("");
}

/** What the style set on a part of a text. */
export function partOf(part: TextElement) {
  return {
    fontSize: part.fontSize,
    fontStyle: part.fontStyle,
    weight: part.fontWeight.weight,
    color: hex(projectAs(part.foreground, SolidColorBrush))
  };
}

// The color a named part of a control's template is filled with, as RRGGBB; empty before the template is there.
function fillOf({ control, name }: {
  control: FrameworkElement;
  name: string;
}) {
  return answered(() => {
    const root = projectAs(VisualTreeHelper.getChild(control, 0), FrameworkElement);
    return hex(projectAs(projectAs(root.findName(name), Shape).fill, SolidColorBrush));
  }) ?? "";
}

/** The color each accented control draws its accent in. */
export function accentsOf(controls: Readonly<Record<string, FrameworkElement>>) {
  return Object.fromEntries(
    [...ACCENTED_PARTS].map(([name, part]) => {
      const control = controls[name];
      return [name, control === undefined ? "" : fillOf({
        control,
        name: part
      })];
    })
  );
}
