import type { ControlTemplate, DataTemplate, Geometry, ImageSource, ItemsPanelTemplate, ResourceDictionary, UIElement } from "#src/components/generated/bindings.js";
import type { ClassValue } from "svelte/elements";
import type { NodeAttachment } from "#src/renderer/host/control.js";
import type { Brush, DoubleCollection, FontFamily, GridUnitType, InputScope, InputScopeNameValue, PointCollection, Style, Uri } from "#src/components/generated/bindings.js";
import type { ColorInput, ColorText, DateInput, GridLengthText, NumbersInput, ObjectInput, ObjectReferenceInput, PointInput, PointListInput, RectInput, TimeSpanInput } from "#src/components/values/values.js";
import type { projection } from "./members.ts";
import type { ThemeBrush } from "#src/components/generated/theme-brushes.js";
import type { PictureSource } from "#src/winrt/picture-source.js";
import type { IMediaPlaybackSource } from "#winui/windows/media/playback/IMediaPlaybackSource";
import type { FontFamilyName } from "#src/components/values/font-family-name.js";
import type { FluentGlyphCode, FluentGlyphValue } from "#src/components/fluent-glyph.js";
import type { ResourceRecordInput } from "#src/components/elements/resource-record.js";

/**
 * RelativePanel places an element by another element, or by that element's
 * name.
 */
export type ElementReferenceInput = string | UIElement;

/**
 * What every component takes besides its control's properties; the element
 * itself gets them (the CSS runtime reads them).
 */
export interface ElementProps {
  class?: ClassValue;
  style?: string;
  // An `@attach` on the component, handed on to its element.
  [attachment: symbol]: NodeAttachment;
}

/**
 * A member of an enum: its WinUI name (`"Compact"`) or its value
 * (`AppBarClosedDisplayMode.Compact`), and nothing else.
 */
export type EnumInput<Table extends Record<string, number>> = keyof Table | Table[keyof Table];

/**
 * A member of a flag enum (one WinUI marks `[Flags]`), or a list of member
 * names the prop combines (`["Control", "Shift"]`).
 */
export type FlagsInput<Table extends Record<string, number>> = EnumInput<Table> | readonly (keyof Table)[];

/** A grid track's size as the bindings take it. */
export interface GridLengthValue {
  value: number;
  gridUnitType: GridUnitType;
}

/** A grid length: pixels, "Auto", "*", "2*" as XAML writes them, or WinUI's own value. */
export type GridLengthInput = number | GridLengthText | GridLengthValue;

/**
 * The brush resources an app defines itself, by key. Augment it so a brush
 * prop takes their names too:
 * `declare module "winui-svelte/components" { interface AppBrushes { BrandBrush: true } }`.
 */
export interface AppBrushes {}

/**
 * The arguments of an event as WinUI hands them to a handler: a bare WinRT
 * object, not yet the class (`RoutedEventArgs`, `KeyRoutedEventArgs`) its
 * event is documented with. `Projection` names that class:
 * `projectAs(args, KeyRoutedEventArgs)` reads the arguments as one.
 */
export type EventArguments<Projection extends object> = object & {
  readonly [projection]?: Projection;
};

/** A color as text, one of WinUI's theme brushes (`ThemeBrush`), an app's own (`AppBrushes`), or a brush. */
export type BrushInput = ColorText | ThemeBrush | keyof AppBrushes | Brush;

/**
 * A URI string (a `.svg` is an SVG image, any other a bitmap), an image source,
 * or the bytes of an image file (SVG text is told by its `<svg` element).
 */
export type ImageSourceInput = PictureSource<ImageSource | Uint8Array | ArrayBuffer>;

/** A media URI or a playback source (a MediaPlayerElement's `source`). */
export type MediaPlaybackSourceInput = string | IMediaPlaybackSource;

/** Path data as XAML writes it ("M0,0 L10,10 Z") or a geometry. */
export type GeometryInput = string | Geometry;

/** A font family name or a font family. */
export type FontFamilyInput = FontFamilyName | (string & Record<never, never>) | FontFamily;

/** An icon glyph: a Fluent name ("Save"), its code point (`FluentGlyph.Save`), code points to compose, or text. */
export type GlyphInput = FluentGlyphValue | (string & Record<never, never>) | readonly FluentGlyphCode[];

/** A URI string or a URI. */
export type UriInput = string | Uri;

/** XAML text (see `xamlOf`) or a ControlTemplate. */
export type ControlTemplateInput = string | ControlTemplate;

/** XAML text (see `xamlOf`) or a DataTemplate. */
export type DataTemplateInput = string | DataTemplate;

/** XAML text (see `xamlOf`) or an ItemsPanelTemplate. */
export type ItemsPanelTemplateInput = string | ItemsPanelTemplate;

/**
 * CSS class names (the rules a component's `<style>` declares for them make
 * the Style) or a Style.
 */
export type StyleInput = string | Style;

/**
 * What the build makes of a Style prop written in a component that has a
 * `<style>`: the value and the component's scope class, so the scoped rules
 * of that component match the class names.
 */
export type ScopedStyleInput = readonly [StyleInput | null | undefined, string];

/** A record of resources (see `ResourceRecordInput`) or a ResourceDictionary. */
export type ResourcesInput = ResourceRecordInput | ResourceDictionary;

/** A nullable boolean property such as ToggleButton.IsChecked. */
export type NullableBooleanInput = boolean | null;

/** A nullable number property (an animation's `to`): a number, or null for unset. */
export type NullableDoubleInput = number | null;

/** A time span (see `TimeSpanInput`), or null for unset (Timeline.beginTime). */
export type NullableTimeSpanInput = TimeSpanInput | null;

/** A date (see `DateInput`), or null for none picked (DatePicker.selectedDate). */
export type NullableDateInput = DateInput | null;

/** A point, or null for unset. */
export type NullablePointInput = PointInput | null;

/** A rect, or null for unset. */
export type NullableRectInput = RectInput | null;

/** A color (see `ColorInput`), or null for unset. */
export type NullableColorInput = ColorInput | null;

/**
 * The items a control shows: a WinRT collection (or null) as it is, or an
 * array, which is made a collection of boxed items.
 */
export type CollectionInput = ObjectReferenceInput | readonly ObjectInput[];

/** A list of points: points or text of coordinate pairs, or a `PointCollection`. */
export type PointCollectionInput = PointListInput | PointCollection;

/** A list of numbers (a dash pattern): numbers or text, or a `DoubleCollection`. */
export type DoubleCollectionInput = NumbersInput | DoubleCollection;

/** An input mode by name or number, several of them, or an `InputScope`. */
export type InputScopeInput =
  | EnumInput<typeof InputScopeNameValue>
  | readonly EnumInput<typeof InputScopeNameValue>[]
  | InputScope;
