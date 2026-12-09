import type { DotnetEventHandlers, DotnetPropertyValue } from "#src/dotnet/control/bound-control.js";
import type { Snippet } from "svelte";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

/** A control that crosses to .NET: any `FrameworkElement`. */
export type DotnetElement = FrameworkElement;

/** The props of `HostControl`, which generated components render. */
export interface HostControlProps {
  /** The full .NET type name. */
  readonly type: string;
  /** The absolute path of the library's assembly; omitted for a type of the host itself. */
  readonly library?: string;
  readonly properties: Readonly<Record<string, DotnetPropertyValue<DotnetElement>>>;
  readonly events: DotnetEventHandlers;
  /** Svelte content the control shows as its `Content`, in a `Grid` made for it. */
  readonly children?: Snippet | undefined;
}
