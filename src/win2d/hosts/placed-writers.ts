import { PlacedProperty } from "#src/css/translate/anchor/anchored/anchored-lifecycle.js";
import { Canvas } from "#winui/microsoft/ui/xaml/controls/Canvas";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

/** The dependency property and the writer of each property a placement writes, of one element. */
export function placedWriters(element: FrameworkElement) {
  return new Map<PlacedProperty, {
    readonly dependency: Parameters<FrameworkElement["clearValue"]>[0];
    write(value: number): void;
  }>([
    [PlacedProperty.LEFT, {
      dependency: Canvas.leftProperty,
      write: value => Canvas.setLeft(element, value)
    }],
    [PlacedProperty.TOP, {
      dependency: Canvas.topProperty,
      write: value => Canvas.setTop(element, value)
    }],
    [PlacedProperty.WIDTH, {
      dependency: FrameworkElement.widthProperty,
      write(value) {
        element.width = value;
      }
    }],
    [PlacedProperty.HEIGHT, {
      dependency: FrameworkElement.heightProperty,
      write(value) {
        element.height = value;
      }
    }],
    [PlacedProperty.MIN_WIDTH, {
      dependency: FrameworkElement.minWidthProperty,
      write(value) {
        element.minWidth = value;
      }
    }],
    [PlacedProperty.MIN_HEIGHT, {
      dependency: FrameworkElement.minHeightProperty,
      write(value) {
        element.minHeight = value;
      }
    }],
    [PlacedProperty.MAX_WIDTH, {
      dependency: FrameworkElement.maxWidthProperty,
      write(value) {
        element.maxWidth = value;
      }
    }],
    [PlacedProperty.MAX_HEIGHT, {
      dependency: FrameworkElement.maxHeightProperty,
      write(value) {
        element.maxHeight = value;
      }
    }]
  ]);
}
