# Styling

## Styling with CSS

`<style>` blocks are translated at build time into WinUI `Style`s and applied
by class, so a card is `class="card"` and a rule, as on the web
Layout
properties map onto WinUI's panels
A declaration with no WinUI meaning is a
build error with its file and line; nothing is silently ignored
The CSS engine is bundled only by an app that styles something: the compiler turns it on in each component whose file writes `class`, `style` or a `<style>` block
A class or style that reaches an element only through a spread (`{...attributes}`) from a file that never writes either word stops with an error naming the element; write `class` or `style` in that file, or call `enableElementStyling()` from `winui-svelte/element-styling` once at startup

[`src/css/API.md`](https://github.com/avi12/winui-svelte/blob/main/src/css/API.md) is the interface; what maps is in the table below:

<details>
<summary>What maps to what</summary>

| CSS | WinUI |
| --- | --- |
| `margin`, `padding`, `border-width`, `border-color`, `border-radius` | `Margin`, `Padding`, `BorderThickness`, `BorderBrush`, `CornerRadius` |
| `color`, `background-color`, `opacity` | `Foreground`, `Background`, `Opacity` |
| `fill`, `stroke`, `stroke-width`, `stroke-dasharray`, `stroke-dashoffset`, `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit`, `rx`, `ry`, `fill-rule` | a shape's `Fill`, `Stroke`, `StrokeThickness`, `StrokeDashArray`, `StrokeDashOffset`, `StrokeStartLineCap` and `StrokeEndLineCap`, `StrokeLineJoin`, `StrokeMiterLimit`, `RadiusX`, `RadiusY`, `FillRule` |
| `background-image` or `background` with `linear-gradient()` or `radial-gradient()` | a `LinearGradientBrush` or `RadialGradientBrush` Background (a sheet that uses one carries the parser; one that does not, does not) |
| `width`, `height`, `min-*`, `max-*` | `Width`, `Height`, `MinWidth`... |
| `font-size`, `font-weight`, `font-family`, `font-style`, `line-height`, `letter-spacing`, `text-align`, `text-wrap`, `text-overflow`, `text-decoration` | the `TextBlock` and `Control` font and text properties |
| `font-variant-*`, `font-kerning`, `font-feature-settings`, `font: var(--type-body)` | the `Typography` attached properties of a TextBlock (small caps, numerals, ligatures, stylistic sets), and a step of WinUI's type ramp as the font size resource and weight of its style (`font-variation-settings` has no WinUI counterpart; see [`src/css/API.md`](https://github.com/avi12/winui-svelte/blob/main/src/css/API.md#typography-opentype-features-and-the-type-ramp)) |
| `font-stretch`, `direction`, `background-clip`, `tab-index` | `FontStretch` (`ultra-condensed` to `ultra-expanded`), `FlowDirection` (`ltr`, `rtl`), `BackgroundSizing` (`border-box` is `OuterBorderEdge`, `padding-box` is `InnerBorderEdge`), `TabIndex` (a negative value sets `IsTabStop` to false) |
| `gap`, `row-gap`, `column-gap` | `Spacing` (a stack), `RowSpacing` and `ColumnSpacing` (a grid) |
| `flex-direction`, `display: flex` on a stack, `align-self`, `justify-self` | `Orientation`, `VerticalAlignment`, `HorizontalAlignment` |
| `grid-template-columns`, `grid-template-rows` (`fr`, `px`, `auto`, `minmax()`, `fit-content()`, `repeat(n, ...)`), `grid-column`, `grid-row` (a child past the defined tracks gets implicit `auto` ones) | `ColumnDefinitions`, `RowDefinitions`, `Grid.Column`... |
| `display: none`, `visibility`, `pointer-events`, `z-index`, `overflow` | `Visibility`, `IsHitTestVisible`, `Canvas.ZIndex`, the scroll bar visibilities |
| `outline`, `outline-offset` | the focus visual: `FocusVisualPrimaryBrush`, `FocusVisualPrimaryThickness`, `FocusVisualMargin` |
| `animation`, `@keyframes` | `Storyboard`s of key frames (opacity, size, colors, translate, scale, rotate, transform, and every keyword property such as `font-style` or `text-align`, which steps at the middle of an interval; `display` and `visibility` hold the visible value instead: a hide lands at the end of the animation and a show at its start), begun with the class |
| `animation-timeline` (`scroll()`, `view()`, a name), `animation-range`, `scroll-timeline`, `view-timeline` | an `ExpressionAnimation` over the scroll viewer's manipulation property set that drives opacity, translate, scale and rotate on the compositor, so a header that collapses or a parallax runs while the UI thread is idle |
| `position: sticky` with `top`, `right`, `bottom`, `left` | an `ExpressionAnimation` over the scroll viewer's manipulation property set that holds the element within its parent, on the compositor ([`src/css/API.md`](https://github.com/avi12/winui-svelte/blob/main/src/css/API.md#position-sticky)) |
| `box-shadow`, `aspect-ratio`, `user-select`, `object-fit`, `line-clamp`, `word-break` | a `ThemeShadow` of the blur's depth, a Height that follows the Width, `IsTextSelectionEnabled`, `Stretch`, `MaxLines`, `TextWrapping` |
| `-winui-elevation` | a `ThemeShadow` lifted by its depth |
| `-winui-shadow: composition`, `-winui-shadow-receiver`, `-winui-shadow-cast-on` | `box-shadow` drawn by a Composition `DropShadow` that keeps its colour, offset, blur and spread, and the Receivers of a `ThemeShadow` named by a group |
| `filter`, `backdrop-filter`, `mix-blend-mode`, `mask-image` | an effect graph of Win2D effects (Gaussian blur, colour matrix, blend, alpha mask) that the element's Composition visual is drawn through; `backdrop-filter` samples a real backdrop brush |
| `clip-path`: `inset()` (with `round`), `circle()`, `ellipse()`, `polygon()`, `path()` | a `CompositionGeometricClip` on the element's visual |
| `translate`, `scale`, `rotate`, `transform-origin`, `transition`; `transform` (translate, scale, rotate, skew, matrix) | the UIElement transforms, their pivot (`CenterPoint`, 50% 50% as in CSS) and their implicit transitions; `transition` also runs a Storyboard for `width`, `height`, `min-` and `max-` sizes, `font-size`, `color` and `border-color` between values written out (to glide a size to `auto`, or one set inline or by the content, see [Gliding a height or width](#gliding-a-height-or-width)), and `allow-discrete` steps any keyword property: `display 200ms allow-discrete` keeps a hidden element shown until the transition ends, `text-align 200ms allow-discrete` changes it at the middle |
| `var(--card-background-fill-color-default)` | `{ThemeResource CardBackgroundFillColorDefault}`: WinUI's own resources, so light and dark follow Windows |
| `--name: value` on `:root`, or on a class | an app-wide resource, or one only the elements with that class (and their templates) see: `.danger { --button-background-pointer-over: red }` |
| `.class`, `type`, `:hover`, `:focus`, `:active`, `:root`, `:where()` | class and type matching, the control's events (a Button's `:hover`, `:active` and `:disabled` brushes as the visual states of its template, see [`src/css/API.md`](https://github.com/avi12/winui-svelte/blob/main/src/css/API.md#pseudo-classes-on-a-templated-control-visual-states)), custom properties |

</details>

A length is written in the units WinUI has: px, and deg, s, ms, fr, auto and
unitless numbers where a property takes them; `padding: 8px`, `gap: 8px`,
`font-size: 20px`
Any other unit (`rem`, `em`, `pt`, `vw`, `cqw`, a percentage length and so on)
is a compile error from both the compiler and stylelint, with the message
saying what to write
A class that sets a property its element lacks (`font-size` on a `PathIcon`)
is an error too, in the build and the editor, at the rule and naming the element
that uses it, instead of a failure when the window opens
The table of every unit is in [`src/css/API.md`](https://github.com/avi12/winui-svelte/blob/main/src/css/API.md#length-units)

### Gliding a height or width

A `transition` on `height` or `width` alone runs only between px values the
rules write
Add `interpolate-size: allow-keywords`, as on the web, and the element glides
whenever its laid-out size changes, whatever changed it:

- a rule that switches between a length and `auto` (`height: 0` and `auto`)
- a size written inline (`style:height={`${barHeight}px`}`, a bar that follows
  its data)
- content that grows or shrinks (a row that comes or goes inside it)

```css
.panel {
  height: auto;
  interpolate-size: allow-keywords;
  transition: height 260ms cubic-bezier(0.16, 1, 0.3, 1);

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}

.closed {
  height: 0;
}
```

The first frame already shows the old size, so nothing jumps before the glide,
and at its end the size is the rules' again
`SettingsExpander` (`winui-svelte/settings`) opens and closes this way
Without `interpolate-size`, a size transition the rules cannot animate warns
and says to add it

### Fonts

A font file of the app is used by its family name: an `@font-face` whose `src`
is a `url()` of the file, then the family in `font-family`

```svelte
<style>
  @font-face {
    font-family: "Material Symbols Rounded";
    src: url("./fonts/MaterialSymbolsRounded.ttf");
  }

  .icon {
    font-family: "Material Symbols Rounded";
  }
</style>
```

- The family must be the name written inside the font file; WinUI finds the
  file by that name, and a different name falls back to the default font
  without an error
- A relative `url()` is relative to the stylesheet; in a built app the sheet is
  part of the bundle, so the file is also looked for by its name beside the
  bundle (copy the fonts there); a file that is not found is an error naming the
  places looked
- Only `font-family` and `src` mean something: WinUI takes the weight, style and
  width from the font file itself, so `font-weight`, `font-style`,
  `font-stretch` and `unicode-range` are a warning; the first `url()` of `src`
  is used, and a web address is an error (a font is a file next to the app)
- One file per family name; registering a name again replaces its file
- It works in a plain Node process, the case that is tested (a packaged app is
  not): the file is handed to WinUI as `ms-appx:///` and its absolute path, with
  the family name after a `#`; nothing is installed on the machine
- The same from code: `registerFont({ family, source })` from
  `winui-svelte/css`, or the web `FontFace` and `document.fonts.add(face)` once
  `installFontFaces()` from `winui-svelte/web-apis/fonts` has run; a family
  added later is used by the controls created after it

### Scoping

A rule in a component's `<style>` reaches only the elements and the component
instances that component writes, as in Svelte: `.title` styles `<TextBlock
class="title">` in that file, and a `.title` in another component does not
collide with it
No `:global` is needed for that
The scope is added at build time (the scope class is part of the `class` value
the instance receives), so the window pays nothing for it at run time
`:global(.x)` and `:global { }` escape the scope, as in Svelte
A class given to a `*Style` prop reaches the rules of the component that
writes the prop (see Templates, styles and resources below)
A class the parent scopes does not reach the elements inside a child component;
a child that takes a `class` prop and puts it on its own root element receives
the scope class with the value (an array or an object works, as `clsx` does)

The editor and `svelte-check` run Svelte's plain compiler, which cannot see a
component instance and warns `css_unused_selector` for `.title`
`winuiSvelte()` already tells the editor otherwise; a project with no Vite
config (or one that does not use the plugin) puts the same two hooks in
`svelte.config.js`:

```js
import { winuiDiagnostics } from "winui-svelte/preprocess";

const winui = winuiDiagnostics();

export default {
  preprocess: [winui.preprocess],
  compilerOptions: {
    warningFilter: winui.warningFilter
  }
};
```

A rule that matches no element and no instance still warns

Style in CSS, as in the web: a class on the instance (`<Border class="card">`)
and a rule in the scoped `<style>`
A prop and a rule that set the same WinUI property both work, and the prop
wins: `<TextBlock isTextSelectionEnabled={false}>` stays false under
`user-select: text`, and a rule fills in where the prop is absent
(`padding`, `gap` and `font-size` the same)
This is the reverse of the web's presentation attributes, on purpose: the prop
is the direct, local value
An animation still overrides a local value while it runs, as on the web

`style:` and `class:` directives work on component instances too
`<TextBlock style:padding="{padding}px" class:active={isActive}>` is rewritten
at build time into a `style` string and a `class` array that stay reactive;
`null`, `undefined` and `false` leave a declaration out
As they are CSS, an explicit prop wins over them as well


## Templates, styles and resources

<details>
<summary>Templates, <code>*Style</code> props, resources and <code>goToState</code></summary>

Props typed with a WinUI template take XAML text, so a control is restyled
without leaving Svelte; a `*Style` prop takes the CSS classes whose rules make
its Style; `resources` takes a record of theme keys
WinUI's own objects are
accepted too, and `xamlOf` loads text once for several props

```svelte
<script lang="ts">
  import { Button, ComboBox, goToState } from "winui-svelte/components";
</script>

<Button
  template="<ControlTemplate TargetType='Button'><Border Background='Teal'>
    <ContentPresenter/></Border></ControlTemplate>"
  resources={{ "--button-background-pointer-over": "#c42b1c", "--button-padding": 12 }}>
  Save
</Button>

<ComboBox itemContainerStyle="row" headerTemplate="<DataTemplate>
  <TextBlock Text='{Binding}'/></DataTemplate>" />

<style>
  .row { padding: 8px; background-color: #123456 }
</style>
```

`itemContainerStyle="row"` names a class and no element of the component;
the build adds the component's scope class to the value (text, an expression
or a conditional), so `.row` in the same `<style>` styles it, scoped, and a
`.row` in another component does not collide with it; `:global(.row)` works too
A root element without `xmlns` gets WinUI's, and the wrong
root for the prop (a `DataTemplate` for `template`) is an error that names both
A key of `resources` is a custom property's name, as in a stylesheet, or the
resource's own (`ButtonBackground`); a color or length keeps the kind its key
has in WinUI (`ButtonBackground` is a brush, `ButtonPadding` a thickness)
`goToState({ control, name })` enters a state the control's template defines
[API.md](https://github.com/avi12/winui-svelte/blob/main/API.md) has the rest: what each `*Style` prop styles, `xamlOf`, and
what is not covered

</details>


## Transitions

<details>
<summary>Svelte's transitions on raw elements</summary>

Svelte's own `transition:`, `in:`, `out:` and `animate:` work on the raw
elements of a component (`<border>`, `<text-block>`), with the functions of
`svelte/transition` (`fade`, `fly`, `slide`, `scale`, `draw`, `crossfade`;
`blur` blurs the element for real), `svelte/animate` (`flip`) and `svelte/motion`
(`Tween`, `Spring`):

```svelte
<script lang="ts">
  import { fly } from "svelte/transition";
</script>

{#if isShown}
  <border class="card" transition:fly={{ y: 40, duration: 300 }}>
    <text-block>Hello</text-block>
  </border>
{/if}

<style>
  .card {
    padding: 16px;
  }
</style>
```

The Vite plugin turns the support on in each component that uses a directive or
imports one of those modules; an app that uses none does not bundle any of it
`onintrostart`, `onintroend`, `onoutrostart` and `onoutroend` work on any
element, `|local` and `|global` as in Svelte, and `mountControl({ component,
props, intro: false })` keeps the global `in:` and `transition:` directives
from playing on the first render (they play by default, as in Svelte)
The animation moves the control's `Opacity`, `Translation`, `Scale`,
`Rotation`, size, margin, padding, border and a shape's stroke dashes
See
[API.md](https://github.com/avi12/winui-svelte/blob/main/API.md) for the details and what WinUI cannot do

A card whose content grows or shrinks glides to its new height with
`@attach glideHeight()` (WinUI cannot animate `Height="Auto"`; this is a
`ResizeObserver` plus `element.animate({ height })` in one attachment, and
needs `enableElementAnimation()` once)

</details>


## Wrapping chips

<details>
<summary>A row that wraps onto further lines</summary>

`flex-wrap: wrap` works on a `<canvas>`; elsewhere a `RichTextBlock` wraps its inline children like
words, and an `InlineUIContainer` makes a chip one of them, so chips of any width
wrap (`VariableSizedWrapGrid` wraps too, with one cell size for all):

```svelte
<RichTextBlock>
  <Paragraph>
    {#each links as link (link.href)}
      <InlineUIContainer>
        <HyperlinkButton navigateUri={link.href}>{link.label}</HyperlinkButton>
      </InlineUIContainer>
    {/each}
  </Paragraph>
</RichTextBlock>
```

See
[API.md](https://github.com/avi12/winui-svelte/blob/main/API.md) for the measured comparison

</details>
