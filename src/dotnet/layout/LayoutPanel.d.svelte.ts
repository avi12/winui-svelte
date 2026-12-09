import type { PanelLayout } from "./layout-types.ts";
import type { Component, Snippet } from "svelte";

/** A panel whose measure and arrange are `layout`'s; needs `loadDotnet`. */
declare const LayoutPanel: Component<{
  readonly layout: PanelLayout;
  readonly children?: Snippet | undefined;
}>;
export default LayoutPanel;
