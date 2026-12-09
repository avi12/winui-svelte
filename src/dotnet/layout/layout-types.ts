import type { UIElement } from "#winui/microsoft/ui/xaml/UIElement";

/** A size in view pixels; `Infinity` means unconstrained. */
export interface LayoutSize {
  readonly width: number;
  readonly height: number;
}

/** A place in view pixels. */
export interface LayoutRect extends LayoutSize {
  readonly x: number;
  readonly y: number;
}

/** A child of a `LayoutPanel`, while the panel measures or arranges. */
export interface LayoutChild {
  readonly element: UIElement;
  /** Asks the child for the size it wants within `available`. */
  measure(available: LayoutSize): LayoutSize;
  /** The size the last `measure` gave. */
  desiredSize(): LayoutSize;
  arrange(place: LayoutRect): void;
}

/** What a `LayoutPanel` does its measure and arrange by. */
export interface PanelLayout {
  /** The size the panel wants; every child that is to show must be measured. */
  measure(options: {
    readonly available: LayoutSize;
    readonly children: readonly LayoutChild[];
  }): LayoutSize;
  /** Places the children in the size the panel got. */
  arrange(options: {
    readonly final: LayoutSize;
    readonly children: readonly LayoutChild[];
  }): void;
}

/** One item a virtualizing layout wants shown, and where. */
export interface VirtualItem extends LayoutRect {
  readonly index: number;
}

/** The geometry of an `ItemsRepeater`: only the items it returns are made. */
export type VirtualLayout = (options: {
  readonly count: number;
  readonly available: LayoutSize;
  /** The part of the content to fill: what is visible, plus what the repeater keeps ready. */
  readonly visible: LayoutRect;
}) => {
  readonly extent: LayoutSize;
  readonly items: readonly VirtualItem[];
};
