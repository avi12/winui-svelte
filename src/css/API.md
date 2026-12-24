# winui-svelte CSS: the interface

A component's `<style>` block becomes WinUI Styles in two steps: the Vite
plugin translates it at build time (pure, no WinUI), the runtime applies it
(`native.ts` is the only part that touches WinUI)
[SUPPORT.md](SUPPORT.md) lists every CSS feature browsers have, with whether it
is taken and, where it is not, why

## What the renderer calls (`src/css/index.ts`)

```ts
// Once, after Application.create has installed WinUI's own resources.
// `winui` is the package's WinUI import site (`import * as winui`): it needs
// Application, ResourceDictionary, Style, Setter, FrameworkElement, XamlReader,
// PropertyValue, projectAs, ColumnDefinition, RowDefinition, GridUnitType.
installCss(winui: CssWinui): void;

// For every element the renderer creates; `elementType` is the tag ("border",
// "text-block"). Skip it for an element that never gets class, style or style:.
styledElement(control: object, elementType: string): StyledElement;

interface StyledElement {
  setClasses(classNames: string): void;                        // the whole class attribute, on every change
  setInlineStyle(cssText: string | null): void;                // the whole style attribute (Svelte merges style:name={value} into it)
  dispose(): void;                                             // when the element is removed
}
```

The renderer's `class` handler becomes `styled.setClasses(String(value))`, its
`style` handler `styled.setInlineStyle(...)` (a removed attribute is
`setClasses("")` / `setInlineStyle(null)`)
A class no sheet knows applies nothing and
leaves the element alone (so a hand-applied Style survives); a throw means a
declaration the element's type cannot take, with the rule it came from

Order does not matter between `installCss` and component modules: a sheet
registered before it is merged by it

## What a component imports (`src/css/vite.ts`)

```ts
import { winuiCss } from "winui-svelte/css/vite";

svelte({ compilerOptions })   // the SAME options below
winuiCss({ root, compilerOptions, runtimeModule: "winui-svelte/css" })
```

The plugin adds `import ".../Card.svelte-winui-css.js"` to each compiled
component that has a `<style>`
That module is

```ts
import { registerStyleSheet } from "<runtimeModule>";
registerStyleSheet(sheet);          // sheet = StyleSheetData as JSON
if (import.meta.hot) { import.meta.hot.accept(); }
```

`registerStyleSheet` with an id it has already seen replaces the sheet, keeps
its place in the cascade, and re-applies the classes of every live element
Svelte's default scoping class depends on `rootDir`; the component and its
sheet read it from the same `compilerOptions`, and the markup's instances get
the class out of a Svelte compile of the same file, never a hash of our own

Without Vite (tests, the window kit), `compileSheetModule({ filename, source,
sheetId, resources, runtimeModule })` returns the module's code (or null for no
`<style>`); append it to the compiled component
`compileCssFileModule({ source, sheetId, resources, runtimeModule })` does the same for a
shared `.css` file

## Shared styles: a `.css` file

A component imports a stylesheet for its side effect, and the file's rules
apply to the whole window, as the rules of a component's `<style>` do

```svelte
<script>
  import "./theme.css";
</script>
```

```css
/* theme.css */
:root { --neon-cyan: #0ff }
text-block { font-size: 12px }
```

- The file is translated like a `<style>` (same properties, same diagnostics), with no scoping, so its selectors are global
- A custom property it declares on `:root` is an app-wide resource, and `var(--neon-cyan)` in the importing component's `<style>` resolves to it
- Editing the file restyles the open window in place
- The import must be relative and end in `.css`; a package's stylesheet is not touched
- What it names with `@custom-media`, `@layer`, `@font-feature-values` and the `@property` of a word is known to the importing component's `<style>` too
- TypeScript needs to know the import: add `/// <reference types="winui-svelte/css/stylesheet" />` to a `.d.ts` of the app, or `"types": ["winui-svelte/css/stylesheet"]` to its tsconfig

### `@import`

A `<style>` or a `.css` file imports a stylesheet with CSS's own rule, and the
build writes the imported rules in its place:

```css
@import "./theme.css";
@import url("theme-package/colors.css") layer(base) supports(display: grid) (width >= 600px);
```

- The rules come before the importing sheet's own and are not scoped, as a browser has them; `layer`, `layer(name)`, `supports(...)` and media queries put them all under a condition
- The path is relative to the file that names it, then a package's; a web address is an error (save the file, and a web font for `@font-face`)
- A relative `url()` inside stays relative to the imported file
- A file that imports itself, through others or not, is read once
- An error names the imported file, its line and its text
- The dev server restyles the open window when an imported file changes, however deep; a change with an error in it leaves the window as it was
- It must come before every other rule but `@charset` (accepted when it says `"utf-8"`) and a list of `@layer` names

### `@supports`

`@supports` is answered by the build that reads it: each declaration, selector
and at-rule in the condition is translated, so it holds exactly when the build
takes it, and only the rules that hold are kept

```css
@supports (backdrop-filter: blur(8px)) and (not (float: left)) { ... }
@supports selector(.list > .row) { ... }
@supports at-rule(@container) and font-format(woff2) { ... }
```

- `not`, `and`, `or` and parentheses; `selector()`, `at-rule()`, `font-format()` (`truetype`, `opentype`, `collection`, `woff`, `woff2`) and `font-tech()` (`variations`, `features-opentype`, `color-COLRv0`, `color-SVG`, `color-sbix`, `color-CBDT`)
- What is left out is not checked, so it may hold what only a browser takes
- A function it does not know is neither true nor false, as in CSS: `not` of it does not hold either
- In a component the markup counts too: `(align-items: center)` holds there

## The pure side (no WinUI, no Svelte)

```ts
translateStyleSheet({ file, css, map, resources, imports, scopes }): { sheet: StyleSheetData, diagnostics }
formatDiagnostic(diagnostic): string   // "file:line:column: <property> has no WinUI meaning (<why>)"
```

`resources` is `loadWinuiCatalogue()` (node): the resource names in
`winui-resources.g.json`, exported from WinUI's generic.xaml by
`scripts/css/export-winui-resources.ts`
`imports` reads the files of its `@import`s (`createImportReader`), and `scopes`
are what the stylesheets it is used with declare (the `scope` each translation
returns)

## Scoping

A rule in a component's `<style>` reaches the elements and the component
instances that component writes, and nothing else; `:global(...)` and
`:global { }` escape the scope, as in Svelte 5
Svelte's own compiler decides which rules match: each component instance is
read as an element (`check-box` for a `<CheckBox>` of the package when a rule
names that type, else `<winui-instance>`, with its `class`, its spreads and the
attributes a rule names) for the sheet's compile, so `.title`, `check-box` and
`.page .title` match instances, an unused
rule is Svelte's `css_unused_selector` warning, and the selectors come out as
`.title.svelte-<hash>`
A class given to a `*Style` prop (`itemContainerStyle="row"`) names no element
of the component, so the build gives the prop's value the scope class too
(`"row svelte-<hash>"`, or `[value, "svelte-<hash>"]` for an expression), the
stand-in element holds the class so Svelte counts the rule as used, and
`styleOfClasses` matches the scoped rule
The component's own compile gets the instance's `class` with the scope class
added (`class="title svelte-x"`, `class={[expr, "svelte-x"]}`; `scopeClassOf`
and `scopedMarkup` in `runtime/sheet-module.ts`), so the Style registered
under `.title.svelte-<hash>` matches only this component's `.title`
The hash is Svelte's own, of the file's path, so an edit re-registers the sheet
and re-scopes the markup with no stale class
A parent's scope does not reach the inside of a child; a child that forwards
its `class` prop to an element gets the scope class with the value, so
`clsx`-style arrays and objects are the way to pass classes on
With a spread and no `class` attribute the scope class goes before the spread,
so a `class` inside the spread replaces it

### Scoped rules without false warnings

`svelte-check`, the Svelte language server (VS Code) and WebStorm run Svelte's
plain compiler, which reads `<TextBlock class="title">` as no element and warns
`css_unused_selector` for `.title`
`winuiDiagnostics()` from `winui-svelte/preprocess` returns the pair that
removes exactly those warnings: `preprocess` reads each component with its
instances as elements (the build's own reading) and keeps the selectors still
unused; `warningFilter` drops every other `css_unused_selector`
A rule that matches nothing, instances included, still warns

```js
// svelte.config.js
import { winuiDiagnostics } from "winui-svelte/preprocess";

const winui = winuiDiagnostics();

export default {
  preprocess: [winui.preprocess],
  compilerOptions: {
    warningFilter: winui.warningFilter
  }
};
```

The editor reads a `vite.config` before `svelte.config.js`, and `winuiSvelte()`
carries the same pair for it, so a project with the plugin needs nothing more
Put `vitePreprocess()` after `winui.preprocess` as before; the filter fills
from the preprocessor of the same call, so use the two of one call

### Directives on components

`style:name={value}`, `style:name="..."`, `style:--custom={value}`,
`style:name|important` and `class:name={condition}` on a component instance
are rewritten, in the same pass, into `style` (an expression that joins the
`style` attribute and the declarations, later wins, `null`, `undefined` and
`false` omitted) and `class` (a clsx array with the scope class and a
condition object)
Both stay reactive; positions in source maps follow the rewritten markup

### A prop beats a rule

A rule, the `style` text and the directives become a Style's setters; a prop is
a local value, which WinUI ranks above them
Both forms are allowed for `isTextSelectionEnabled` and `user-select`,
`padding`, `spacing` and `gap`, `fontSize` and `font-size`; the prop wins,
and removing it brings the rule's value back
Properties the translation writes outside the Style (effects, grid tracks)
have no prop to compete with
An animation overrides either while it runs

## Opt-in groups

Some properties cost a parser, and the window's bundle has a budget
They are
not built in: a compiled sheet that uses one imports its module and registers
it (`registerPropertyGroups`), so an app that uses none carries none
A style
attribute works with them only once some sheet of the app has registered them,
and the `outline` shorthand does not work there: write `outline-width`,
`outline-style` and `outline-color`
The build also registers the groups a component's markup names: a
`style:clip-path={shape}` directive (or a static `style` attribute) opts the
window in, with or without a `<style>` that uses the property

| Module | Properties | Section |
|---|---|---|
| `winui-svelte/css/gradients` | `background-image` | Gradients |
| `winui-svelte/css/conic-gradient` | `background-image` with `conic-gradient()` | The conic painter, `conicGradientGroups` |
| `winui-svelte/css/background` | `background-image` with a file or several layers, `background-size`, `background-position`, `background-repeat`, `background-origin`, `background-clip: content-box`, `background-blend-mode` | Images and layers (`backgroundGroups`) |
| `winui-svelte/css/background-layers` | the same, where no brush of WinUI's draws it: tiles, layers, blend modes, sizes in px (with Win2D) | The painter, `backgroundLayerGroups` |
| `winui-svelte/css/transform` | `transform`, `translate`, `scale`, `rotate`, `transform-origin`, `transition` | Transforms |
| `winui-svelte/css/transition-easing` | a `transition` of a transform with a timing function or a delay (a group with no property of its own, beside `/css/transform`, `easedTransitionGroups`) | Transitions |
| `winui-svelte/css/transform-3d` | 3D functions and percentages in `transform`, `rotate` about an axis, `translate` in percent, `perspective`, `perspective-origin`, `backface-visibility` (beside `/css/transform`, `solidTransformGroups`) | 3D and percentages |
| `winui-svelte/css/motion-path` | `offset`, `offset-path`, `offset-distance`, `offset-rotate`, `offset-anchor`, `offset-position` (`offsetGroups`) | Motion paths |
| `winui-svelte/css/animation` | `animation`, `animation-*`, `@keyframes` | Animations |
| `winui-svelte/css/scroll-timeline` | `animation-timeline`, `animation-range*`, `scroll-timeline*`, `view-timeline*` | Scroll-driven animation |
| `winui-svelte/css/scroller` | `overscroll-behavior*`, `scroll-snap-*`, `scrollbar-width`, `overflow-anchor`, `scroll-axis-lock` (`scrollerGroups`) | Scrolling |
| `winui-svelte/css/into-view` | `scroll-margin*`, `scroll-padding*`, `scroll-behavior`, `scroll-initial-target` (`intoViewGroups`) | Scrolling |
| `winui-svelte/css/scrollbar-color` | `scrollbar-color` (`scrollbarColorGroups`) | Scrolling |
| `winui-svelte/css/touch` | `touch-action` (`touchGroups`) | Pointer, focus and the window |
| `winui-svelte/css/inert` | `interactivity` (`inertGroups`) | Pointer, focus and the window |
| `winui-svelte/css/window-drag` | `window-drag` (`windowDragGroups`) | Pointer, focus and the window |
| `winui-svelte/css/effects` | `aspect-ratio` | Aspect ratio |
| `winui-svelte/css/filter` | `filter`, `backdrop-filter`, `mix-blend-mode`, `mask` and its longhands | Filters, blends and masks |
| `winui-svelte/css/clip` | `clip-path`, `corner-*-shape` | Clip shapes, Corner shapes |
| `winui-svelte/css/cursor` | `cursor` | Cursor |
| `winui-svelte/css/view-transition` | `view-transition-name` | View transitions |
| `winui-svelte/css/control` | `font-stretch`, `font-width`, `direction`, `unicode-bidi`, `text-box`, `text-indent`, `font-variant-emoji`, `text-size-adjust`, `forced-color-adjust`, `background-clip`, `tab-index` | Text and Control properties (`controlGroups`) |
| `winui-svelte/css/visual-states` | `background-color`, `background-image`, `color` and `border-color` in a `:hover`, `:active` or `:disabled` rule of a Button (a group with no property of its own) | Visual states of a templated control (`visualStateGroups`) |
| `winui-svelte/css/text-lines` | `line-height` as a number, `letter-spacing` in px and two lines of `text-decoration` at once, in place of the built-in groups (`textLinesGroups`) | Text |
| `winui-svelte/css/has` | a selector that asks for another element's state, class or presence (a group with no property of its own) | Selectors (`hasGroups`) |
| `winui-svelte/css/states` | the states beyond the pointer, the focus, `:disabled` and `:checked` (a group with no property of its own) | Selectors, States (`stateGroups`) |
| `winui-svelte/css/parts` | `color` in `::placeholder`, `background-color` in `::selection` | Selectors (`partGroups`) |
| `winui-svelte/css/typography` | `font-variant`, `font-variant-*`, `font-kerning`, `font-feature-settings`, `font-optical-sizing` | Typography (`typographyGroups`) |
| `winui-svelte/css/shape` | `fill`, `stroke-dasharray`, `stroke-dashoffset`, `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit`, `fill-opacity`, `stroke-opacity` | Shapes |
| `winui-svelte/css/svg-geometry` | `d`, `fill-rule`, `cx`, `cy`, `r`, `rx`, `ry`, `x`, `y` | Shapes |
| `winui-svelte/css/object-fit` | `object-fit`, `object-position` | Images |
| `winui-svelte/css/border-image` | `border-image-*` | Gradient borders |
| `winui-svelte/css/focus` | `outline`, `outline-offset` | Focus ring |
| `winui-svelte/css/surface` | `-winui-elevation`, `box-shadow` | Elevation |
| `winui-svelte/css/shadow` | `-winui-shadow`, `-winui-shadow-receiver`, `-winui-shadow-cast-on` (and the `box-shadow` they read), an `inset` `box-shadow` | Composition shadows and receivers (`shadowGroups`) |
| `winui-svelte/css/position` | `position`, `top`, `left`, `right`, `bottom`, `inset` | Position |
| `winui-svelte/css/anchor` | `right`, `bottom`, `inset` on an absolute element (beside `/css/position`, `anchorGroups`) | Position |
| `winui-svelte/css/anchor-position` | `anchor-name`, `anchor-scope`, `position-anchor`, `position-area`, `position-try*`, `position-visibility`, `anchor()`, `anchor-size()` (`anchoredGroups`) | Anchor positioning |
| `winui-svelte/css/sizing` | an `auto` margin, a size of `fit-content`, `max-content` or `stretch`, `field-sizing` (`sizingGroups`) | Sizes and margins from the content |
| `winui-svelte/css/overflow-clip` | `overflow: hidden` and `clip` off a scroll viewer, `overflow-clip-margin`, `contain` (`overflowClipGroups`) | Clipping what overflows |
| `winui-svelte/css/border-sides` | `border-top-color`, `border-top-style` and the other sides (`borderSideGroups`) | Borders side by side |
| `winui-svelte/css/grid-flow` | `grid-auto-flow` and `repeat(auto-fill, ...)` where the build cannot count the children (`gridFlowGroups`) | Areas, named lines and automatic placement |
| `winui-svelte/css/wrap` | `flex-wrap`, `flex-flow` with `wrap` or `wrap-reverse` (`wrapGroups`) | Wrapping |
| `winui-svelte/css/sticky` | `position: sticky` (a group with no property of its own, beside `/css/position`, `stickyGroups`) | Position |
| `winui-svelte/css/queries` | `@media`, `@container` and `@starting-style` rules (a group with no property of its own) | Responsive rules |
| `winui-svelte/css/web-fonts` | an `@font-face` of a WOFF or WOFF2 file | Web fonts |
| `winui-svelte/css/layers` | `@layer` | One order of the layers of every sheet |
| `winui-svelte/css/container-states` | `@container` rules that ask `style()`, or `scroll-state()` beyond `stuck`, and the custom properties they read | Style and scroll queries |
| `winui-svelte/css/environment` | the `@media` features beyond the size (preferences, display, input; a group with no property of its own) | Media features |
| `winui-svelte/css/compat` | `text-transform`, `word-break`, `overflow-wrap`, `user-select`, `line-clamp`, `box-sizing` | Text |
| `winui-svelte/css/resources` | custom properties on a class | Custom properties |

Math functions, custom functions, `if()` and the custom properties a Style
cannot look up are worked out when the build translates a `<style>` block, so a
window carries no evaluator: in a `style` attribute they are not a value
The logical properties (`margin-inline`,
`inline-size`...), `grid-area`, `grid-template` and the keywords the build says
another way (`thin`, `flow-root`, `gap: normal`) are only for the build, for the
same reason; write the physical longhands in a `style` attribute

`translate`, `scale`, `rotate` (and the Z lift of `-winui-elevation` and
`position: relative`) set WinUI's Translation, Scale and Rotation
A Style
setter for one, applied before the element has loaded, hangs the window, so the
runtime writes them to the element once it has loaded (at once if it has)
`transform` is a RenderTransform; WinUI refuses CenterPoint beside it, so its
pivot is RenderTransformOrigin and `scale` and `rotate` pivot by CenterPoint

A group may also bring the shorthands it expands and the handlers of the
`write` outputs it produces: a write is something set on the element itself
(a grid's columns, the pivot, the focus visuals, the scoped resources), which a
Style cannot say
The runtime applies a write when its value changes and undoes
it when the style stops calling for it or the element goes

## Gradients: `background-image`

`background-image` (and `background`) with one gradient sets
the Background to a `LinearGradientBrush` or a `RadialGradientBrush`
The
setter is `kind: "content"`: the brush is written as XAML inside the Style's
`<Setter.Value>`, like the transitions

The gradient parser is an opt-in group (see above): a compiled sheet that has a
`background-image` imports it from `winui-svelte/css/gradients`

```css
.hero { background-image: linear-gradient(to right, #00e5ff, transparent) }
.glow { background: radial-gradient(closest-side at 30% 70%, #ff0 20%, #f00) }
```

```xml
<Setter Property="Background"><Setter.Value>
  <LinearGradientBrush StartPoint="0,0.5" EndPoint="1,0.5">
    <GradientStop Color="#00E5FF" Offset="0"/><GradientStop Color="#0000E5FF" Offset="1"/>
  </LinearGradientBrush>
</Setter.Value></Setter>
```

What maps, and how:

| CSS | WinUI |
|---|---|
| `linear-gradient(to <side or corner>, ...)` | `StartPoint` / `EndPoint` on the unit square: exact at every size (`to bottom right` puts the 50% line through the other two corners, as CSS does) |
| `linear-gradient(<angle>, ...)` in `deg` | the same line for a square element; exact for 0, 90, 180, 270 degrees; any other angle warns (the brush maps to the element's bounding box, so it skews on a non-square element) |
| no direction | `to bottom` |
| `radial-gradient([ellipse] [size] [at position], ...)` | `Center`, `GradientOrigin` (= center), `RadiusX`, `RadiusY` as fractions of the bounding box: exact at every size. `size` is `closest-side`, `farthest-side`, `closest-corner`, `farthest-corner` (default) or two percentages. `position` is one to four values: sides, percentages, px, `right 10px bottom 20px` |
| `radial-gradient(circle ...)` with a size keyword | the radii of the circle in a square box; warns (an ellipse on any other box) |
| `radial-gradient(circle 40px at 50px 50px, ...)`, `50px 30px`, `at 10px 50%` | a true circle or ellipse in the element's own pixels, as px stops are; with the radius and the center both in px it needs no size and stays in the Style |
| stops `color`, `color 20%`, `color 20% 40%` | `GradientStop` (a two-position stop is two stops); missing positions are spread evenly, a stop never sits before the one ahead of it (CSS's fix-up). A stop before 0% or past 100% stretches the line to it. One color stop alone is that color all over |
| `in oklab`, `in oklch longer hue`, any space of `color-mix()`, on either side of the direction | the build adds stops along the curve until WinUI's straight lines through sRGB cannot be told from it (a difference of 1.5 out of 255 at most), so a window reads a plain gradient. As in CSS, a gradient with a stop written with a newer function (`oklch()`, `color()`) goes through oklab when no space is named |
| a color hint (`red, 30%, blue`) | the same: stops along the bend, with the two colors half and half at the hint. The hint and the stops around it are all in `%` or all in px |
| stops with different opacities | WinUI does not weigh a color by its opacity and CSS does, so the build adds the stops that make it so |
| `repeating-linear-gradient()`, `repeating-radial-gradient()` | the brush covers the span from the first stop to the last and repeats it (`SpreadMethod="Repeat"`); a radial one, which starts at its center, has its stops rolled over to a period that starts there |
| stops in `px` (`red 10px`, `red calc(100% - 20px)`) | resolved against the element's size: the brush is set on the element (not its Style) in its own pixels (`MappingMode="Absolute"`), so every angle and circle is exact, and is made again only when a resize changes it. Needs no size, and stays in the Style, for `to right` / `to bottom` with every stop in px, as stripes are |
| `conic-gradient([from <angle>] [at <position>], ...)`, `repeating-conic-gradient()` | WinUI has no conic brush: an `ImageBrush` of a bitmap drawn for the element's shape (long side up to 1024 px, 4 MiB; its edges are soft by a pixel), set on the element and made again only when a resize changes its shape or size step. Stops are `deg` or `%`. Elements that show the same gradient at the same size share a bitmap. Its painter is `winui-svelte/css/conic-gradient`, which only a sheet with a conic gradient imports (a conic gradient in an inline `style` alone is not painted) |
| `transparent` (or any fully transparent color) as a stop | the neighbouring stop's color at no opacity, so the fade keeps its hue as it does in CSS |
| `AccentColor`, `var(--card-background-fill-color-default)` as a stop | the WinUI Color of that name, `Color="{ThemeResource ...}"`: it follows the theme, and is a stop only without a color space or a hint, which need colors the build knows |
| `light-dark(<gradient>, <gradient>)`, `var(--hero)` of a gradient | the image written in, with a copy of the rule for the dark theme |
| `background-clip: text` with `color: transparent` | the gradient (or an image file) is the Foreground of the text, over the width of the text itself |
| `background-image: none` | nothing is set, and an earlier rule's image goes |

A `background-color` under a gradient that lets it through goes into the stops,
since a WinUI Background is one brush: `linear-gradient(red, transparent)` over
navy goes from red to navy
A color only the running app knows (a `var()` of a WinUI brush) cannot, which is
a warning

An error (with the declaration's line) for what a WinUI gradient cannot say:

- a repeating gradient whose first and last stops are at one place
- a stop in a unit other than `%`, `px` or `deg`, a hint between places in two units
- a gradient painted from the element's size (the ones with a px in them and conic gradients) in a `:hover`, `:active` or `:disabled` rule of a control whose template draws that state, or with `background-clip: text`

## Images and layers: `background`

```css
.photo { background: url("./photo.jpg") center / cover }
.badge { background: url("./badge.png") right 8px top 8px no-repeat }
.shade { background: linear-gradient(transparent, rgb(0 0 0 / 0.6)), url("./photo.jpg") center / cover }
.board { background: conic-gradient(#ddd 25%, #fff 0 50%, #ddd 0 75%, #fff 0) 0 0 / 20px 20px }
```

`background` takes the whole shorthand: any number of layers, each with an image,
a position and size, a repeat and one or two boxes, and a color in the last
The longhands and `background-position-x` and `-y` work on their own, a shorter
list repeating over the images

A `url()` names a PNG, JPEG, GIF, BMP, WebP, AVIF or SVG file, relative to the
stylesheet; in a built app the file is also looked for by its name beside the
bundle, where the build puts it
A web address, an `ms-appx:` one and an absolute path are used as they are, and a
`data:` address is drawn on a surface
Of an `image-set()` the densest file Windows reads is used, at the size its
resolution gives it

What draws it is decided by the build:

| Background | Drawn by |
|---|---|
| one file with `cover`, `contain`, `100% 100%`, a share of the element, or its own size, held at a side, a corner or the middle (px from there included), and `no-repeat` where it would repeat | an `ImageBrush` in the Style, with its `Stretch`, `AlignmentX`, `AlignmentY` and a transform |
| tiles (`repeat`, `repeat-x`, `space`, `round`), sizes in px, several layers, `background-blend-mode`, a color under a file that may be see-through, `background-clip` or `background-origin: content-box` | a surface the size of the element that Win2D draws once the files are loaded, and again when the element's size (or the theme, under a color of the theme) changes |

CSS repeats an image unless it is told not to, so `background-image: url(a.png)`
alone is tiles; write `no-repeat` or `cover` to keep it a brush, which costs
nothing per element
An SVG is drawn by a brush only
`background-origin: border-box` maps the image to the outer edge of the border
(`BackgroundSizing`), and the default is the inner one
`background-attachment` takes `scroll`, which is what every background does

Images WinUI cannot make have a reason each: `cross-fade()`, `element()`,
`filter()` and `paint()`

## Custom properties: app-wide and scoped

A custom property is a WinUI resource, named like the CSS property in Pascal
case (`--button-background-pointer-over` is `ButtonBackgroundPointerOver`)

- On `:root` (and only there) it is an **app-wide** resource, merged into
  `Application.Resources` with the others of the sheet
- On any other selector it is **scoped**: the sheet keeps it with the rule, and
  every element that rule matches gets it in a ResourceDictionary of its own
  (merged into the element's `Resources`), so the element's template and its
  children read it and nothing else does
  A sheet with such a rule imports
  `winui-svelte/css/resources`, which does the merging

```css
:root { --accent: #0af }                                   /* the whole app */
.danger { --button-background-pointer-over: #c42b1c }      /* only buttons with class danger */
@media (prefers-color-scheme: dark) { .danger { --button-background-pointer-over: #ff99a4 } }
```

### Color schemes and high contrast

A custom property can be declared per scheme, on `:root` or on a class:

```css
:root { --card: #fff }                                              /* the default */
@media (prefers-color-scheme: dark) { :root { --card: #202020 } }
@media (forced-colors: active) { :root { --card: Canvas; --card-text: var(--system-color-window-text-color) } }
```

`forced-colors: active` is Windows' high contrast theme
Its values may be a
CSS system color (see Modern colors), which is the contrast theme's own color
there, or `var(--system-color-...-color)`, any of WinUI's `SystemColor*Color` resources: they become a `{ThemeResource}`
reference, which WinUI keeps current as the user changes the contrast theme
A style rule in these blocks is not a dictionary entry: it applies while the
query holds, as any other `@media` rule does (see Media features)

As soon as a sheet declares any scheme, the dictionaries are the explicit
`Light`, `Dark` and `HighContrast` that Microsoft's theme resources guidance
asks for (a `Default` beside a `HighContrast` lets the light and dark parts of
an app change each other's brushes), each holding the default values with its
own over them: a theme with no dictionary would fail the lookup
A sheet with
one value per property keeps a single `Default`
Every property needs a value
outside the blocks, or one for light and dark both

A scoped override is read when the control builds its template, and WinUI
reads a theme resource again on a theme change; so it takes effect when the
class is on the element as it is created, and a later class change may not show
until the next theme change
A custom property on a pseudo-class rule (`.danger:hover`) is for the `var()`s
of the same stylesheet; one that none of them reads is an error: the control's
template drives the state, so override the resource it reads for it
(`--button-background-pointer-over`)

A key WinUI defines keeps WinUI's spelling and kind, so a known Brush gets a
`SolidColorBrush` (never a bare `Color`, which a template reading a brush would
not take), a `Thickness` or `CornerRadius` key takes one length, and a value of
the wrong kind is a build error
Any other name is a `Color` with a `Brush` of
the same name plus `Brush`, or a number (`x:Double`)

A custom property can read others anywhere in its value
(`calc(var(--gap) * 2)`), of the stylesheet or a `Color` resource WinUI defines
(`--accent-fill-color-default: var(--system-accent-color)` follows the theme)

### What `var()` reads

A Style looks a resource up in the app alone, never on the element it styles, so
only a `var()` that is a whole value and names a WinUI resource or a property set
on `:root` alone stays a resource reference
Every other one is written in by the build, with CSS's meaning, and the property
may then hold any value: a time, an easing, a list, a font, a part of a color

```css
:root { --gap: 4px; --ease: ease-out; --rgb: 255 0 0 }
.card { padding: calc(var(--gap) * 2) var(--gap); color: rgb(var(--rgb) / 0.5) }
.card.roomy { --gap: 8px }        /* .card.roomy has a padding of its own */
.card:hover { --gap: 6px }
```

- a fallback is taken where nothing sets the property: `var(--none, 5px)`, and it
  may be another `var()`; with no fallback the declaration is `unset`, and a name
  no rule sets at all is an error
- where a class, a state, an at-rule or a color scheme changes the property, the
  rule gets a copy under that condition, right after it and as strong as it is, so
  the cascade is what it was; more than 64 values together are an error
- a property set on an element around another reaches it as the markup says, the
  nearest first, and is worked out on the element that sets it; when a class that
  is toggled there, or a `style:--name` directive, sets it, reading it is an error
  that says so
- `--name: initial` is no value, and `unset` gives back the one of `:root`
- `@property --name { syntax: "<length>"; inherits: false; initial-value: 4px }`
  gives it a first value, whose type is checked, and `inherits: false` keeps what
  one element sets from the ones inside it
- `@keyframes` read a property that has one value in the whole stylesheet: an
  animation is built once
- the custom properties of `:root` and the `@function`s of a `.css` file a
  component imports are read the same way

### Overriding the accent

WinUI's templates do not read `AccentFillColorDefaultBrush` themselves: the
toggle reads `ToggleSwitchFillOn`, a radio button
`RadioButtonOuterEllipseCheckedFill`, and WinUI's own dictionary binds each of
these aliases to the accent brush when it loads, so a new
`AccentFillColorDefaultBrush` in the app does not reach them
The translation therefore also writes, next to a key it overrides, an alias for
every alias WinUI's dictionaries have of it, pointing at your key (43 of them
for the accent brush: the checked check box, the slider, the progress bar, the
selection indicators and so on), unless the sheet sets that key itself

```css
:root { --accent-fill-color-default: #22d3ee }   /* toggles, radios, sliders... */
```

Limits: a control that is already on screen keeps what it read, so declare it
in a sheet that loads before the window opens; `SystemAccentColor` and its
Light/Dark tints are the system's and are not what the templates read, so
override `--accent-fill-color-default` and the other `*-fill-color-*` keys
(`secondary`, `tertiary`, `disabled`) the control states use; the high contrast
theme is left to the system, aliases are taken from WinUI's light and dark
dictionaries only

### `accent-color`

`accent-color` sets those keys for one element and what is inside it: the check
box, the radio button, the toggle, the slider, the progress bar and the rest of
the controls that draw an accent

```css
.danger { accent-color: #c42b1c }
.brand { accent-color: light-dark(#005fb8, #60cdff) }
```

The build writes it as `--accent-fill-color-default`, `-secondary` (hovered, 90%
of it) and `-tertiary` (pressed, 80%), and as black or white for what is drawn
on it, whichever contrasts more, for the light and the dark theme; the high
contrast theme keeps the user's colors
A `var()` is the same in every state, and leaves what is drawn on it to WinUI
It is about 32 KB of the sheet's data for each rule, since every alias of WinUI
is written again, so give it to the element around the controls
A control reads its accent once, so it cannot change with a state: `:hover` is
an error

## Functions and keywords

They work in every property of a `<style>` block, and are gone when the window
opens: the build writes in what they come to

### Math

`calc()`, `min()`, `max()`, `clamp()` (a bound may be `none`), `round()` with its
strategies, `mod()`, `rem()`, `abs()`, `sign()`, `sin()`, `cos()`, `tan()`,
`asin()`, `acos()`, `atan()`, `atan2()`, `pow()`, `sqrt()`, `hypot()`, `log()`,
`exp()` and `progress()` (from 0 to 1 unless `no-clamp`), nested in any depth, with
`pi`, `e`, `infinity`, `-infinity` and `NaN`

- they take px, `deg`, `s`, `ms`, `%` and plain numbers, wherever a property takes
  one: a length, `opacity`, `z-index`, a duration, an angle, a gradient stop, a
  color channel, an easing point
- measures divide out: `calc(100px / 20px)` is `5`, and what is left must be one
  measure
- the inverse functions give degrees, and `sin(45deg)` and `sin(0.785)` are the same
- an infinite value is `33554400`, as in browsers, and `NaN` is 0
- `calc-size(10px, size * 2)` is worked out; `calc-size(auto, size + 10px)` is an
  error, since only the layout knows the content's size

### `@function`

```css
@function --fluid(--size <length>, --ratio: 2) returns <length> {
  --half: calc(var(--size) / 2);
  result: calc(var(--half) * var(--ratio));
  @media (width > 900px) { result: var(--size) }
}
.card { padding: --fluid(8px) }
```

A call is replaced by its result; parameters may have a type and a default, an
argument with commas goes in braces, and `@media` and `@supports` inside choose
the result
A value of the wrong type, a missing argument and a function that calls itself
are errors at the call
The component's own functions are known, and those of the `.css` files it imports

### `if()`

`width: if(media(width > 600px): 20px; supports(gap: 1px): 10px; else: 5px)`

- `media()` becomes a rule under that query, `supports()` is answered by the
  build, and `style(--kind: wide)`, `style(--kind)` and `style(1px < --size <= 9px)`
  ask about the custom properties of the element itself, a copy of the rule for
  each class or state that sets them
- `and`, `or`, `not` and parentheses join them; no branch that holds is `unset`

### Values from the markup

- `sibling-index()` and `sibling-count()` are worked out for each element the rule
  styles, as `:nth-child()` is, also through a custom property (`--i:
  sibling-index()`) or a custom function; siblings inside an `{#each}` or an
  `{#if}` are an error: write the value on the element (`style:width`)
- `attr(data-width px, 10px)` reads an attribute the markup writes as text, with a
  unit, `number`, `type(<length>)` or as a string; an attribute that is an
  expression is an error
- `env(name, fallback)`: a safe-area or keyboard inset is `0px` (a window is a whole
  rectangle), `preferred-text-scale` is 1 (WinUI scales text itself), and every
  other name gives its fallback; with none it is an error

### `unset`, `initial`, `revert`, `revert-layer`, `revert-rule`, `inherit`, `all`

A Style that sets nothing leaves a property to WinUI, so `unset`, `initial` and
`revert` all give it back to WinUI's own style of the control, whatever weaker
rules said; the initial value of a `<button>`'s padding is the one WinUI gives it
`revert-layer` is what the layers below say, `revert-rule` what the other rules
say, and a shorthand gives back all of its longhands
`all` takes them too, and what is written after it in the rule is set again
`inherit` is `unset` for the text color, the font and the direction, which WinUI
inherits itself; it is an error on another property, and on a control, whose own
style sets them

## Transforms: `translate`, `scale`, `rotate`, `transform-origin`

`translate`, `scale` and `rotate` set the element's `Translation`, `Scale` and
`Rotation`
WinUI pivots the last two about `CenterPoint`, which is 0,0 (the
top-left corner) until set, where CSS pivots at the centre
So an element that
scales or rotates also gets a `CenterPoint` at `transform-origin`, 50% 50% by
default
`CenterPoint` is absolute (device-independent pixels, a `Vector3`) and
a Style cannot compute it from the size, so it is not a setter: the `origin`
write sets it from the element's size and sets it again on `SizeChanged`
It is
part of the transform module (`winui-svelte/css/transform`), which a sheet
imports when it has `scale`, `rotate`, `transform`, `transform-origin` or
`transition`; with none of those in any sheet, a `scale` in a style attribute
pivots at the top-left corner, as WinUI does
A `transition` in a style
attribute works only once some sheet of the app has the module

`none` leaves the property at rest, and a scale is a number or a percentage
(`150%`)
`transform-origin` takes one or two positions: `left`, `center`, `right`, `top`,
`bottom` (either order), a percentage of the element's size, or a length in
`px`, and then a depth in `px`

```css
.card { &:hover { scale: 1.05 } }            /* grows from the centre, as CSS */
.fan { rotate: 8deg; transform-origin: left bottom }
```

### `transform`

`transform` takes a list of `translate()`, `translateX()`, `translateY()`,
`scale()`, `scaleX()`, `scaleY()`, `rotate()`, `skew()`, `skewX()`, `skewY()` and
`matrix()`, and sets the element's `RenderTransform` (a `TransformGroup` for a
list, in the order CSS applies it: the last function acts on the element first)
Lengths are `px` and angles `deg`; a percentage or a 3D function takes the list to
the module below

The `origin` write above also sets `RenderTransformOrigin` (a fraction of the
size, which is what WinUI wants here), so `scale`, `rotate` and `transform`
share one `transform-origin`, as in CSS

WinUI's implicit transitions animate `Translation`, `Scale` and `Rotation` and
not a RenderTransform
So when a rule has a `transition` that names `transform`
(or `all`), a `transform` list of `translate()`, `rotate()` and `scale()` in that
order (WinUI's own order of applying them) is set as those three properties and
the transition animates it
Any other list (a `skew()`, a `matrix()`, another
order) stays a RenderTransform, and the transition warns that it does nothing
An element whose animation drives its transform keeps the RenderTransform too,
since WinUI refuses `Scale` and `Rotation` beside one

### 3D and percentages: `rotateY()`, `perspective`, `backface-visibility`

`rotateX()`, `rotateY()`, `rotate3d()`, `translateZ()`, `translate3d()`,
`scaleZ()`, `scale3d()`, `perspective()` and `matrix3d()`, `rotate` about an axis
(`rotate: y 45deg`, `rotate: 1 1 1 45deg`), a percentage in `translate` or
`translate()`, and `transform` beside `scale` or `rotate` are lowered by
`winui-svelte/css/transform-3d`
UIElement has CSS's own model: `Translation`, `Rotation` about `RotationAxis` and
`Scale` act after its `TransformMatrix`, as `translate`, `rotate` and `scale` act
after `transform`, so each property stays its own

| CSS | WinUI |
|---|---|
| `rotate: y 45deg` | `RotationAxis` and `Rotation` |
| `translate: -50% 10px` | `Translation`, set again when the element's size changes (a new size never glides, a change of the rules does) |
| `transform` with a 3D function or a percentage | `TransformMatrix` about `transform-origin`, worked out again at a new size; a list that only moves is the `Translation` |
| `perspective`, `perspective-origin` | the `TransformMatrix` of the element around: what lies on its own plane stays where it is, and 3D children get their depth |
| `backface-visibility: hidden` | `Visual.BackfaceVisibility`, with every transform of that element on its composition visual |

```css
.scene { perspective: 600px }
.card { transition: transform 600ms ease; &.turned { transform: rotateY(180deg) } }
.front, .back { backface-visibility: hidden }
.back { transform: rotateY(180deg) }
```

- a transition animates a list of translates, rotates and scales in that order:
  the turns become one about an axis between theirs
  `perspective()` in the list does not animate: write the `perspective`
  property on the element around
- `transform-style` is `preserve-3d` and nothing else: WinUI keeps an element in
  the 3D space of the one around it, so `flat` is an error, and a `perspective`
  reaches grandchildren too
  WinUI paints elements in their order, not by depth: put the far one first, or
  hide its back
- `transform-box` is the element's whole box: `border-box`, `stroke-box` and
  `view-box` are taken, `content-box` and `fill-box` are errors
- a 3D transform or a `perspective` and an animated transform cannot share an
  element (WinUI refuses the two properties beside each other): put one on an
  element around the other

### Motion paths: `offset-path`, `offset-distance`

An element on an `offset-path` has its anchor (`offset-anchor`, its
`transform-origin` unless written) on the point `offset-distance` along the path,
turned the way the path runs there (`offset-rotate`: `auto`, `reverse`, an angle,
or one of the first two and an angle)
The build turns the path into points along it; the window
(`winui-svelte/css/motion-path`) walks them and sets the `TransformMatrix`, again
whenever the layout moves the element or the box the path is laid in

- the path is `path()`, `shape()`, `polygon()`, `inset()`, `rect()`, `xywh()`,
  `circle()`, `ellipse()`, `ray()` or `border-box`; it is laid in the whole box of
  the element around (its border and padding included), from its top left corner,
  wherever the layout put the element itself
- a percentage in a shape is of that box, and one in `offset-distance` of the
  path's length
  A circle or an ellipse starts at its right and goes clockwise
- a `ray()`, and a circle or an ellipse with no `at`, start at `offset-position`:
  the middle (`normal`), where the element is (`auto`) or a place
- `offset-distance` animates in `@keyframes`, as key frames of a move and a turn
  sampled along the path, eased as a whole; `offset-path` does not animate, and a
  transition of `offset-distance` warns
- `transform` on the same element is an error: write it on an element inside

```css
.plane { offset-path: path("M 0 80 C 60 0 140 0 200 80"); animation: fly 4s ease-in-out infinite }
@keyframes fly { to { offset-distance: 100% } }
```

### Transitions: `transition` and its longhands

`transition` sets `transition-property`, `transition-duration`,
`transition-timing-function`, `transition-delay` and `transition-behavior`, so a
rule may change one of them alone; the lists match up as in CSS (the property list
sets the length, a shorter list repeats)
`all` takes in what WinUI has a transition for and, of the rest, what the rules
give a value that can be animated (a color, a size in px), with
`allow-discrete` the keyword properties too
A timing function or a delay on a transform is run by a Composition key frame
animation (`winui-svelte/css/transition-easing`), from where the property is at
that moment; without one it is WinUI's implicit transition, which takes a duration
only
`linear(0, 0.3 60%, 1)` is a timing function like the others, for a transition and an
animation
A transition on `box-shadow` or `-winui-elevation` sets a Vector3Transition on
`Translation`, but a real window draws the ThemeShadow at its new depth at once
(sampled by pixels), though a plain `translate` does animate
A transition on `border-color` is a Storyboard on the border's brush: when the colors the rules
say change (a `:hover`, a class), a color animation runs from the old color to the new one,
with the duration, the timing function (`ease` when unwritten) and the delay of the
`transition` (`transition: border-color 200ms ease-out`)
Both colors must be written out (hex, `rgb()`, a name): a `var()` warns and the transition is dropped
The first color an element gets is set, not animated; the border keeps a brush of its own after a transition
A transition on `opacity` with a timing function (`opacity 200ms cubic-bezier(0.16, 1, 0.3, 1)`)
is a Storyboard on `Opacity` too, since WinUI's implicit transition takes a duration only;
without one it stays the implicit transition
The opacities the rules say must be numbers (`0.4`, `40%`)

WinUI refuses its own transitions on an element drawn through its composition
visual (`filter`, `backdrop-filter`, `mix-blend-mode`, a mask, `clip-path`,
`corner-shape`, a scroll-linked animation, `position: sticky`), so there the
module that eases transforms runs them too, and an opacity is always a
Storyboard

A transition on `height` or `width` runs between lengths in px; with
`interpolate-size: allow-keywords` on the element, as on the web, it also runs
to and from `auto`: whenever the element's laid-out size changes, a Storyboard
glides it from the old size to the new one, eased, and gives the size back to
the rules at the end
A change the rules make (`height: 0` to `auto`), one a style attribute makes
(`style:height={`${px}px`}`, a bar that follows its data) and one the content
makes (a row that comes or goes) glide alike; the first layout does not, but an element that
starts hidden glides from nothing when it first shows
The old size is held in the very layout that found the new one, so no frame
draws the new size before the glide; with `visibility: hidden` and a
`visibility ... allow-discrete` transition, the element hides once it has shut
(`SettingsExpander` glides so)

```css
.model {
  height: auto;
  interpolate-size: allow-keywords;
  transition: height 260ms cubic-bezier(0.16, 1, 0.3, 1);
}

.closed {
  height: 0;
}
```

```css
.badge { transform: translate(4px, -4px) rotate(8deg) }
```

## Fonts: `@font-face`

`@font-face` names a font file of the app and the family it is used by:
`@font-face { font-family: "Face"; src: url("./Face.ttf") }`
The family must be the name written inside the file
The file is the first `url()` of `src` that a window loads, relative to the
stylesheet (in a built app also by its name beside the bundle): a `.ttf`, `.otf`,
`.ttc`, `.woff` or `.woff2` file, by its `format()`, its `tech()` or its name; a
list with none (`.eot`, `.svg`, `tech(color-COLRv1)`), a web address and a `src`
with no `url()` are errors
WinUI itself loads no WOFF: the sheet imports `winui-svelte/css/web-fonts`, which
has DirectWrite unpack the font into the user's temporary folder, once for each
content, and hands WinUI that file (`registerWebFont` does the same from script)
`font-weight`, `font-style` and `font-stretch` (one value or a range) say what
WinUI reads from the file itself, and `font-display` what a local file has no
use for: they are checked and taken
A family has one file: a second `@font-face` of the same name is an error that
says to use the name written in each file
`unicode-range`, `size-adjust`, `ascent-override`, `descent-override` and
`line-gap-override` other than their initial value, and `font-feature-settings`
or `font-variation-settings` in the at-rule, are errors that say what to write
instead
The sheet's module registers the file with `registerFont` (from
`winui-svelte/css`) before it registers the sheet, and any `font-family` of that
name, in any sheet or prop, is then handed to WinUI as
`ms-appx:///C:/app/Face.ttf#Face` (a `file:` URI is not read by WinUI)
Register a font before the first window shows text: a font registered later is
used by the controls created after it

## Text: sizes, lines, wrapping and decorations

A text property is a setter on the element's Style, which a `<text-block>`, a
`<rich-text-block>` or a control inherits as WinUI has it
What needs reading beyond one word (a keyword of size, a percentage, a
shorthand) is written out by the build, so it works in a `<style>` block and a
`.css` file; a `style` attribute takes the plain form of the last column

| Property | What it takes | WinUI, or the plain form |
|---|---|---|
| `font-size` | px, the keywords `xx-small` to `xxx-large`, `smaller` and `larger` | `FontSize`; `medium` is WinUI's body text, 14px, not a browser's 16px, and the others are the browsers' table for it: 9, 10, 12, 14, 17, 21, 28 and 42px |
| `font-weight` | a number, `normal`, `bold`, `bolder`, `lighter` | the nearest `FontWeights` |
| `font-stretch`, `font-width` | a keyword, or a percentage as the nearest one | `FontStretch`, for a family that has the widths |
| `font-style` | `normal`, `italic`, `oblique`, `oblique 10deg` | `FontStyle`; WinUI slants at its own angle, so another one is a warning |
| `font` | `[style] [small-caps] [weight] [stretch] size[/line-height] family`, a system font, a step of the type ramp | its longhands; a style and a weight it leaves out go back to normal |
| `line-height` | px, or a number that multiplies the font size | `LineHeight` with `LineStackingStrategy: BlockLineHeight` |
| `letter-spacing` | px, or a number of thousandths of the font size | `CharacterSpacing`, which is a share of the font size |
| `text-indent` | px, negative too | `TextIndent` of a `<rich-text-block>`, on the first line of each paragraph; a `<text-block>` has none |
| `text-align` | `start`, `end`, `left`, `right`, `center`, `justify`, `match-parent` | `TextAlignment` |
| `white-space` | `normal`, `nowrap`, `pre`, `pre-wrap`, or `preserve` and `collapse` with `wrap` or `nowrap` | `TextWrapping`, as `text-wrap` |
| `text-wrap`, `text-wrap-mode` | `wrap`, `nowrap`, with `auto` or `stable` | `TextWrapping` |
| `overflow-wrap` (`word-wrap`), `word-break` | `normal`, `anywhere`, `break-word`; `keep-all`, `break-all` | `TextWrapping`: `WrapWholeWords`, or `Wrap`, which breaks a word wider than the line |
| `text-overflow`, `line-clamp` | `clip`, `ellipsis`; a number of lines | `TextTrimming`, `MaxLines` |
| `text-decoration`, `text-decoration-line` | `none`, or `underline` and `line-through` together or alone | `TextDecorations`; the line is solid, in the color of the text |
| `text-box`, `text-box-trim`, `text-box-edge` | `trim-start`, `trim-end`, `trim-both` to `cap` and `alphabetic` | `TextLineBounds` |
| `text-shadow` | one shadow, `x y blur color` | `filter: drop-shadow()` |
| `text-transform` | a case, with `full-width` or `full-size-kana` | the text the element shows |
| `direction`, `unicode-bidi` | `ltr`, `rtl`; `normal`, `plaintext` | `FlowDirection`; `TextReadingOrder`, where `plaintext` reads the direction from the first letter |
| `font-variant-emoji` | `normal`, `emoji`, `text` | `IsColorFontEnabled`: `text` draws the outlines |
| `text-size-adjust` | `auto`, `none` | `IsTextScaleFactorEnabled`: whether the text size of Windows' settings enlarges it |
| `color-scheme` | `normal`, `light`, `dark`, `light dark`, with or without `only` | `RequestedTheme` |
| `forced-color-adjust` | `auto`, `none` | `HighContrastAdjustment`: what WinUI changes of the element by itself; a color that comes from a theme resource still follows the contrast theme |
| `-webkit-text-fill-color` | a color | `color` |

```css
.title { font: 600 28px/1.2 "Segoe UI Variable"; text-box: trim-both cap alphabetic }
.price { font-size: large; letter-spacing: 0.5px; text-decoration: line-through }
.word { text-wrap: wrap; overflow-wrap: anywhere }
```

**Shares of the font size**
`line-height: 1.5` and `letter-spacing: 1px` need the font size in px
In the same rule, or in another rule of the component that styles the same
elements, the window multiplies by the size that wins, so a `:hover` or an
`@media` that changes the size changes them too
Where only the control around has a size, or the size is a step of the type
ramp, the build works the value out
An element no rule gives a size is an error that says to write one: WinUI's own
14px is not assumed, since the control around the component may have another

**What steps from the element around**
`smaller`, `larger`, `bolder`, `lighter` and `match-parent` are worked out from
what a rule of the component gives the nearest element around; without one they
are errors

**Spaces and line breaks**
WinUI keeps those of a `text` prop, so `pre` and `pre-wrap` say only whether the
lines wrap
Text between tags is collapsed by the renderer first, as in HTML, and the build
warns when `pre` styles such an element: write `text={...}`

**A text block wraps unless told otherwise**
The renderer gives every `<text-block>` and `<rich-text-block>` the wrapping of
the web; a rule that sets it (`nowrap`, `overflow-wrap`) takes over for as long
as it applies, and a `textWrapping` prop beats both

**Parts of a text**
A `<run>`, a `<span>`, a `<hyperlink>` or a `<paragraph>` takes a class and a
`style` too, for what WinUI's `TextElement` has: `color`, `font-*`,
`letter-spacing`, `text-decoration`, and a paragraph's `text-align`,
`text-indent` and `line-height`
WinUI gives such a part no Style, so the window writes the values on it, unless
a prop has set them, and clears them when the rule stops applying
A state (`:hover`) needs an element: put the class on the text block
A color of WinUI's theme (`var(--accent-text-fill-color-primary)`) is the one of
the theme at that moment; an `@media (prefers-color-scheme: dark)` rule beside
it follows a change

**The trimmed box**
WinUI trims every line of a text and only lines of normal height, where CSS
trims the first and the last of any: it is exact for a text of one line, and
the build warns beside a `line-height` or `text-wrap: wrap`

**The system fonts of `font`**
`caption`, `menu` and `message-box` are WinUI's Body, `icon`, `small-caption`
and `status-bar` its Caption, each in the family WinUI's controls use

**A shadow**
WinUI shadows what an element draws, so `text-shadow` goes on a `<text-block>`,
a `<rich-text-block>` or an icon; on a control the build refuses it
It is the first filter of the element: with a `filter` in the same rule both
apply, and a `filter` from another rule replaces it (see Filters, blends and
masks)

A value that says what WinUI does anyway (`text-decoration-style: solid`,
`font-synthesis: weight style`, `text-shadow: none`) is taken and sets nothing

## Typography: OpenType features and the type ramp

WinUI draws a TextBlock's OpenType features through the `Typography` attached
properties (`Typography.Capitals`, `Typography.StylisticSet1`...), and the
module `winui-svelte/css/typography` lowers the CSS properties onto them
A sheet imports it when it has one of these properties; one that has none
bundles none of it

| Property | Typography property it sets |
|---|---|
| `font-variant-caps` | `Capitals`: `small-caps`, `all-small-caps`, `petite-caps`, `all-petite-caps`, `unicase`, `titling-caps` |
| `font-variant-numeric` | `NumeralStyle` (`lining-nums`, `oldstyle-nums`), `NumeralAlignment` (`proportional-nums`, `tabular-nums`), `Fraction` (`diagonal-fractions`, `stacked-fractions`), `Variants` (`ordinal`), `SlashedZero` |
| `font-variant-position` | `Variants`: `sub`, `super` |
| `font-variant-ligatures` | `StandardLigatures`, `ContextualLigatures`, `DiscretionaryLigatures`, `HistoricalLigatures`, `ContextualAlternates`; `none` turns all five off |
| `font-variant-alternates` | `HistoricalForms` (`historical-forms`), and by the names of `@font-feature-values`: `StylisticSet1` to `20` (`styleset()`), `StylisticAlternates` (`stylistic()`), `StandardSwashes` and `ContextualSwashes` (`swash()`), `AnnotationAlternates` (`annotation()`) |
| `font-variant-east-asian` | `EastAsianLanguage`, `EastAsianWidths`, `Variants` (`ruby`) |
| `font-kerning` | `Kerning`: `none` turns it off, `auto` and `normal` on |
| `font-feature-settings` | any OpenType tag WinUI has a property for, as `"tag"`, `"tag" on`, `"tag" off` or `"tag" 2`: `ss01` to `ss20`, `smcp`, `c2sc`, `pcap`, `c2pc`, `unic`, `titl`, `lnum`, `onum`, `pnum`, `tnum`, `frac`, `afrc`, `sups`, `subs`, `ordn`, `sinf`, `ruby`, `zero`, `liga`, `clig`, `dlig`, `hlig`, `calt`, `kern`, `case`, `cpsp`, `hist`, `mgrk`, `expt`, the East Asian forms and widths, and the counts `salt`, `swsh`, `cswh` and `nalt` |
| `font-variant` | the shorthand: each keyword goes to the longhand that takes it, and the longhands it does not name go back to `normal` |
| `font-optical-sizing` | `auto` only |

`normal` puts a property back to its default, and does not undo what another
longhand of the same rule sets on a property
`font-feature-settings` applies after the `font-variant` properties, as in CSS,
so where both set a property the feature wins
WinUI holds one value per property: two words that set `Typography.Variants`
differently (`font-variant-position: super` with `font-variant-numeric:
ordinal`) are an error

Rejected, each with the reason in the message:

| Value | Why |
|---|---|
| `random()`, `random-item()` | a stylesheet is built once, so every element and every start of the app would get the same number: draw it in the script |
| `font-variation-settings` | WinUI has no API for a variable font's axes; name an instance in `font-family` (`"Segoe UI Variable Display"`), and set `font-weight` and `font-stretch` |
| `font-optical-sizing: none` | DirectWrite applies a variable font's optical size axis from the font size, and nothing turns it off |
| `character-variant()` and `ornaments()` of `font-variant-alternates` | WinUI's Typography has no property for `cv01` to `cv99` or `ornm` |
| `font-feature-settings` with a tag WinUI has no property for (`cv01`, `aalt`...) | the message lists the tags it sets |

```css
.price { font-variant-numeric: oldstyle-nums tabular-nums }
.label { font-variant-caps: all-small-caps; font-feature-settings: "ss06", "salt" 2 }
```

A font that lacks a feature draws without it, as in a browser

`@font-feature-values` gives the numbers of a font's alternates names, and the
build puts the numbers in:

```css
@font-feature-values Gabriola { @styleset { fancy: 6 } }
.title { font-family: Gabriola; font-variant-alternates: styleset(fancy) }
```

The family is the rule's own `font-family`; a rule that has none takes the name
from the one family that declares it, and a name no family gives is an error

### The type ramp: `font: var(--type-body)`

`font` takes a step of WinUI's type ramp as `var(--type-<step>)`, and sets the
font size resource of WinUI's style for it (`{ThemeResource TitleTextBlockFontSize}`)
and the weight of that style, so the size follows WinUI's

| Step | Style it matches | Weight |
|---|---|---|
| `--type-caption` | `CaptionTextBlockStyle` | normal |
| `--type-body` | `BodyTextBlockStyle` | normal |
| `--type-body-strong` | `BodyStrongTextBlockStyle` | semi bold |
| `--type-body-large` | `BodyLargeTextBlockStyle` | normal |
| `--type-subtitle` | `SubtitleTextBlockStyle` | semi bold |
| `--type-title` | `TitleTextBlockStyle` | semi bold |
| `--type-title-large` | `TitleLargeTextBlockStyle` | semi bold |
| `--type-display` | `DisplayTextBlockStyle` | semi bold |

Any other `var(--type-...)` is an error that lists the steps
The step is a build-time shorthand (it needs no module), and the rest of
`font` is in Text: `font: italic bold 16px Georgia`

## Animations: `animation`, `@keyframes`

`@keyframes` stays inside the sheet's data (`StyleSheetData.keyframes`, global to
the app as in CSS: any element's `animation-name` may name a rule of any sheet)
and `animation` runs on a WinUI `Storyboard` that the runtime begins when the
rule applies to the element and stops when it stops applying (a class removed,
the element gone)
The module is `winui-svelte/css/animation`, which a sheet
imports when it has an `animation` property

| CSS | WinUI |
|---|---|
| `animation-name`, the shorthand | one `Storyboard` per animation of the list |
| `animation-duration`, `animation-delay` | key times; a delay is `BeginTime` (a negative one starts mid-way) |
| `animation-timing-function` | `KeySpline` of a `SplineDoubleKeyFrame` or `SplineColorKeyFrame` for `ease`, `ease-in`, `ease-out`, `ease-in-out` and `cubic-bezier()`; `linear` key frames, one for each point of `linear()`; `steps()`, `step-start` and `step-end` as discrete key frames. A keyframe's own `animation-timing-function` eases the interval it starts |
| `animation-iteration-count` | `RepeatBehavior` (`3x`, `Forever`); a whole number only |
| `animation-direction` | the key frames written reversed, with the easing mirrored; `alternate` repeats a forward and a backward run |
| `animation-fill-mode` | `forwards` and `both` hold the end (`HoldEnd`), otherwise `Stop`; `backwards` and `both` hold the first frame through the delay (not with a repeat count) |
| `animation-play-state` | `paused` begins the storyboard paused; changing it restarts the animation |
| `animation-composition` | `add` and `accumulate` put the element's own value into the key frames: opacity, a width or height in px, and transforms (a color is an error) |

Keyframes can set `opacity`, `width`, `height`, `background-color`, `color`,
`border-color`, `translate`, `scale`, `rotate`, `transform` and `offset-distance`
Anything else is
a build error that lists these
A transform animates a `CompositeTransform` that
becomes the element's `RenderTransform` while the animation runs (translate and
scale add up, rotate and skew add up; a list is not applied in order), pivoting
about `transform-origin` (centre by default)
What the element's own `transform` says is where it is before and after the
animation and where a `from` or a `to` is left out
A percentage in a `translate` is of the element's size, measured when the
animation begins (and again at a new size while it repeats for ever)
`rotateX()`, `rotateY()`, `rotate: x 90deg`, `translateZ()` and `scaleZ()` in a
keyframe take the whole animation to a `CompositeTransform3D`, seen through the
`perspective` of an element around it (a skew beside them is an error, and
`rotate3d()` turns about x, y or z only)
A color animates a
`SolidColorBrush` that the element is given for the time being; the colors are
written out (hex, `rgb()`, a name) or a custom property with one value, never a
WinUI resource
Give every animated property
a `from` and a `to` (or `0%` and `100%`): a property with no first frame starts
from the element's own value, and with more than one iteration the later
iterations start from where the last one ended

```css
@keyframes pulse { 0% { opacity: 1 } 50% { opacity: 0.4 } 100% { opacity: 1 } }
.badge { animation: pulse 1.2s ease-in-out infinite }
```

## Scroll-driven animation: `animation-timeline`, `scroll-timeline`, `view-timeline`

An animation can follow a scroll position instead of the clock
`animation-timeline` binds a `@keyframes` rule to a scroll viewer, and
Composition runs it on the compositor: the scroll viewer's manipulation
property set (`ElementCompositionPreview.GetScrollViewerManipulationPropertySet`)
feeds one `ExpressionAnimation` that gives the progress through the animation
range, and one more for each animated property that turns the progress into a
clamped `Lerp` of its key frames; the UI thread stays idle while the user
scrolls
The module is `winui-svelte/css/scroll-timeline`, which a sheet imports when it
has one of these properties (`animation-timeline`, `animation-range`,
`scroll-timeline*`, `view-timeline*`)

| Property | Meaning |
|---|---|
| `animation-timeline` | `auto` (the clock, the default), `none` (the animation does not play), `scroll([nearest \| root \| self] [block \| inline \| x \| y])`, `view([block \| inline \| x \| y] [inset])` or a dashed name; a comma list matches `animation-name` |
| `timeline-scope` | taken and checked: a name is found from anywhere below the elements around its user, so there is nothing to open up |
| `animation-range`, `animation-range-start`, `animation-range-end` | `normal` (the whole scroll range, or the whole cover range of a view), a length in px or a percentage, and for a view timeline a range name (`cover`, `contain`, `entry`, `exit`, `entry-crossing`, `exit-crossing`) with an offset into it: `animation-range: entry 10% exit 90%` |
| `scroll-timeline`, `scroll-timeline-name`, `scroll-timeline-axis` | the scroll viewer this rule styles defines a timeline that `animation-timeline: --name` finds |
| `view-timeline`, `view-timeline-name`, `view-timeline-axis`, `view-timeline-inset` | the element this rule styles defines a view timeline: its passage through the nearest scroll viewer |

`block` and `y` are vertical, `inline` and `x` horizontal (WinUI scrolls in the
left to right layout only)
`scroll()` measures the nearest scroll viewer above the element, the outermost
one (`root`) or the element itself (`self`)
`view()` measures the element itself against its nearest scroll viewer; its
inset (`auto`, or one or two lengths in px or percentages of the scrollport)
shrinks the scrollport the element is measured against

```css
.page { scroll-timeline: --page block }

.header {
  animation: collapse linear both;
  animation-timeline: --page;
  animation-range: 0 400px;
}

@keyframes collapse {
  to { opacity: 0; translate: 0 -30px; scale: 1 0.5 }
}

.hero { animation: drift linear both view() }
@keyframes drift {
  from { translate: 0 -40px }
  to { translate: 0 40px }
}
```

A name is found from the element that uses it: the timeline defined on the
element itself, on an ancestor, or anywhere below an ancestor (so a header
beside the scroll viewer finds the viewer's `--page`, which on the web
needs `timeline-scope`)
An animation whose scroll viewer or name is not in the tree yet links when it
is

Limits, each reported by the build with what to write instead:

- only what Composition drives from a scroll position: `opacity`, `translate`,
  `scale`, `rotate` and a `transform` of `translate()`, `scale()` and
  `rotate()`; a width, a color, a keyword or a skew in the key frames is an
  error (use a time-based animation for it)
- the key frames map straight onto the range: write
  `animation-timing-function: linear` (the default `ease` is an error), and
  no easing in a key frame
- one iteration, in the `normal` or `reverse` direction; the duration, the
  delay and `animation-play-state` mean nothing to a scroll position
- the first and last values hold outside the range, as `animation-fill-mode:
  both` does; a property a key frame leaves out holds the element's own value
- scale and rotate turn about the element's centre; `transform-origin` is not
  read for them
- a range name needs a view timeline, in `animation-range` and in a keyframe
  (`entry 25%`, `exit 100%`), whose place is worked out again at every layout
- `animation-trigger` and `timeline-trigger` are errors: the message says how to
  start an animation by the scroll position without them
- the sizes are measured again at every layout; a scroll viewer that zooms is
  measured at zoom factor 1

Reduced motion: the copy of the rule that sets `animation: none` under
`prefers-reduced-motion: reduce` (see Reduced motion is automatic) also takes
the timeline away, so the element shows its own, unanimated values and not an
end state; an element with the class `winui-motion-always` keeps the link

`ParallaxView` is the control for a background that moves slower than its
scroll viewer, with a speed ratio: use it for that one effect, since it also
handles the layers for you
Use a view timeline when the effect is anything else (a fade or a scale as an
element crosses the viewport, a header that collapses, a progress bar) or when
the movement is not a ratio of the scroll

## Shapes: `fill`, `stroke-*`, `rx`, `ry`, `fill-rule`

A WinUI Shape (`rectangle`, `ellipse`, `line`, `polyline`, `polygon`, `path`)
draws with these, besides `stroke` and `stroke-width`; a sheet that uses one
imports `winui-svelte/css/shape` (`shapeGroups`), which the build adds:

| CSS | WinUI |
|---|---|
| `fill` | `Fill`, a color or `var()` brush; `none` is no brush, so the inside of the shape is not hit either, where `transparent` is |
| `fill-opacity`, `stroke-opacity` | the alpha of the color `fill` or `stroke` gives the same element; a `var()` that holds a color becomes a brush of its own with that `Opacity`, when both are in one rule |
| `stroke-color`, `stroke: none` | `Stroke`, and a transparent one |
| `stroke-dasharray` | `StrokeDashArray`; WinUI counts dashes in multiples of the stroke's thickness, so the px lengths are divided by `stroke-width` (1px when it is not written); `none` clears them |
| `stroke-dashoffset` | `StrokeDashOffset`, in multiples of the thickness as well |
| `stroke-linecap` | `StrokeStartLineCap`, `StrokeEndLineCap` and `StrokeDashCap`: `butt` is Flat, `round` Round, `square` Square |
| `stroke-linejoin` | `StrokeLineJoin`: `miter`, `bevel`, `round` |
| `stroke-miterlimit` | `StrokeMiterLimit`, a number of at least 1 |

Lengths are in px (`stroke-dasharray: 8px 4px`), as everywhere else

The geometry of a shape is in `winui-svelte/css/svg-geometry`
(`svgGeometryGroups`):

| CSS | WinUI |
|---|---|
| `d` | the `Data` of a `path`: `path("M0 0 L10 10")` or `none`, with the grammar SVG has; the path is filled `nonzero`, as in SVG, where XAML's own data is even-odd |
| `fill-rule` | `FillRule` of a `polygon` or a `polyline`; a `path` has none of its own, so the rule is kept on the geometry in its `Data`, whichever it is given |
| `rx`, `ry` | `RadiusX` and `RadiusY` of a `rectangle`, and half of the `Width` and `Height` of an `ellipse`; one alone is both |
| `r` | half of the `Width` and the `Height` of an `ellipse`, which is what a circle is here |
| `x`, `y` | `Canvas.Left` and `Canvas.Top` |
| `cx`, `cy` | the same less the radius of the `ellipse`, from `r`, `rx`, `ry`, or a `width` and `height` in px on the element |

A place is one in a `<canvas>`, as an SVG shape's is in its `<svg>`: another
panel places its children itself

```css
.dot { cx: 40px; cy: 40px; r: 12px; fill: #0af; fill-opacity: 0.4 }
.ring { d: path("M0 0H60V60H0Z M20 20H40V40H20Z"); fill: #0af; fill-rule: evenodd }
```

## Focus ring: `outline`

`outline` styles the control's focus visual:

| CSS | WinUI |
|---|---|
| `outline-color` | `FocusVisualPrimaryBrush`; `currentColor` is the `color` of the same element |
| `outline-width` | `FocusVisualPrimaryThickness`; `thin`, `medium` and `thick` are 1px, 3px and 5px |
| `outline-offset` | `FocusVisualMargin`, negated: a negative WinUI margin pushes the ring outward, as a positive CSS offset does |
| `outline: none` | both thicknesses 0: no focus visual |
| any visible outline | `FocusVisualSecondaryThickness` 0 (a WinUI focus visual is two rings; CSS has one), and `UseSystemFocusVisuals` on a Control |

`solid` and `auto` are the styles; the others are errors
A shorthand with no style (`outline: 2px red`) is no outline, as in CSS, which a
warning says
`UseSystemFocusVisuals`
exists on a `Control` and not on other types, so a write sets it where the
element has it
The module is `winui-svelte/css/focus`

```css
button:focus-visible { outline: 2px solid #0af; outline-offset: 2px }
.quiet { outline: none }
```

## Elevation: `-winui-elevation`, `box-shadow`

`-winui-elevation: <length>px` is a WinUI shadow: the element's `Shadow` is a
`ThemeShadow` and the Z of its `Translation` is the depth (16 for a card, 32 for
a flyout), which WinUI draws the shadow from
A `translate` on the element keeps
its X and Y. A ThemeShadow has no blur, offset, spread or color, so
`box-shadow` is read for its depth only: the first shadow's blur (or, with no
blur, its larger offset) is the depth, as if written `-winui-elevation`, and a
warning says the color, offset and spread are dropped
An `inset` shadow falls into the element, which Composition draws (see
Composition shadows)
`-winui-elevation` wins where both are written
`box-shadow: none` on a flyout's or a menu's presenter (a class given to
`flyoutPresenterStyle` or `menuFlyoutPresenterStyle`) turns off the shadow it
draws by default (`IsDefaultShadowEnabled`)
Windows 11 casts the shadow with
nothing more; earlier, or for an app that targets a Windows SDK older than
22000, it draws only on the elements named in the shadow's `Receivers`, which a
Style cannot set
Every use warns of that; it is not verified without a window

```css
.card { -winui-elevation: 16px }
```

Both are in `winui-svelte/css/surface`

## Composition shadows: `-winui-shadow`, `-winui-shadow-receiver`, `-winui-shadow-cast-on`

`-winui-shadow: composition` in the rule that sets `box-shadow` draws it with a
Composition `DropShadow` instead of a ThemeShadow, so the colour, the x and y
offset, the blur and the spread are kept; `theme` is the default and the
ThemeShadow described above
Every layer of a comma list is drawn (the first on top), each as a sprite
visual in the element's own child visual slot, with the element's border box cut
out of it as CSS does; the sprite has no brush of its own, so the shadow is a
rectangle (the corner radius of the element does not round it)

| `box-shadow` part | Composition |
|---|---|
| `offset-x`, `offset-y` | the shadow's `Offset` |
| `blur` | the shadow's `BlurRadius` |
| `spread` | the sprite grows by it on every side (a spread that eats the element draws nothing) |
| color | the shadow's `Color`, written out (`#rrggbb`, `rgb()`, `hsl()`, a name); the default is 50% black |
| `inset` | a shadow in the padding box, drawn with Win2D on a sprite over the element: the offset, the blur, the spread and the corners as CSS has them |
| a WinUI resource as the color (`var(--text-fill-color-primary)`) | an error: a theme resource is not read when the sheet is built |

An `inset` layer is drawn this way without `-winui-shadow` too, since no
ThemeShadow falls inward: `box-shadow: 0 0 16px, inset 0 1px 2px #0006` is a
ThemeShadow and an inner shadow
WinUI draws an element's own child visual over its content, so an inner shadow
lies on the content where CSS has it under; keep text out of it with padding

```css
.card {
  -winui-shadow: composition;
  box-shadow: 0 8px 16px 2px rgba(0, 0, 255, 0.4), 4px 4px 0 #f00;
}
```

`-winui-elevation` and `-winui-shadow: composition` together give both: the
ThemeShadow follows the element's lift, the DropShadow draws `box-shadow`
A `transition` on `box-shadow` still animates only the lift, not a Composition shadow
An element that has an effect (`filter`, `mask-image`) as well shares its child visual slot with
the shadow, and the effect samples the shadow too

A ThemeShadow draws before Windows 11 only on its `Receivers`, which a Style cannot
name: `-winui-shadow-receiver: <name>` makes the element a receiver of a group
and `-winui-shadow-cast-on: <name>` on an element with a ThemeShadow
(`-winui-elevation`) sets its Receivers to the group's elements
The element gets a ThemeShadow of its own, which wins over the Style's; the
`-winui-elevation` warning about receivers is not reported for it

```css
.page { -winui-shadow-receiver: surface }
.flyout { -winui-elevation: 32px; -winui-shadow-cast-on: surface }
```

All three are in `winui-svelte/css/shadow`, which loads Win2D for the clip and
only for a sheet that uses one of them

## Filters, blends and masks: `filter`, `backdrop-filter`, `mix-blend-mode`, `mask-image`

These draw the element through an effect graph of Win2D effects on its
Composition visual, so a Style cannot set them: a sheet that uses one imports
`winui-svelte/css/filter` (and with it Win2D, which no other group loads), and
the build lowers all of them of an element to one write, the graph

- `filter` takes `blur()`, `drop-shadow()`, `grayscale()`, `sepia()`,
  `saturate()`, `hue-rotate()`, `invert()`, `opacity()`, `brightness()` and
  `contrast()`, in any order and number
  Neighbouring colour functions become one colour matrix (the Filter Effects
  spec's own), `blur()` a Gaussian blur of that standard deviation, and
  `drop-shadow()` a blurred, offset copy of the pixels' alpha in the colour
  given, under the pixels
  A `url()` reference is an error
- `backdrop-filter` takes the same list (but no `drop-shadow()`) and draws what
  is behind the element through it, under the element: a real filter of the
  backdrop, which the element's own translucent `background-color` shows
- `mix-blend-mode` takes `multiply`, `screen`, `overlay`, `darken`, `lighten`,
  `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`,
  `exclusion`, `hue`, `saturation`, `color`, `luminosity`, `plus-lighter` and
  `plus-darker`, and blends the element with what is behind it in the window
- `mask` and its longhands take what CSS gives them: any number of layers, each
  a `linear-gradient()` or `radial-gradient()` (repeating or not, with stops in
  percent or px) or the `url()` of an image (a file path, `file://`, `https://`
  or `ms-appx://`; a relative path is from the folder the app runs in), with
  - `mask-size` (`auto`, `cover`, `contain`, lengths and percentages),
    `mask-position` and `mask-repeat` (`space` and `round` too)
  - `mask-origin` and `mask-clip`: the border, padding or content box, from the
    border and the padding the element has, and `no-clip`
  - `mask-composite` (`add`, `subtract`, `intersect`, `exclude`) and `mask-mode`
    (`alpha`, `luminance`)
  One gradient over the whole element is a Composition gradient brush; anything
  else is drawn with Win2D on a surface, again when the size changes
  An image is its own size and repeats, as CSS has it: write
  `mask: url(shape.png) center / contain no-repeat` for one that fits
  A `conic-gradient()` and a `url(#id)` are errors

How it is drawn: a sprite visual samples the element's visual through a visual
surface, which renders it whatever its `IsVisible`, so the element hides itself
and the sprite draws it; the sprite sits in the child visual slot of the
element's parent, since the element's own slot is part of what the surface
samples
That has three consequences
The element draws over the later siblings it overlaps
An element that already has a Composition child visual of its own, or whose
parent has one (set by `ElementCompositionPreview.SetElementChildVisual`),
cannot take a filter, and the window's stderr says so
A blur or a shadow draws outside the element, up to three deviations of the
blur

```css
.frosted { background-color: rgba(255, 255, 255, 0.3); backdrop-filter: blur(12px) saturate(180%) }
.sepia { filter: sepia(1) drop-shadow(4px 4px 6px #000) }
.fade-out { mask-image: linear-gradient(to bottom, #000, transparent) }
.multiplied { mix-blend-mode: multiply }
.ticket { mask: radial-gradient(circle 8px at 0 50%, transparent 98%, #000), linear-gradient(#000, #000); mask-composite: intersect }
```

Svelte's `blur` transition uses the same blur: it animates the radius of the
element's blur (see Transitions in the API)

## Clip shapes: `clip-path`

`clip-path` is the Composition clip of the element's visual (a
`CompositionGeometricClip`), where `UIElement.Clip` takes only a rectangle: a
sheet that uses it imports `winui-svelte/css/clip`
Every basic shape is read:

| Shape | What it takes |
|---|---|
| `inset()`, `rect()`, `xywh()` | the sides, the edges or a corner and a size, then `round` with one to four radii, a slash and four more |
| `circle()`, `ellipse()` | `closest-side`, `farthest-side`, lengths and percentages, and `at <position>` |
| `polygon()` | `nonzero` or `evenodd`, `round` with a length in px for the vertices, and the points |
| `path()` | SVG path data in quotes, with its fill rule |
| `shape()` | `from` a position, then `move`, `line`, `hline`, `vline`, `curve`, `smooth`, `arc` and `close`, each `to` a place or `by` a distance |

A length is px, a percentage or a `calc()` of the two, and a position may be
sides with a distance (`right 10px bottom 20%`)
`border-box`, `padding-box`, `content-box` and `margin-box` say what the shape
is measured in, from the border, the padding and the margin the element has;
SVG's `fill-box` is the content box, and `stroke-box` and `view-box` are the
border box; a box alone clips to it, with the element's own corners
`clip: rect(0, 10px, 10px, 0)`, the old way to write it, is `clip-path: rect()`
A circle, an ellipse and a rounded rectangle are Composition's own geometries;
the other shapes and corners of different radii are made by Win2D
The shape is resolved against the element's size, and again when it changes
A `url(#id)` is an error, since WinUI has no `<clipPath>`, and so is a
`clip-path` in `@keyframes`
An element with a filter, a blend or a mask is clipped on the sprite that
draws it

```css
.avatar { clip-path: circle(50%) }
.badge { clip-path: polygon(50% 0, 100% 100%, 0 100%) }
.card { clip-path: inset(0 round 12px) }
.wave { clip-path: shape(from 0 0, hline to 100%, vline to 80%, curve to 0 80% with 50% 120%, close) }
```

### Corner shapes: `corner-shape`

`corner-shape` curves the corners `border-radius` gives (in px): `round`,
`squircle`, `square`, `bevel`, `scoop`, `notch` or `superellipse(<number>)`, one
to four of them, and `corner-top-left-shape`, `corner-top-shape` and the rest of
the family, the logical ones too
`corner: 12px squircle` and its sides and corners (`corner-top: 12px bevel`)
write the radius and the shape together
`round` and `square` are a `CornerRadius`; any other curve is a clip of the
element over square corners, with the border stroked along it in one width and
one color (its `border-color`, or the solid brush the element has)
An element has one clip, so a `clip-path` beside it wins, which a warning says

```css
.tile { border-radius: 24px; corner-shape: squircle }
.tag { border: 1px solid #0af; corner: 8px bevel }
```

## Cursor: `cursor`

`cursor` is the pointer shape over an element: a sheet that uses it imports
`winui-svelte/css/cursor`
WinUI has no public cursor property; `UIElement.ProtectedCursor` is protected
in C#, but that is a language rule, and the property sits on the
`IUIElementProtected` interface of every element, which the binding reaches by
QueryInterface from outside; the value is an `InputSystemCursor` made by
`InputSystemCursor.Create`
`copy` and `alias` have no `InputSystemCursorShape`: they are the drag
cursors Windows shows while a drag carries a drop, the resources 3 and 4 (drawn on the white arrow) of
`ole32.dll`, made by `InputDesktopResourceCursor.CreateFromModule`
`none`, `zoom-in`, `zoom-out` and `url()` are cursors of Windows' own (an
HCURSOR), which `IInputCursorStaticsInterop` turns into an `InputCursor`
`url("a.cur") 4 4, pointer` names `.cur` or `.ani` files on this computer (a
relative path is from the folder the app runs in), each
with a hot spot when it is not the file's own, and ends with the keyword that
shows while none of them loads; another kind of image is an error

| Keywords | Shape |
|---|---|
| `auto`, `default`, `context-menu` | Arrow |
| `pointer`, `grab`, `grabbing` | Hand |
| `text`, `vertical-text` | IBeam |
| `wait`, `progress` | Wait |
| `help` | Help |
| `copy` | the drag copy cursor (an arrow with a plus) |
| `alias` | the drag link cursor (an arrow with a shortcut mark) |
| `not-allowed`, `no-drop` | UniversalNo |
| `crosshair`, `cell` | Cross |
| `move`, `all-scroll` | SizeAll |
| `n-resize`, `s-resize`, `ns-resize`, `row-resize` | SizeNorthSouth |
| `e-resize`, `w-resize`, `ew-resize`, `col-resize` | SizeWestEast |
| `ne-resize`, `sw-resize`, `nesw-resize` | SizeNortheastSouthwest |
| `nw-resize`, `se-resize`, `nwse-resize` | SizeNorthwestSoutheast |
| `zoom-in`, `zoom-out` | a magnifier with a plus or a minus, drawn at the size of the cursors |
| `none` | an empty cursor |

Removing the rule gives the element no cursor of its own again

## Images: `object-fit`, `object-position`

`object-fit` is an image's `Stretch`: `fill` is Fill, `contain` Uniform, `cover`
UniformToFill and `none` None; `scale-down` is `none` for an image smaller than
its box and `contain` for a larger one
`object-position` is where the image is in its box: sides, percentages, px, or a
side with a distance
WinUI keeps the top left of an image larger than its box and has no word for
another part, so an `<image>` with a `width` and a `height` in px is placed from
the size of its file once it has loaded: it is laid out as large as it is drawn,
with margins that make up for it and a clip to its box (which a `clip-path` is
measured in)
An `<image>` with no size of its own takes the room it is given, and the
position is its alignment there: the sides or the center, unless `align-self`
or `justify-self` says otherwise
The group is in `winui-svelte/css/object-fit`

```css
.avatar { width: 48px; height: 48px; object-fit: cover; clip-path: circle(50%) }
.banner { width: 640px; height: 160px; object-fit: cover; object-position: top }
```

`image-rendering: auto` and `smooth`, and `image-orientation: from-image`, are
what WinUI does and are taken; `pixelated` and `none` are errors that say why

## Gradient borders: `border-image`

`border-image: linear-gradient(...) 1` (or `radial-gradient()`) is the
`BorderBrush`, which WinUI maps to the border box as CSS maps the image it
slices; the corners stay as round as `border-radius` makes them
The border is as wide as `border-width`, so a `border-image-width` other than 1,
an outset and `fill` are errors, and so is a `url()`: no brush slices an image,
and an `<image>` with `nineGrid` behind the content does
The group is in `winui-svelte/css/border-image`

```css
.glow { border: 2px solid #000; border-image: linear-gradient(to right, #0af, #f0a) 1 }
```

## View transitions: `view-transition-name`

`view-transition-name` names an element for `document.startViewTransition`
(`winui-svelte/view-transitions`, in the main `API.md`): a sheet or a style
attribute that sets it imports `winui-svelte/css/view-transition`
No Style sets the name; the runtime keeps it beside the control, and the
transition pairs the control named alike before and after its update into one
of WinUI's connected animations

```svelte
<border class="thumbnail" style="view-transition-name: photo-{photo.id}" />
```

The value is `none`, one name, `match-element` (a name of its own for each element,
so it flies from where it was to where it is) or `auto` (the element's `name` where
it has one, else as `match-element`)
A name set by a `style:view-transition-name={name}` directive alone does not
opt the window in: write it in a style attribute's text, as above, or in a
sheet
The `::view-transition-*` pseudo-elements and `view-transition-class` have no
counterpart (the picture WinUI flies is not an element a rule can match)

## Scrolling: `scroll-snap-type`, `overscroll-behavior`, `scroll-margin`

| CSS | WinUI |
|---|---|
| `overscroll-behavior`, `-x`, `-y`, `-inline`, `-block` | `IsHorizontalScrollChainingEnabled`, `IsVerticalScrollChainingEnabled`: `contain` and `none` keep a scroll in the scroll viewer (the bounce at the edge is WinUI's own and stays); also on a `<list-view>`, a `<grid-view>`, a `<flip-view>` and a `<scroll-view>` |
| `scroll-snap-type`, `scroll-snap-align`, `scroll-snap-stop` | `VerticalSnapPointsType` (`mandatory` is Mandatory, `proximity` Optional, `scroll-snap-stop: always` the Single one of each) and `VerticalSnapPointsAlignment`, and their horizontal ones |
| `scroll-margin`, `scroll-padding` and their longhands | the rectangle of `BringIntoViewRequested`, grown before the scroll viewer sees it: the room left around what the focus, `startBringIntoView` or `scrollIntoView` brings into view |
| `scroll-behavior` | whether that scroll glides: `smooth`, or `auto` for at once; how `changeView` scrolls is its own argument |
| `scroll-initial-target: nearest` | the element is brought to the start of its scroll viewer, with no motion, when it first loads |
| `scrollbar-width: none` | the bars of the directions that scroll are `Hidden`; `thin` is an error |
| `scrollbar-color` | the brushes the ScrollBar template looks up, in the element's own resources (written out, not `var()`; high contrast keeps the system's); a change after the element has loaded shows at the next change of theme |
| `scroll-axis-lock` | `IsHorizontalRailEnabled` and `IsVerticalRailEnabled` |
| `overflow-anchor: auto` on a scroll viewer | `VerticalAnchorRatio` and `HorizontalAnchorRatio` of 0, and `CanBeScrollAnchor` on the children of its content the component writes; `none` on a child keeps it out |

WinUI says how a scroll snaps once, on the scroll viewer, and snaps to every child
of the `<stack-panel>` in it
So the build takes the `scroll-snap-align` and `scroll-snap-stop` of the children up
to the scroll viewer: they must be the same on all of them, and be written in
the component that has the scroll viewer

```css
.gallery { scroll-snap-type: x mandatory; overscroll-behavior: contain }
.photo { scroll-snap-align: center }
.form { scroll-padding-top: 48px }           /* the focused field stays clear of a header over the form */
```

`scroll-padding` has no say in where a scroll snaps

## Pointer, focus and the window: `touch-action`, `interactivity`, `window-drag`

- `touch-action` is `ManipulationMode`: `auto` and `manipulation` leave a touch to
  the scroll viewer around the element (`System`), `none` gives it to the
  element; a single direction (`pan-y`) or the pinch is an error
- `interactivity: inert` takes an element and everything in it out of reach:
  `IsHitTestVisible` for the pointer, and out of the tab order and the
  accessibility tree; what is added inside later joins when the focus first
  reaches it, which is refused
- `window-drag: move` makes where the element is a part of the window that drags
  it, as its title bar does (a caption region that follows the layout, beside those
  of the window's `dragRegions`), and `none` a hole in one, for a button on it

```css
.header { window-drag: move }
.search { window-drag: none }
```

## Aspect ratio: `aspect-ratio`

`winui-svelte/css/effects` has `aspect-ratio` (`auto`, a number or `w / h`):
WinUI has none, so the element's Height follows its Width, as laid out, on
every size change
An element that also has a `height` gets the ratio's, which a warning says

## Styles for props: `styleOfClasses`

A prop that takes a Style (`itemContainerStyle`, `closeButtonStyle`, ...) is
not an element to style
A component given class names for it calls

```ts
styleOfClasses({ elementType: "list-view-item", classNames: "row picked" }): object | null
```

which picks the rules an element of that type and those classes would match
(type selectors included; `:hover` and the other state rules are ignored), builds
the Style through the cache elements use, and returns it, or null when no rule
applies
A Style with no base builds on the element's `Default<Type>Style`, as an
element's does
What only an element holds (a grid's columns, the focus ring,
the custom properties of a class) throws, naming the class
The Style is built
when called: a sheet registered later (hot reload) does not change it
Which
`elementType` a prop styles is `src/components/elements/style-targets.ts`

## Layout: which CSS becomes which panel

A Style sets the properties of the element it styles and cannot reach its
parent or its children, so layout follows the element's type
The element is
the panel; the CSS names what it does

| CSS | WinUI | Decision |
|---|---|---|
| `display: flex` (`flex-direction` row or column) on `<stack-panel>` | `Orientation` | row is Horizontal, column Vertical; `-reverse` is lowered by the build (see Containers) |
| `gap`, `row-gap`, `column-gap` | stack `Spacing` (along its orientation), grid `RowSpacing` / `ColumnSpacing` | |
| `display: grid` on `<grid>`, `grid-template-*` | the grid's definitions | see Grid tracks |
| `grid-column`, `grid-row`, `grid-area` | `Grid.Column`, `Grid.Row`, `Grid.ColumnSpan`, `Grid.RowSpan` (lines are 1-based in CSS, 0-based in WinUI); a child placed past the defined tracks gets implicit `auto` tracks, as in CSS, on a `<Grid>` component | named areas, named lines, negative lines and automatic placement: see Areas, named lines and automatic placement |
| `flex: 1`, `flex-grow`, `flex-basis` on a child | a `*`, `Auto` or px track | lowered by the build when the container is a `<grid>` with `display: flex` (see Containers); on a `<stack-panel>` an error that points to it |
| `flex-wrap`, `flex-flow` | placed by the runtime on a `<canvas>` | see Wrapping; an error on any other element |
| `align-self`, `justify-self`, `place-self` | `VerticalAlignment`, `HorizontalAlignment` (`start` is Top / Left) | on the child |
| `align-items`, `justify-items`, `place-items`, `justify-content`, `align-content` | each child's `align-self` / `justify-self`, or spacer tracks | lowered into the children by the build (see Containers) |
| `justify-content`, `align-items` on a control (`<expander>`, `<button>`, `<list-view-item>`) | `HorizontalContentAlignment`, `VerticalContentAlignment` (`start` is Left / Top) | on a panel they are lowered into the children instead (see Containers) |
| `width`, `height` in px, `calc()` of them, `auto`, `100%` | `Width`, `Height` (NaN for auto and 100%: a stretching element fills) | another % is an error: use a `*` track |
| `width: fit-content`, `stretch`, `margin: auto` | the alignment that says it | see Sizes and margins from the content |
| `display: block`, `flow-root`, `inline flex` and the other two-word forms | the one word each is (`flow-root` is `block`: an element always lays its content out for itself) | tables, ruby, `math` and `list-item` are errors |
| `min-*`, `max-*` | `MinWidth`... | |
| `box-sizing: border-box` | nothing: WinUI's size includes padding and border | `content-box` is an error |
| `overflow` on `<scroll-viewer>` | scroll bar visibility (`scroll` Visible, `auto` Auto, `hidden` Disabled) | on any other element `hidden` and `clip` clip (see Clipping what overflows), and scrolling is an error: wrap the content in a `<scroll-viewer>` |
| `order` | the children written in that order | by the build, for children fixed in the markup (see Containers); otherwise an error: sort the list in the script |
| `position`, `inset`, `z-index` | see Position | |

## Sizes and margins from the content

Opt-in (`winui-svelte/css/sizing`)
WinUI has no word for these, but an element whose size is Auto is as big as its
content unless its alignment stretches it, and never bigger than its room

| CSS | WinUI |
|---|---|
| `width: fit-content`, `max-content` | `Width` NaN with `HorizontalAlignment` Left, or the `justify-self` that is written; a text that would be wider than its room is cut to it, as `fit-content` is |
| `height: fit-content`, `max-content`, `min-content` | the same with `Height` and `VerticalAlignment` Top |
| `width: fit-content(300px)` | the same, with `MaxWidth` 300 |
| `width: stretch` | NaN with the alignment Stretch, over any `justify-self` |
| `height: 40px` with `min-height: fit-content` in reach of one element | `MinHeight` 40 and an Auto height: the element grows with its content |
| `width: 200px` with `max-width: max-content` | `MaxWidth` 200 and an Auto width |
| `field-sizing: content` | a field as wide as its text (`fixed` is WinUI's own: the layout sizes it) |
| `margin: auto`, `margin-inline: auto` | Center; one `auto` side pushes to the other (`margin-left: auto` is Right) |

- An `auto` margin beats `justify-self` and `align-self`, as in CSS
- In a flex `<grid>` an `auto` margin along the direction takes the free space, as
  a `1fr` track of its own; in a flex `<stack-panel>` it is an error, since a stack
  has no free space
- In a `<canvas>`, an absolute element with a size and both edges of an axis is
  centered by `auto` margins (`inset: 0; margin: auto`)
- `width: min-content` is an error: WinUI measures no longest word
- `min-width`, `max-width` and the heights take no `stretch` and no `fit-content()`

## Borders side by side

WinUI has one `BorderBrush` for the four sides

- `border-top-color`, `border-inline-color`, `border-color: red blue` and the
  others are taken when every side that is drawn (its width is not 0 and its style
  not `none`) has the same color; sides of two colors are an error, or a problem
  the window reports when the colors meet in the cascade
- `border-top-style: none` is a side without a thickness; `solid` is the only line
- `border: none`, and `border-bottom: none` for one side, are widths of 0, so a side
  written after them stands alone
- `thin`, `medium` and `thick` are 1, 3 and 5 px
- `border-radius: 50%` is exact on a square, so the same rule must give the element
  a `width` and a `height` in px that are equal; elsewhere write px
- `border-start-start-radius` and its three siblings are the corners of a
  left-to-right page

## Clipping what overflows

Opt-in (`winui-svelte/css/overflow-clip`)
`overflow: hidden` or `clip` on an element that is no `<scroll-viewer>` is a
`UIElement.Clip` of its padding box, written again as the element changes size, so
the pointer is cut off with the pixels

- `overflow-x` and `overflow-y` clip one axis each
- `overflow-clip-margin: 6px` moves the clip out, from the `padding-box` or the
  box it names (`content-box`, `border-box`), for `clip` only
- `contain: paint` and `content` clip the same way; `layout` and `style` are what a
  WinUI element is; `size` and `strict` are errors

## Containers: alignment, flex sizes and order

A Style cannot see an element's children, but the markup is known at build
time: the component build matches a container's rules against the markup,
gives each child a generated class (`wsc-1`, in a rule of no specificity at the
start of the style, so every rule you write for the child wins), and takes the
lowered declarations out of the rule
It applies to a `<stack-panel>` or `<grid>` written in the component, in a rule
that is not inside an `@media`

| On the container | `<stack-panel>` (a flex row or column) | `<grid>` with `display: grid` | `<grid>` with `display: flex` |
|---|---|---|---|
| `align-items` | each child's `align-self` (row) or `justify-self` (column) | each child's `align-self` | each child's `align-self` (row) or `justify-self` (column) |
| `justify-items` | none, as in CSS flex | each child's `justify-self` | none |
| `place-items` | the `align-items` part | both | the `align-items` part |
| `justify-content`, `align-content`, `place-content` | `start` only (the panel lays out from the start); another value is an error that points to a grid | `1fr` tracks around and between the ones the grid lists, each child moved past them; a grid with an `fr` track has no room to give | `start`, `end`, `center`, `space-between`, `space-around`, `space-evenly` become `1fr` spacer tracks (when no child grows) |
| `display: flex`, `flex-direction`, `flex-wrap: nowrap`, `flex-flow` | `Orientation` as before | | removed: the tracks are made from the children |
| `flex-direction: row-reverse`, `column-reverse` | the children written backwards, with `justify-content: flex-end` (a stack packs at its near edge); otherwise an error that points to a grid | | the tracks backwards, from the far edge |

`self-start`, `flow-start` and their ends are `start` and `end`, and
`anchor-center` is `center` off a canvas
WinUI centers what is bigger than its cell over both edges, which is `unsafe`, so
`safe` is an error on an alignment; the space around the content never goes below
0, which is `safe`, so there `unsafe` is the error
`baseline` is an error: a panel lines its children up by their edges

A flex row or column written as a `<grid>` gets a track for each child, in
`grid-template-columns` (row) or `grid-template-rows` (column), and each child
a `grid-column` or `grid-row`

| On the child | Track |
|---|---|
| `flex: 1`, `flex-grow: n` | `1fr`, `nfr` |
| `flex-grow` with a `flex-basis` in px | `minmax(Npx, nfr)` |
| `flex-basis: 80px` without growth | `80px` |
| `flex: none`, `flex: 0 0 auto`, nothing | `auto` |
| `flex-shrink` | accepted and ignored: a WinUI panel never shrinks a child |

On a `<stack-panel>` a child's `flex-basis` in px is its `width` (row) or
`height` (column), and `flex-grow` above 0 is an error that points to a `<grid>`
with `display: flex`

`order` writes the container's children in that order (a stable sort, `0` when
unwritten) by rewriting the markup, since WinUI lays children out in markup
order
Selectors such as `:nth-child()` still count the children as written
`order` needs children that are fixed in the markup: with an `{#each}`, an
`{#if}` or a component among them it is an error that names the line (sort the
list in the script)

Alignment needs a class on each child: children that an `{#each}` or `{#if}`
repeats get it on the repeated element, and a component among the children is
an error (set the alignment inside the component)
A flex `<grid>` makes its tracks from the children, so it rejects an `{#each}`,
an `{#if}` and components among them: write `grid-template-columns` and place
each child with `grid-column`

```svelte
<grid class="toolbar">
  <text-block class="title">Files</text-block>
  <button class="more">More</button>
</grid>

<style>
  .toolbar { display: flex; align-items: center; gap: 8px }
  .title { flex: 1 }
</style>
```

A declaration is taken out of a rule only when every element the rule reaches
was lowered: if `.row` also names an element that is not a `<stack-panel>` or a
`<grid>`, the declaration stays and the translator reports it
Where `gap` is on a flex `<grid>` with spacer tracks, it is added beside each
spacer as well

## Areas, named lines and automatic placement

A WinUI grid has numbers only, so the build resolves the rest against the
children of a `<grid>` written in the same component, in a rule that is not
inside an `@media`

| CSS | What the build writes |
|---|---|
| `grid-template-areas` with `grid-area: main` (or `main-start`, `main-end`) | the row, the column and the spans of each child, and an `auto` track for each one no template sizes |
| `grid-template`, `grid` | their longhands |
| `[full-start] 1fr [full-end]`, `grid-column: full`, `col 2`, `span full-end` | the numbers of the lines, and the tracks without the names |
| `grid-column: 1 / -1` | the span to the last explicit track |
| `grid-auto-flow: row`, `column`, `dense` | the cell of every child with no place, as CSS's algorithm gives it, and the rows (or columns) they need, sized by `grid-auto-rows` in turn |

- A grid places its children by itself only when it says `grid-auto-flow`,
  `grid-auto-rows`, `grid-auto-columns` or `grid: auto-flow / ...`: without one a
  child with no place is in the first cell, as in WinUI, where a browser would
  flow it
- With an `{#each}`, an `{#if}` or a component among the children, or in an
  `@media`, the window places them (`winui-svelte/css/grid-flow`): again as one
  comes, goes or changes its span
- `repeat(auto-fill, minmax(120px, 1fr))` and `auto-fit` are the window's too: as
  many tracks as fit, counted again with the width, and the children flow in them
  without `grid-auto-flow`; each track needs a size in px, it goes across the flow
  (in the columns unless the flow is by column), and `-1` is the one line from the
  end a child may name
- A component among the children of a resolved grid takes its place through the
  class it is given, as it does any rule of yours

## Grid tracks: `grid-template-columns`, `grid-template-rows`

Tracks are written to the grid's definitions (a Style cannot hold them), as the
`columns` and `rows` props spell them, "Auto,*,2*,120"

| CSS track | WinUI |
|---|---|
| `auto` | `Auto` |
| `min-content`, `max-content` | `Auto`, with a warning: WinUI sizes to the content, it does not measure the minimum or maximum |
| `120px` | 120 pixels |
| `1fr`, `2fr` | `*`, `2*` |
| `minmax(100px, 1fr)` | `*` with MinWidth (MinHeight) 100 |
| `minmax(50px, 300px)`, `fit-content(200px)` | `Auto` with MinWidth 50 and MaxWidth 300 (200) |
| `repeat(3, 1fr)` | three tracks |
| `repeat(auto-fill, ...)`, `auto-fit`, a named line (`[side]`) | see Areas, named lines and automatic placement |
| `subgrid`, `masonry`, a % track | error: a grid has a fixed set of tracks; the message says what to write instead |

A bound is written after colons in the prop too: `columns="*:100:,Auto::300"`

## Wrapping: `flex-wrap`

Opt-in (`winui-svelte/css/wrap`), on a `<canvas>` only

- `flex-wrap: wrap`, `wrap-reverse` (or `nowrap`) with `flex-direction` row, column, `row-reverse` or `column-reverse`
- `gap`, `row-gap` and `column-gap` in px
- `justify-content`: `flex-start`, `flex-end`, `start`, `end`, `left`, `right`, `center`, `space-between`, `space-around`, `space-evenly`
- `align-items`: `flex-start` (the default; items keep their size, so there is no `stretch` or `baseline`), `center`, `flex-end`, `start`, `end`
- `align-content`: `flex-start` (the default), `flex-end`, `start`, `end`, `center`, `space-between`, `space-around`, `space-evenly`, `stretch` (lines grow, items do not); it needs a canvas with a height of its own (a width for columns), otherwise the canvas is as long as its lines
- A child's `align-self` (in rows) or `justify-self` (in columns) overrides `align-items`, from a sheet that wraps
- These are read from the rules of the element that has `flex-wrap`
- A `<stack-panel>` and a `<grid>` do not wrap: WinUI arranges their children natively, so wrapping them would take a different element

## Position: `position`, `top`, `left`, `right`, `bottom`, `inset`

Opt-in (`winui-svelte/css/position`)
Offsets are lengths in px (or `auto`)

| CSS | WinUI |
|---|---|
| `position: absolute` or `fixed` with `left`, `top` | `Canvas.Left`, `Canvas.Top` (the parent is a `<canvas>`) |
| `position: relative` with offsets | `Translation` `x,y,0`: the element moves and the layout does not (`left` and `top` win over `right` and `bottom`); an error with `translate`, which sets the same property |
| `inset: a b c d` | the four offsets, top right bottom left |
| `position: static` | nothing |
| `right`, `bottom` on an absolute element | the element holds that distance from the canvas edge (`winui-svelte/css/anchor`); both edges of an axis without `width` or `height` stretch it, with one, `left` and `top` win; a parent other than a `<canvas>` warns |
| `position: sticky` with `top`, `right`, `bottom`, `left` | the element holds at those distances from the edges of the nearest `ScrollViewer` (see below) |
| offsets without `position` | warning, ignored (as in CSS) |

`z-index` is `Canvas.ZIndex` (`auto` is 0)

### Anchor positioning: `anchor-name`, `position-area`, `anchor()`

Opt-in (`winui-svelte/css/anchor-position`)
An absolute element in a `<canvas>` is placed by the edges of another element,
wherever that one is in the same window: lay an empty `<canvas>` over the content
in a `<grid>` cell, where it takes no room, and put the tip in it

```svelte
<grid>
  <button class="save">Save</button>
  <canvas><border class="tip"><text-block text="Saved"></text-block></border></canvas>
</grid>

<style>
  .save { anchor-name: --save }
  .tip {
    position: absolute;
    position-anchor: --save;
    position-area: bottom;
    position-try-fallbacks: flip-block;
    margin-top: 6px;
  }
</style>
```

| CSS | What it does |
|---|---|
| `anchor-name: --a, --b`, `anchor-scope: --a` or `all` | names an anchor; keeps a name to what is inside an element (a row of an `{#each}`), and without one the last anchor of the name is meant |
| `position-anchor: --a` | the anchor of the properties below |
| `position-area: bottom`, `top span-right`, `right center`, `block-end`... | the cell of the nine around the anchor; the box leans on the anchor, its margins between them, unless `align-self` or `justify-self` says otherwise |
| `anchor(--a bottom, 8px)` in `top`, `right`, `bottom`, `left`, alone or in a `calc()` of px | an edge: a side, `start`, `end`, `center`, `inside`, `outside` or a % |
| `anchor-size(--a width)` in the insets, sizes and margins | the anchor's width or height |
| `justify-self: anchor-center`, `align-self: anchor-center` | centered on the anchor, kept in the canvas |
| `position-try-fallbacks: flip-block, flip-inline, flip-start, top, --name`, `@position-try --name` | the places to try when the box does not fit |
| `position-try-order: most-width`, `most-height`, `position-try` | the roomiest place first |
| `position-visibility` | hidden (Opacity 0, no pointer) with an anchor that is scrolled out of its scroll viewer, which is the default, `no-overflow` when nothing fits, `anchors-valid` with no anchor, or `always` |

- The place is computed after each layout and as the anchor scrolls, never on a
  timer; what did not change is not written
- The box must stay in its canvas, or in the window with `position: fixed`
- A box is as wide as its content: it does not wrap to fit its cell, so give a
  text a `max-width`
- `position-anchor: auto`, `min()`, `max()` and `clamp()` around an `anchor()`, and an
  anchor outside the window are errors or no anchor; `@container anchored()` has no
  counterpart

### `position: sticky`

A sheet that says `sticky` also imports `winui-svelte/css/sticky`
An `ExpressionAnimation` over the scroll viewer's manipulation property set
moves the element's Translation, so no JavaScript runs while it scrolls
The distances are measured again after a layout, and the animation is released
when the class goes or the element leaves the tree

- the containing block is the parent element's box (its padding is not
  subtracted, nor are the element's margins or the scroll viewer's padding)
- without a `ScrollViewer` among the ancestors the element stays where it is
- when both insets of an axis cannot be met, `top` and `left` win
- the element gets `Canvas.ZIndex` 1 unless the same elements have a `z-index`
- errors at build: no inset at all, a % or other non-px inset, and `translate`
  or `transform` on the same elements
- do not animate `translate` on a sticky element, nor set it in a `style`
  attribute: both move the same Translation
- XAML hit tests an element where the layout put it, and a Composition
  animation does not change that; whether a stuck element takes the pointer
  where it is drawn has not been checked in a window

## Lengths that depend on the layout

There are none: WinUI has no percentage, viewport, container or font-relative lengths
Math of px, numbers, angles and times is worked out at build time (see Functions
and keywords); any other unit is an error that says what to write (see Length
units)
Size an element with a Grid `*` track, stretch alignment, a `@media` or
`@container` rule, or compute the number in script

## Entrances: `@starting-style`

The rules in `@starting-style { .a { opacity: 0 } }` (or `.a { @starting-style { opacity: 0 } }`)
style an element until it is loaded; then the normal style replaces them
The
second style is a change of properties, so a `transition` on them (the opt-in
transform group) animates the entrance; without one the element simply appears in
its final style
An element in the tree when it is styled settles at once

## Containers of a query: `@container`

`container-type: size | inline-size | scroll-state` (a size type and
`scroll-state` may stand together), `container-name` and `container: name / type`
(opt-in, `winui-svelte/css/container`) make an element a container
A rule in `@container [name] <condition>` applies while the nearest container
ancestor of that name (any, if unnamed) answers the condition; a name alone asks
only that such a container is there, and a comma separates queries of which one
must hold
`and`, `or`, `not` and parentheses join conditions of every kind, an
`@container` may stand inside an `@media` or another `@container`, and a rule
never applies while its container is missing, under `not` either, as in CSS
As in CSS too, the rule styles what is inside the container, never the
container itself

| Condition | Asks about | Heard from |
|---|---|---|
| `(width > 400px)`, `(400px <= inline-size < 900px)`, `(min-height: 100px)`, `(height)` | the container's `ActualWidth` and `ActualHeight` | its `SizeChanged` |
| `(orientation: portrait)`, `(aspect-ratio > 1/1)` | the same, through the media evaluator (`winui-svelte/css/environment`) | the same |
| `style(--kind: card)`, `style(--columns > 2)`, `style(--kind)` | a custom property of the container | the elements around, as their rules change |
| `scroll-state(stuck: top)` | the edge a `position: sticky` container is held at | the pin (see Position) |
| `scroll-state(scrollable: bottom)` | whether a scroll viewer has more to scroll to on that side | its `ViewChanged`, and the size of it and its content |
| `scroll-state(scrolled: bottom)` | the side it last went to; `none` until it moves | the same |
| `scroll-state(snapped: y)` | whether the scroll viewer around an item rests at the item's snap point | the same, a tenth of a second after the last move |

- The sides are `top`, `bottom`, `left`, `right`, `none`, the logical ones (`block-start`, `inline-end`...) laid out left to right and top to bottom, and `x`, `y`, `block` and `inline` for either side; a state with no value (`scroll-state(stuck)`) is any side
- The container of `scrollable` and `scrolled` is a `<scroll-viewer>` itself, and that of `snapped` an item in one whose `verticalSnapPointsType` (or the horizontal one) is not `None`; WinUI's own default is `Optional`, so an item is snapped wherever it lies at the edge
- The element listens exactly while one of its matching rules asks, and to its own `Loaded` if it was styled before it was in the tree
- A container unit (`cqw`) and `anchored()` are not supported

### Style queries

Every element answers `style()`, with or without a `container-type`: the value
is the one the nearest element around sets, as a custom property inherits, then
`:root`'s, then the `initial-value` of its `@property`

```svelte
<Border class={["panel", isCompact && "compact"]}>...</Border>

<style>
  .panel { --density: roomy; }
  .panel.compact { --density: compact; }

  @container style(--density: compact) {
    .row { padding: 2px }
  }
</style>
```

A word such as `compact` is no XAML resource, so a custom property may hold one
only where a style query of the same stylesheet reads it, or where a stylesheet
the component imports registers it for all of them:
`@property --density { syntax: "roomy | compact"; inherits: true; initial-value: roomy }`
A color or a length is a resource as well
Numbers compare by size when their units are the same; other values are the
same or not, as written
`var()` in such a value, a value under `:hover`, and a `:root` value under a
condition are errors: put the condition in the `@container`, beside `style()`
A `style` attribute or directive gives an element a value too, over the rules',
for the queries of any component in the window: `<Border style:--density={density}>`

## Window size: `@media`

`@media (min-width: 600px)`, `(max-width)`, `(min-height)`, `(max-height)`,
`(width >= 600px)`, `(400px < width < 900px)` (px; `and` joins them, a leading
`screen and` is ignored, and `calc()` is worked out) around a rule make it apply
while the window's content is inside the bounds
Each rule keeps its `media` (`MediaCondition`), and an element that matches one
listens to its `XamlRoot` (`Changed`; before the control is loaded, its
`Loaded`) and is restyled when the size crosses a bound
An element none of
whose rules is under an `@media` listens to nothing

Only the properties a Style can hold change with the size; a grid's tracks are a
write and swap like the rest
An `@media` may stand inside another, inside an `@container`, an `@layer` or a
rule: all of the conditions must hold
Not supported, with the build error saying why: a % bound, and a `:root` custom
property under a query (other than a scheme on its own)

`@custom-media --wide (width >= 600px);` names a query, and `@media (--wide)`,
`@media (--wide) and (hover)` or `@media not (--wide)` uses it, before or after it
is declared; the build writes the query out
`CssNative` gains
`viewportOf` and `watchViewport` for it

## Media features: preferences, display and input

Any other `@media` query is read by one evaluator (`src/css/media/query.ts`)
that `matchMedia` and `mediaQuery` share with the stylesheet: media types
(`all` and `screen` hold, `print`, `speech`, `tty` and `tv` parse and never hold),
`not`, `only`, `and`, `or`, comma lists, parentheses, the `min-` and `max-` forms,
the range syntax (`(400px <= width <= 700px)`), the boolean form
(`(prefers-reduced-motion)`), and the units px (any other length unit is a
compile error, see Length units), dppx, x, dpi and dpcm for a resolution, and
ratios
A feature the table does not know, a value the feature never has
(`(prefers-color-scheme: drak)`) and a query that does not parse are build
errors that say so; inside `matchMedia` they never hold, as in a browser
A rule keeps the query text in `media.query` and the element listens only to
what its matching rules ask about: a rule with no preference query listens to
no setting, one with `prefers-reduced-motion` listens to `UISettings` and
restyles live when the user flips the setting
The module `winui-svelte/css/environment` (imported by a sheet that has such a
rule, so an app that has none carries none of it) gives the runtime the answers

Every feature is one row of `MEDIA_FEATURES` (`src/css/media/features.ts`):
what it measures, where the answer comes from, and which change can flip it
Adding one is adding a row, and a test per row keeps the table honest
Where the answer is not read from Windows the table says so, and an app that
knows better supplies it (`installMatchMedia({ inputs: { devices: ... } })`)

| Feature | Kind | Answered from |
|---|---|---|
| `width` | range | the window's client area in a stylesheet; in matchMedia the size the app supplies (the primary monitor otherwise) |
| `height` | range | as width |
| `aspect-ratio` | range | as width |
| `orientation` | keyword | as width |
| `device-width` | range | the primary monitor (DisplayArea), in device pixels |
| `device-height` | range | as device-width |
| `device-aspect-ratio` | range | as device-width |
| `resolution` | range | the element's XamlRoot.RasterizationScale in a stylesheet; in matchMedia the scale the app supplies (1 otherwise); dppx, x, dpi and dpcm |
| `-webkit-device-pixel-ratio` | range | as resolution |
| `display-mode` | keyword | the presenter of the element's window in a stylesheet (AppWindow.Presenter), read again on AppWindow.Changed; in matchMedia the one the app supplies (standalone otherwise); fullscreen and picture-in-picture for a full-screen or compact-overlay window |
| `display-state` | keyword | as display-mode: normal, minimized, maximized (OverlappedPresenter.State) or fullscreen |
| `resizable` | keyword | as display-mode: OverlappedPresenter.IsResizable |
| `-webkit-transform-3d` | range | always 1: an element is turned in space by its projection or its visual |
| `color` | range | always 8: Windows composes in 8 bits per channel or wider |
| `color-index` | range | always 0: no display uses an indexed palette |
| `monochrome` | range | always 0: the display is a color one |
| `grid` | range | always 0: a window is a bitmap display |
| `color-gamut` | keyword | the primary monitor's EDID primaries (DisplayMonitor.RedPrimary, GreenPrimary, BluePrimary): srgb, p3 when their triangle is 1.25 times sRGB's, rec2020 at 1.75 times; srgb until the monitor has been opened |
| `dynamic-range`, `video-dynamic-range` | keyword | high when Windows shows the primary monitor in HDR (QueryDisplayConfig and DisplayConfigGetDeviceInfo with DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO), read again when the displays change; standard otherwise |
| `hover`, `any-hover` | keyword | read from Windows.Devices.Input (`MouseCapabilities`, `TouchCapabilities`, `PointerDevice`) by the same reader as `winui-svelte/devices/input`, read again when an input device comes or goes; hover is none for touch only |
| `pointer`, `any-pointer` | keyword | read from Windows.Devices.Input: fine for a mouse, touchpad or pen, coarse when touch is the only pointer |
| `scan` | keyword | always progressive |
| `update` | keyword | always fast |
| `overflow-block`, `overflow-inline` | keyword | always scroll: a window has no pages |
| `scripting` | keyword | always enabled |
| `prefers-color-scheme` | keyword | the element's ActualTheme in a stylesheet (it follows RequestedTheme and the system); UISettings' foreground color in matchMedia |
| `prefers-contrast` | keyword | AccessibilitySettings.HighContrast: more while a contrast theme is on, else no-preference (less and custom never match) |
| `prefers-reduced-motion` | keyword | UISettings.AnimationsEnabled |
| `prefers-reduced-transparency` | keyword | UISettings.AdvancedEffectsEnabled (Transparency effects) |
| `forced-colors` | keyword | AccessibilitySettings.HighContrast |
| `prefers-reduced-data` | keyword | reduce on a metered connection (NetworkInformation.GetInternetConnectionProfile().GetConnectionCost(): a Fixed or Variable cost), read again on NetworkStatusChanged |
| `inverted-colors` | keyword | always none: Windows tells apps of no color inversion |
| `light-level` | keyword | always normal: no ambient light sensor is read |
| `nav-controls` | keyword | always back |
| `horizontal-viewport-segments`, `vertical-viewport-segments` | range | always 1: a window is one segment |
| `device-posture` | keyword | always continuous: no fold is reported |

`env(safe-area-inset-top|right|bottom|left)` is `0px` (a window has no notch)
`env(titlebar-area-x|y|width|height)` is an error: the custom title bar's
rectangle is known only at run time and WinUI has no run-time lengths (see
Lengths that depend on the layout); read `AppWindow.TitleBar` in script instead

### Preferences, in short

| Need | Write |
|---|---|
| Dark theme | `@media (prefers-color-scheme: dark)` on a rule, `light-dark(a, b)` or the same query around a custom property of `:root` |
| High contrast | `@media (forced-colors: active)` (or `(prefers-contrast: more)`) with system colors `Canvas`, `CanvasText`, `ButtonFace`, `ButtonText`, `GrayText`, `Highlight`, `HighlightText`, `LinkText` or `var(--system-color-...-color)` |
| Reduced motion | automatic (below), or `@media (prefers-reduced-motion: reduce)` |
| Reduced transparency | `@media (prefers-reduced-transparency: reduce)` with an opaque `background-color` |
| Theme of one subtree | `color-scheme: light`, `dark` or `normal` (RequestedTheme) |

`forced-color-adjust: none` keeps WinUI from adjusting the element by itself;
the colors its template reads from theme resources still follow the contrast
theme, so set those in a `@media (forced-colors: active)` block

### Dark values follow the element's theme

A declaration that reads a custom property with a dark value, or `light-dark()`,
is written out for both themes: the rule keeps the light value and a copy under
`prefers-color-scheme: dark` has the dark one
WinUI does not read a Style's theme resource again when the theme of the element
changes (a `RequestedTheme` above it), while a rule under a media query
restyles live from `ActualThemeChanged`, so the color follows the theme as it
changes
The dictionaries stay for the controls' own templates

### Testing against fake settings

When the environment variable `WINUI_SVELTE_FAKE_SETTINGS` names a JSON file
(`isDark`, `isHighContrast`, `isAnimationEnabled`, `isTransparencyEnabled`
booleans and `textScaleFactor`, each optional), the settings store reads that file
instead of Windows' settings and notices a rewrite within a tenth of a second
Nothing is read when the variable is not set; `test/graphics/media.test.ts` drives a real
window through it

### Reduced motion is automatic

A rule with `transition` or `animation`, or a longhand of one, is followed, at
build time, by a copy under `@media (prefers-reduced-motion: reduce)` that sets
`transition-property: none` and `animation-name: none`, so the user's Windows animation setting is honoured with no
work from the author (the copy is an ordinary rule: a later rule of yours wins
over it, and a rule you wrote for `prefers-reduced-motion` yourself gets no copy)
An element with the class `winui-motion-always` keeps its motion
Svelte's `transition:`, `in:`, `out:` and `animate:` follow the same setting
(duration 0 on any element without that class; `enableElementAnimation` takes
`isMotionReduced` to ask differently)
WinUI decides for its own theme animations, and has no property to force it

## Nesting

A rule nested in another is written out at build time as CSS Nesting has it: `&`
is any of the parent's selectors, and a nested selector without `&` is relative
to the parent (`.list { .item { ... } > .row { ... } }`)
`&` counts as the strongest of the parent's selectors, so in
`.a, #one { &:hover { ... } }` both rules have the weight of an id
It may stand anywhere (`.dark &`) and more than once (`& + &`), where it is
`:is()` of the parent's selectors
An at-rule inside a rule (`.a { @media (min-width: 600px) { ... } }`) styles the
rule's own selector under that at-rule, and declarations written after
something nested are a rule of their own, in their place in the cascade
What a nested selector says about the element's surroundings is matched against
the markup like any other (see Selectors); a stylesheet file has no markup, so
there it is an error

## Modern colors

`oklch()`, `oklab()`, `lab()`, `lch()`, `hwb()`, `color()`, `color-mix()`,
`contrast-color()` and relative color syntax are resolved to sRGB by the build, in
rules and custom properties alike, so the window carries no parser for them
A color sRGB cannot show is mapped into it as CSS Color 4 says: it keeps its hue
and lightness and loses chroma

- `color(<space> 1 0 0 / 0.5)` takes srgb, srgb-linear, display-p3,
  display-p3-linear, a98-rgb, prophoto-rgb, rec2020, xyz (xyz-d65) and xyz-d50, in
  numbers or percentages
- `color-mix(in <space> [shorter|longer|increasing|decreasing hue], a 30%, b, c)`
  takes any number of colors in any of those spaces and in lab, lch, oklab, oklch,
  hsl and hwb, interpolating premultiplied by alpha; with no space it is oklab
- `contrast-color(<color>)` is white or black, whichever has the higher WCAG
  contrast with the color
- `none` is a missing component: 0 where the color is drawn, and the other color's
  where two are mixed, as the hue of a gray is
- `rgb(from <origin> r g b / 0.5)`, and `hsl`, `hwb`, `lab`, `lch`, `oklab`, `oklch`
  and `color(from <origin> display-p3 r g b)` the same way: the origin's channels
  are keywords (`r g b`, `h s l`, `h w b`, `l a b`, `l c h`, `x y z`, `alpha`),
  written as they are or in math of plain numbers (`calc(h + 120)`); an alpha left
  out is the origin's
  The origin is a color or a `var(--c)` of a custom property of the stylesheet
- `light-dark()` is described above

`currentcolor` is the `color` the rules of the stylesheet give the same element,
written in by the build: it follows the classes, states and themes that change
the color, and is WinUI's own text color where only some of the rules that
style the element set one
It is an error on an element that no rule colors, since WinUI does not say what
color it inherits; on `color` itself it is `inherit`

The system colors (`Canvas`, `CanvasText`, `LinkText`, `VisitedText`, `ActiveText`,
`ButtonFace`, `ButtonText`, `ButtonBorder`, `Field`, `FieldText`, `Highlight`,
`HighlightText`, `SelectedItem`, `SelectedItemText`, `Mark`, `MarkText`, `GrayText`,
`AccentColor` and `AccentColorText`) are the WinUI brushes with that meaning
(`TextFillColorPrimaryBrush` for `CanvasText`, `AccentFillColorDefaultBrush` for
`AccentColor`), wherever a color goes
They follow the theme, and a contrast theme gives them its own colors

## Logical properties

WinUI lays out left to right, top to bottom, so the inline axis is horizontal and
the block axis vertical: `margin-inline`, `margin-block`, `padding-inline`,
`padding-block`, `inset-inline`, `inset-block`, `border-inline`, `border-block` (and
their `-width`, `-style` and `-color`) and the `-start` / `-end` forms are the
left, right, top and bottom longhands, `border-start-start-radius` and its
siblings are the corners, `overflow-inline` and `overflow-block` are the two axes,
and `inline-size` and `block-size` (with `min-` and `max-`) are the width and height
WinUI mirrors what is inside an element with `direction: rtl` by itself, Left
included, so these need no other mapping there
`text-align: start` and `end` are Left and Right

## Pseudo-classes on a templated control: visual states

A Button's template draws its own `PointerOver`, `Pressed` and `Disabled`
states by animating the brushes of its `ContentPresenter`, and an animation
beats a Style setter, so a `:hover { background-color }` that only changed
the control's Style never showed
A rule that sets a brush in one of those states now goes to the state itself,
in the template's own `VisualStateManager` groups, where WinUI enters it for
the pointer, the keyboard and `Disabled`: the control reports no event for it,
so a Button's `:active` works too (a Button handles `PointerPressed` itself)

```css
.cta {
  background-color: #0a6cff;
  color: #fff;

  &:hover { background-color: #0050c8 }
  &:active { background-color: #003a8f; color: #e0e8ff }
  &:disabled { background-color: #888 }
}
```

| Pseudo-class | Visual state | Group |
|---|---|---|
| `:hover` | `PointerOver` | `CommonStates` |
| `:active` | `Pressed` | `CommonStates` |
| `:disabled` | `Disabled` | `CommonStates` |
| `:focus` | `Focused` and `PointerFocused` | `FocusStates` |
| `:focus-visible` | `Focused` | `FocusStates` |

The base rule is the `Normal` state: it stays the control's Style
Only these four properties move to a state, since they are what a template's
states override: `background-color`, `background-image` (a gradient),
`color` and `border-color` (WinUI's `Background`, `Foreground` and
`BorderBrush` of the `ContentPresenter`)
Every other property of a state rule (`opacity`, `scale`, a size) stays a
Style setter on the control, driven by the control's events as before, since
a template leaves it alone
A value is a color, a `var()` of a WinUI brush or a gradient, and the state
keeps it until the rules change: a class that comes or goes puts the
template's own animation back and writes the new one, and a sheet that is
replaced does the same

It is opt-in per sheet, like the other groups: a sheet that has such a rule
imports `winui-svelte/css/visual-states` (the build adds it) and a window
whose sheets have none carries none of it

What is refused, and why:

- **`:checked`** keeps the Style route: a ToggleButton's checked look is a
  combination with the pointer (`CheckedPointerOver`, `CheckedPressed`), which
  one pseudo-class cannot name
- **`:focus` and `:focus-visible` on a Button** keep the Style route: the
  Button family's templates define `CommonStates` and no `FocusStates`, so
  there is no state to enter; the table of driven controls
  (`TEMPLATE_STATES`) lists the states each defines, and a control whose
  template has `FocusStates` takes them by being added there
- **Other controls** (`toggle-button`, `check-box`, `combo-box`, `list-view-item`
  and the rest) keep the Style route, since each template names its parts
  differently; the driven ones are `button`, `repeat-button`, `hyperlink-button`
  and `drop-down-button`
- **A custom property** on a pseudo-class rule is still an error (see Custom
  properties): override the resource the template reads instead
- **More than one state** (`:hover:focus`, `:hover:not(:disabled)`): the template
  is in one state of a group at a time, so what that already says is dropped
  (a button that is hovered is enabled) and the rest is asked of the control;
  the brushes are written again as it changes

Because WinUI enters the state, a test needs no pointer: call
`goToState({ control, name: "PointerOver" })` and read the template part's
brush (`test/css/visual-states.test.ts` does, on `examples/visual-states`)

## Selectors

A Style sets one element by its own type and classes
A selector is answered in three places, each as early as it can be:

| Asked | Answered | How |
|---|---|---|
| a type, a class, a state of the element itself | by the rule | the runtime matches them, and listens for the states |
| where the element is, what it holds, its attributes and id | by the build | the elements that match in the component's markup get a generated class (`wsc-1`) |
| a state or a class of another element, an element that comes and goes | by the build and the window | the build marks the elements, and the window gives the styled one a class while the condition holds (`wsh-on-1`) |

```css
.list > .item:first-child { ... }        /* the build: .wsc-1 on that element */
.row:nth-child(odd) { ... }              /* in an {#each}: a class by the item's index */
.list:hover .title { ... }               /* the window: while the list is hovered */
.option:checked + .hint { ... }
.card:has(.badge) { ... }                /* also when an {#if} brings the badge */
.card.selected .title { ... }            /* also with class:selected={...} */
```

### What a selector may hold

- **Types**: a WinUI element as the markup writes it (`check-box`); a component
  of the package is the element it writes, so `check-box` styles `<CheckBox>`
  too; `*`, and `*|` before either
- **Classes, ids and attributes**: `#one`, `[header]`, `[header="Name" i]`,
  `~=`, `|=`, `^=`, `$=`, `*=`, against the attributes the markup writes as text or
  a literal (names in any case)
- **Combinators**: descendant, `>`, `+`, `~`, through `{#if}`, `{#each}`, a snippet
  (inside the element that renders it or the component it is handed to) and the
  package's own components
- **Places**: `:first-child`, `:last-child`, `:only-child`, `:nth-child()` and
  `:nth-last-child()` with `of`, the same five `-of-type`, `:empty`
- **Lists**: `:is()`, `:where()`, `:not()` and `:has()`, with any selector inside,
  states and chains included
- **States**: the ones below, any number of them, on any part of the selector
- **What the markup says**: `:link` and `:any-link` (a `hyperlink-button` or
  `hyperlink` with `navigateUri`), `:heading` and `:heading(1, 2)` (an element whose
  `automationHeadingLevel` is written as text), `:defined` (every element)
- **Parts**: `::placeholder` takes `color` (WinUI's `PlaceholderForeground`, on a
  `text-box` and a `combo-box`) and `::selection` takes `background-color`
  (`SelectionHighlightColor`)

A generated class weighs what the selector it stands for weighs: ids, then
classes, attributes and pseudo-classes, then types, with `:is()`, `:not()` and
`:has()` as strong as their strongest selector and `:where()` nothing

`:is()` and `:where()` forgive: a selector inside that nobody knows
(`:-moz-focusring`) is left out with a warning, and an error when nothing is left
`:not()` and `:has()` do not

### Places in an `{#each}`

The place of an element among the items is worked out from the item's index,
which the build names when the header names none; the class is a `class:`
directive, so the window carries no code for it
`:nth-child()`, `:first-child`, `:nth-of-type()`, `.row + .row` and
`:not(:first-child)` work this way, with elements before the list counted too
From the end (`:last-child`, `:nth-last-child()`) the build also reads the
list's length, so the list must be a name or a member of one
(`{#each rows}`, not `{#each rows.filter(...)}`)

### States

| Pseudo-class | WinUI | Elements |
|---|---|---|
| `:hover`, `:active` | `PointerEntered`, `PointerPressed` and what ends each | every element |
| `:focus`, `:focus-visible`, `:focus-within` | `GotFocus` and `LostFocus`, which bubble, and `FocusState` | every element; a control has the focus of the parts of its template (the box in a NumberBox) |
| `:disabled`, `:enabled` | `IsEnabled` | controls |
| `:checked`, `:indeterminate` | `IsChecked`, `IsOn`; `IsChecked` null or `IsIndeterminate` | toggles, a ProgressBar and a ProgressRing |
| `:read-only`, `:read-write` | `IsReadOnly`, `IsEditable`, `IsEnabled` | fields; everything else is read-only |
| `:placeholder-shown` | `PlaceholderText` with nothing typed or chosen | fields with a placeholder |
| `:open` | `IsExpanded`, `IsDropDownOpen`, `IsCalendarOpen`, `IsPaneOpen`, `IsSuggestionListOpen`, `IsOpen` | an Expander, ComboBox, CalendarDatePicker, SplitView, NavigationView, AutoSuggestBox and what opens |
| `:popover-open` | `IsOpen` | a Popup, TeachingTip, InfoBar, ToolTip |
| `:in-range`, `:out-of-range` | `Value` against `Minimum` and `Maximum`, or the form's `min` and `max` | a NumberBox (with `validationMode="Disabled"`), a field |
| `:required`, `:optional`, `:valid`, `:invalid`, `:user-valid`, `:user-invalid` | what a `Form` says of the field, and of itself | fields of `winui-svelte/forms` and the `Form` |
| `:playing`, `:paused`, `:buffering`, `:muted` | the `MediaPlayer` and its session | a MediaPlayerElement |
| `:fullscreen` | `IsFullWindow` | a MediaPlayerElement |
| `:dir(rtl)`, `:lang(en, \*-CH)` | `FlowDirection`, `Language`, inherited | every element; Svelte reads no string inside `:lang()`, so a wildcard is escaped |

Each follows an event, or the change of a dependency property, never a timer
A state none of the styled elements is ever in (`:checked` on a border) is an
error, as `unsupported-on-element`
The states from `:enabled` on, but for `:disabled` and `:checked`, are in
`winui-svelte/css/states`, a selector about another element's state in
`winui-svelte/css/has` and the parts in `winui-svelte/css/parts`: the build adds
each to a sheet that needs it

### What neither knows

An error, with the line and what to write instead:

- a place, or what is beside an element, where an `{#if}`, a component of the
  app's or a snippet stands before it, and at the root of the component (its
  neighbours are the parent's)
- an attribute or an id an expression or a spread sets
- a state or a content of a component of the app's: the class goes on an element
  inside or around it
- `:has()` over markup this file does not write, or about two elements that both
  come and go
- a state of a sibling in an `{#each}` whose items are not in an element of their
  own: which of them belong together is not known
- `:global()` beside a combinator
- in a stylesheet file, everything the markup answers

`@scope (.card) to (.limit) { ... }` is written out in place: `:scope` and `&`
are the root, other selectors are under it, and an element at or under the limit
is left out
The root and the limit are selectors; `@scope` holds style rules only

Every pseudo-class and pseudo-element with no WinUI meaning has its reason in
`translate/unsupported/selector-reasons.ts`

## Length units

WinUI measures in device-independent pixels, so the CSS writes what WinUI
understands and nothing is converted
Only the native units are CSS here: px, deg, s, ms, fr, auto and unitless
numbers
Any other unit is a compile error from both the compiler and stylelint
One table (`src/css/parse/math/units.ts`) holds the verdict per unit, and the parser,
the validator, the stylelint rule and the VS Code data all read it; adding a row
updates every channel

| Unit | Verdict | Why |
|---|---|---|
| `px` | native | WinUI lengths are device-independent pixels |
| `deg` | native | WinUI rotates, skews and aims gradients in degrees |
| `s`, `ms` | native | WinUI durations and delays are a TimeSpan |
| `fr` | native | a grid track of a share of the rest, a star size |
| a bare number | native | where WinUI takes a number: `opacity`, `flex` factors, `z-index`, `font-weight`, `letter-spacing` (thousandths of an em, WinUI's CharacterSpacing), `line-height` (times the font size) |
| `rem`, `em`, `ch`, `ex`, `cap`, `ic`, `lh`, `rlh`, `rch`, `rex`, `rcap`, `ric` | error | WinUI has no relative font units: write px |
| `pt`, `pc`, `in`, `cm`, `mm`, `q` | error | WinUI measures only in px: write px |
| `vw`, `vh`, `vmin`, `vmax`, `vi`, `vb` and the `sv`, `lv`, `dv` variants | error | WinUI has no viewport units: write px, or a Grid `*` track or stretch alignment |
| `cqw`, `cqh`, `cqi`, `cqb`, `cqmin`, `cqmax` | error | WinUI has no container units: write px, or a Grid `*` track or stretch alignment |
| `rad`, `grad`, `turn` | error | WinUI angles are degrees: write deg |
| `dppx`, `dpi`, `dpcm`, `x` | error | a resolution is a media feature, not a length |
| `%` beside another unit in a math function | error | WinUI has no percentage lengths: write px, a Grid `*` track, or compute it in script (`calc(10% + 10%)` is a percentage, for a gradient stop) |
| any other unit | error | not a unit WinUI knows: write px, deg, s, ms or fr |

A percentage that is not a length stays: gradient stops, color channels and
`color-mix()` weights, `transform-origin`, keyframe selectors, and
`width: 100%` (a stretching element fills)

### Number or percentage

CSS writes three values either way; the CSS layer takes one form, and
`.stylelintrc.json` sets the same one, so the editor and the build never
disagree (`src/css/parse/syntax/notation.ts` is the table; a test in
`src/css/validate/checks/notation.test.ts` runs stylelint and the compiler over the
same CSS)

| Value | Written | Rejected | stylelint rule |
|---|---|---|---|
| `opacity` and the alpha of a color | a number: `opacity: 0.5`, `rgb(0 0 0 / 0.5)` | `50%` | `alpha-value-notation: number` |
| the lightness of `lab()`, `lch()`, `oklab()`, `oklch()` | a number: `oklch(0.7 0.15 200deg)` | `70%` | `lightness-notation: number` |
| a keyframe selector | `from`, `to` or a percentage: `50%` is a share of the animation, not a length | any other word or a bare number | `keyframe-selector-notation: percentage-unless-within-keyword-only-block` |

A block that mixes `from` or `to` with percentages is valid CSS and builds;
stylelint asks for `0%` and `100%` there, so write the percentages

### Where a unit is checked

One validator reads every position, so the build, the preprocessor and
stylelint report the same code, message, line and column
A table-driven test (`src/css/validate/checks/units.test.ts`) writes every unit of
the table in every position through every channel

| Position | Build (Vite plugin) | Preprocessor | stylelint |
|---|---|---|---|
| property values, shorthands, `calc()` operands, grid tracks, gradient stops, transforms, durations and delays | yes | yes | yes |
| `@media` and `@container` conditions (a resolution such as `2dppx` is right in `(resolution: ...)`) | yes | yes | yes |
| custom property values | yes | yes | yes |
| `style="..."` attributes | yes | yes | yes (postcss-html reads them) |
| `style:name` directives | yes | yes | no: postcss-html does not read them |
| `<style>` of plain `.css` files | not part of a component | n/a | yes |
| `@keyframes` selectors | percentages are not lengths | n/a | n/a |

## Diagnostics in the editor, the linter and the build

WinUI's CSS is a dialect, the way `:global(...)` is Svelte's: some of it is not
valid CSS to an editor, and a misuse is a compile error to the build
Four channels read one validator (`src/css/validate/validate.ts`), which runs the
build's own translation and adds the explanations the tables hold, so a hand-coder
and an agent get the same message and the same position everywhere:

| Channel | How | What you see |
|---|---|---|
| Svelte language server and `svelte-check` | `winui-svelte/preprocess` in `svelte.config.js` | the declaration marked in the editor; `svelte-check` prints `file:line:column` and the message |
| Vite and the build | `winuiCss` and `winuiSvelte` | the same message with the frame of code around it and a `[winui-svelte/<code>]` suffix |
| stylelint | `winui-svelte/stylelint` | the rule `winui-svelte/no-unsupported-css`, which marks the exact range |
| VS Code's own CSS checker | `winui-svelte/vscode-css-data.json` | no false warning on `-winui-*` properties; completions and hovers say what WinUI allows |

```js
// svelte.config.js
import { winuiPreprocess } from "winui-svelte/preprocess";

export default { preprocess: [winuiPreprocess()] };
```

`winuiDiagnostics()` is that preprocessor plus the `warningFilter` for scoped
rules on component instances ([Scoped rules without false warnings](#scoped-rules-without-false-warnings))

The Svelte language server shows one error per file, the first, as a point in the
`<style>`; fix it and the next shows
stylelint and the build list them all

```json
{
  "plugins": ["winui-svelte/stylelint"],
  "rules": { "winui-svelte/no-unsupported-css": true }
}
```

The secondary option `{ "ignore": ["partial-support"] }` skips codes

```json
{
  "css.customData": ["./node_modules/winui-svelte/vscode-css-data.json"]
}
```

WebStorm reads the same data from `web-types.json` (no setting needed), so
`-winui-elevation`, `-winui-based-on` and the Windows font families of
`font-family` complete in a `<style>` and a `.css` file
Both editors also offer the keywords of every property that takes a fixed set
(`text-align`, `white-space`, `visibility`, `display` and the rest of the
keyword table), each with the WinUI value it stands for, and describe
`align-items` and `justify-content` as the build lowers them into the children
A property's hover in WinUI's own components names the CSS property that also
sets it, found by asking the translator, so `padding`, `border-radius` and
`border-width` are named as well as the single-member ones

A diagnostic is `{ code, severity, message, filename, start, end, frame, suggestion }`
with Svelte's position shape (`line` from 1, `column` from 0, `character`)
The codes: `unsupported-property`, `unsupported-selector`, `unsupported-at-rule`, `unsupported-unit`,
`unsupported-on-element`, `unsupported-grid-track`, `partial-support` (a warning)
and `invalid-css`
A rule that sets a property the element it styles lacks is `unsupported-on-element`:
`.icon { font-size: 16px }` on a `<PathIcon class="icon">` is reported at the rule as
`property font-size is not supported on <path-icon> (WinUI's PathIcon has no FontSize) (used by .icon on <path-icon> at Icon.svelte:4)`,
an error in the build and in the editor, instead of a failure when the window opens
It checks every WinUI element or imported component that statically carries the
class (a class shared by a `TextBlock` and a `PathIcon` is checked against both),
against the properties of the element and its parents; an attached property is
valid, and a class set by an expression or on a component of the app's own is
never guessed
For example, `grid-template-columns: subgrid` is reported as `subgrid has no WinUI
equivalent: give the nested grid its own grid-template-columns and grid-template-rows`

`vscode-css-data.json` is generated from the same tables by
`bun run gen:css-data`, and `bun run gen:css-data:check` (part of `bun run lint`) fails when
it is stale
These modules run in the editor and the build only; an app's window bundle never
imports them

## Cascade layers: `@layer`

`@layer base, app.cards;` orders layers, `@layer base { ... }` puts rules in one,
`@layer { ... }` in one of their own, and a layer may hold others (`app.cards`)
A later layer beats an earlier one whatever the selectors, a rule outside every
layer beats them all, a layer's own rules beat those of the layers inside it, and
`!important` turns the order around
A layer of one name is one layer in every sheet of a window, and its place is
where the first sheet to load names it: import the file that lists the layers
(`@layer reset, base, components;`) first in the app's root component, and any
other component may then add to them

## At-rules without a WinUI meaning

Each is a build error that says what to write instead

| At-rule | Why |
|---|---|
| `@page` and its margin boxes | a window has no pages: print with `PrintManager` |
| `@view-transition` | it is about going from one document to the next: name the elements with `view-transition-name` |
| `@counter-style` | WinUI draws no list markers |
| `@font-palette-values` | WinUI draws a color font in its first palette |
| `@namespace` | a component's markup has one kind of element |
| `@mixin`, `@apply`, `@contents`, `@private` | no browser has mixins yet: write the declarations in one class |

## What stays unsupported, and why

`translate/unsupported` holds the reason shown for each property no group
handles
Declarations like these fail the build with it; [SUPPORT.md](SUPPORT.md) has
every one, tried by the build itself:

| Property | Why |
|---|---|
| `position`, `top`, `left`, `right`, `bottom`, `inset` in a style attribute | they are read from a component's `<style>` block (see Position) |
| `columns` and the `column-*` family | a WinUI element has one column; a `<rich-text-block-overflow>` per column carries a text on |
| `rule`, `column-rule`, `row-rule` and their parts | a panel draws nothing in its gaps; put a 1px `<border>` between the children |
| `display: table` and the table properties, `break-*`, `page`, `widows`, `orphans` | WinUI has no table layout and a window no pages |
| `vertical-align`, `zoom`, `resize`, `reading-flow`, `margin-trim`, `contain-intrinsic-size` | each message says what to write instead |
| `filter`, `backdrop-filter`, `mix-blend-mode`, `mask`, `mask-image` in a style attribute | they are read from a component's `<style>` block, which opts the window into `winui-svelte/css/filter` (see Filters, blends and masks); a `url()` filter has no counterpart |
| `clip-path: url(#id)`, `mask: url(#id)`, `clip-rule`, `mask-type`, `stop-*`, `flood-*`, `lighting-color`, `marker-*` | they belong to SVG elements WinUI has none of; each message names the CSS that does the same, or the shape to draw |
| `mask-border`, `border-image: url()` | no brush slices an image: layers of `mask-image`, or an `<image>` with `nineGrid` |
| `border-shape`, `isolation`, `paint-order`, `shape-rendering`, `object-view-box` | a border runs along the box, a blend mode reads all that is behind the element, a stroke is over its fill, and an edge is always smooth |
| `pointer-events: fill`, `stroke` and `visible` | a WinUI shape is hit where it is painted, and a `transparent` fill counts as painted |
| `vector-effect: non-scaling-stroke`, `dynamic-range-limit: no-limit`, `color-interpolation: linearRGB` | a transform scales a stroke, elements are drawn in the standard range, and brushes blend in sRGB |
| `view-transition-class`, `view-transition-scope` | a connected animation flies a picture no rule can match, and a view transition is of the whole window (see View transitions) |
| `will-change`, `overlay` | WinUI composes every element on the graphics card already, and keeps a flyout on top until it has closed |
| `scrollbar-gutter`, `scrollbar-width: thin`, `touch-action: pan-x`... | the scroll bars lie over the content and have one width, and a touch belongs to the scroll viewer or to the element (see Scrolling) |
| `scroll-marker-group`, `scroll-target-group`, `interest-delay*` | write a `<pips-pager>` or a `<selector-bar>`; a tooltip's delay is WinUI's |
| `animation-trigger`, `timeline-trigger*`, `trigger-scope` | an animation starts when its rule applies: `animation-timeline: view()` runs it by the scroll position |
| `animation` without its module | see Animations |
| `animation-timeline` on a width, a color or a keyword, `animation-timing-function` other than `linear` on a scroll-linked animation | Composition drives opacity, translate, scale and rotate from a scroll position, straight (see Scroll-driven animation) |
| `text-transform` | the text an element shows is written through the change, in a `<text-block>`, a `<run>`, a button's content and the text of an inline element: the tree keeps the text as written, and the control reports the changed one (`none` is no change; an inherited transform is not: write it on the element that holds the text) |
| `user-select`, `line-clamp` (`-webkit-line-clamp`) | `IsTextSelectionEnabled`, `MaxLines` (with `Wrap` and an ellipsis, which `text-wrap` and `text-overflow` override) |
| `background-attachment: fixed` and `local`, `background-clip: border-area` | no brush stays with the window or moves with a ScrollViewer, and a border has a brush of its own (`border-image`) |
| `caret-color`, `caret-shape` | WinUI draws the caret itself, in the color of the text, and has no brush for it |
| `content`, `quotes`, `counter-*`, `list-style` | WinUI generates no content and marks no lists: write the marker as text beside the item, with the index of its `{#each}` |
| `text-wrap: balance` and `pretty`, `text-align-last`, `word-spacing`, `line-break`, `tab-size` | WinUI fills each line before the next, by the rules of the text's language, with one alignment and one width of space |
| `hyphens` | WinUI hyphenates nothing: a word breaks at a soft hyphen (U+00AD) with no hyphen drawn |
| `text-decoration: overline`, and a color, style or thickness of a line | WinUI draws a line under or through a text as its font says: put the text in a `<border>` with a border on one side |
| several shadows in `text-shadow`, `-webkit-text-stroke`, `text-emphasis`, `initial-letter`, `ruby-*` | WinUI's text has none of them; each message says what to build it from |
| `writing-mode`, `text-orientation` | WinUI lays text out in rows: turn the element with `rotate: 90deg` |
| `font-synthesis: none`, `font-palette`, `font-size-adjust`, `font-language-override` | WinUI chooses the glyphs of a font by itself; the message names the prop that has a say where there is one |
| `appearance: none` | a control draws itself from its template: override the resources it reads, or build the look from a `<border>` |
| `font-variation-settings` | WinUI has no API for a variable font's axes (see Typography) |
| `box-shadow` with a WinUI resource as its color, under `-winui-shadow: composition` | a theme resource is not read when the sheet is built (see Composition shadows) |
| `float` | WinUI flows nothing around an element: use a grid or a stack panel |
| the container properties in an `@media`, in a stylesheet that is not a component, or on a container that is a component | the build lowers them against the component's markup; elsewhere the message says where they work |
