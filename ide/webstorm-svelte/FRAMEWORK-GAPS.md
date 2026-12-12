# Framework gaps found while migrating the WebStorm plugin

What `ide/webstorm-svelte` needed from `intellij-svelte` and did not find,
ordered by how much DX or capability it cost
Each entry: what was needed, the API wished for, the workaround used
Checked against `intellij-svelte` `main` (84e9ba7 and the two commits on it)

## How the framework is consumed

- `package.json` of this folder has `"intellij-svelte": "link:../../../intellij-svelte"`
  (a pnpm `link:` to a sibling checkout, used from its built `dist`)
- Until that checkout is at `main` or later, the plugin does not type check or build against it
- The lockfile therefore holds a path outside the repository; this must become an npm or git dependency before CI can
  install it
- Wished for: a published `intellij-svelte` (or a `file:` tarball) so a clone installs with no sibling checkout

## 1 Completion cost

Closed: `sortText` in 1f3a1b92, a glyph sent as a code point in a32372a8; used in 28c11c57 (still to check in a real IDE)

Cost: latency risk (needs a real-IDE check)

- A glyph completion answers about 1,700 items, each with its own SVG icon (about 400 bytes): roughly 700 KB of JSON per
  ask, and the host asks on every keystroke inside the value
- Shared images (`imageId`) do not help, since every glyph has its own picture
- Wished: `sortText`, and a way to send one icon-font glyph as a code point instead of an SVG per row
- Workaround: none; the icon is the point of the provider

## 2 Pictures: glyph and raster as first-class images

Closed: `{ glyph }`, `{ text, fontFamily }` and `{ dataUri }` images in a32372a8; used in 28c11c57 (still to check in a real IDE)

Cost: DX and an unverified rendering path

- `image` is `{ svg }` or `{ png }`; a glyph of the icon font has to be an SVG `<text>` with the font family, and a
  JPEG, GIF, WebP or BMP has to be wrapped in an SVG with an `<image href="data:...">`
  (`src/language/picture-image.ts`)
- `readImage` redraws a JPEG or GIF as `{ png }`, but not a WebP or BMP, nor on a background color, so the wrapper stays
- Wished: `{ glyph: { fontFamily, codePoint, color? } }`, `{ dataUri }` for any raster format the JVM decodes, and a
  `{ text, fontFamily }` image for labels (the contrast ratio and the `@media` answer are text drawn into the line)
- Workaround: SVG text and wrapped rasters; the first thing to check in a real IDE

## 3 The framework's web globals clash with a library's own

Closed: e693fadd (the globals merge with another declaration)

Cost: the repository's root type check

- The root `tsconfig.json` includes this plugin, so the framework's ambient `getBattery`, `getScreenDetails`,
  `showOpenFilePicker` and `showDirectoryPicker` meet the same declarations of `winui-svelte`'s `src/web-apis`:
  4 `Duplicate identifier` errors in `tsrs --noEmit` at the root; `tsrs -p ide/webstorm-svelte/tsconfig.json` passes
- Wished: framework globals that merge with another declaration of the same member
- Workaround: none here; leaving this folder out of the root `include` would settle it

## 4 Smaller things

Closed: `searchableKeywords` and `hasApplyButton` in 9e02e695, used in 5fb7484f; `filePatterns` with a leading bang in 46e8b935
The entries below that are not in those commits are still open

- `defineSettingsPage` takes no `searchableKeywords`, so the page is found only by its title
- Settings page: a page cannot say it needs the Apply button (saves as you type, as designed)
- `filePatterns` are globs on the name only; `*.{svelte,ts,js}` also matches `*.d.ts` and `*.svelte.ts` (the picture
  providers cope: a `.ts` file gets only its object keys)
- The plugin id is `dev.winui.svelte.next` and its notification group the same; the Kotlin plugin and this one both
  declare inspection `WinuiPropCssCounterpart` and the same shortcuts, so only one can be enabled at a time
- `plugin.xml` has no `depends` on the Svelte plugin; none is needed (the providers read text), but a user without the
  Svelte plugin gets providers on a file that has no Svelte language, which is the behaviour wanted here

## Not yet verified in a running IDE

- Renaming a link target (`canRename`) rewrites the link, whose target takes the selector's dot so the IDE resolves it
  to the CSS class
- A references provider with `isCssUsage` counts a component class name as a use of its CSS rule
- Member completion: `enrich` decorates the IDE's own `FluentGlyph.` and `SystemFont.` rows (no second row); needs the host with protocol 36

## Parity with the Kotlin plugin (`ide/webstorm`)

Kotlin feature, then its TS entrypoint, then the state
"Live" means seen in a running WebStorm; only hover and quick doc have been (`dev.winui.svelte.next`)

| Kotlin | TS entrypoints | Live | Known gap |
|---|---|---|---|
| color: swatch inlay, popup | `spots.*`, `css-value-pictures.*` | no | none |
| component: class references, rename, usages | `component-classes.references`, `component-classes.completion`, `components.surround` | no | needs host protocol 36 (see above) |
| convert: whole file, selection, Alt+Enter | `convert-file.action`, `convert-selection.action`, `css-counterpart.diagnostics` | no | none |
| font: family completion in its own face | `css-values.completion`, `css-custom-values.completion` | no | none (text image, gap 2 closed) |
| glyph: completion, popup, inlay | `symbols.hover`, member completion | hover only | closed gaps 1 and 2; the 700 KB per ask is not measured in an IDE |
| picture: inlay, popup, missing warning | `pictures.*`, `cursor-files.*`, `css-value-pictures.*`, `missing-picture.diagnostics` | no | closed gap 2; WebP and BMP drawing not checked in an IDE |
| preview: gradient, easing, contrast, `@media`, box model | `css-previews.hover`, `css-previews.inlays`, `css-value-functions.completion` | hover only | none (text image, gap 2 closed) |
| resource: completion with swatch, light and dark value | `resources.completion`, `resources.hover` | no | none |
| settings page | `winui.settings.svelte` | no | none (gap 4 closed) |

## What still needs `intellij-svelte`

- A published release in place of the `link:` dependency; none exists yet (`npm view intellij-svelte` is a 404)

## Live check for Avi (about ten minutes)

Open a project that depends on `winui-svelte`, with the plugin running (`dev.winui.svelte.next`), create `Check.svelte` with the text below and go down the list
Each line says what to see; note the line that fails and which kind it is

```svelte
<script lang="ts">
  import { Border, FontIcon, StackPanel, TextBlock } from "winui-svelte/components";
</script>

<StackPanel orientation="Horizontal" margin="8,4">
  <FontIcon glyph="GripperBarHorizontal" />
  <Border background="#0af" cornerRadius="4" padding="12" horizontalAlignment="Right" verticalAlignment="Stretch" />
  <TextBlock fontFamily="Segoe UI" fontWeight="Bold" fontStyle="Italic" textAlignment="Center" />
</StackPanel>

<style>
  .a {
    background-image: linear-gradient(red, blue);
    font-family: "Cascadia Code";
  }
</style>
```

| Where | Expect |
|---|---|
| `glyph="GripperBarHorizontal"` | the icon as an inlay before the name; hover shows a larger icon with its name and code point |
| inside the quotes of `glyph=""`, then Ctrl+Space | about 1,700 rows, each with its icon; note the delay |
| `FluentGlyph.` in a script | the same rows, no second row beside the IDE's own |
| `background="#0af"` | a swatch of that color |
| `fontFamily="Segoe UI"` and `font-family: "Cascadia Code"` | the sample "Aa" in that face; the font completion lists installed fonts in their own face |
| `margin="8,4"` and `padding="12"` | a box with the inner box inset by the thickness |
| `cornerRadius="4"` | a rounded corner |
| `horizontalAlignment="Right"`, `verticalAlignment="Stretch"`, `orientation="Horizontal"`, `textAlignment="Center"` | a picture of each; hover enlarges it; Ctrl+Space inside the quotes lists the words, each with its picture |
| `fontWeight="Bold"`, `fontStyle="Italic"` | "Aa" bold and slanted (if plain, the SVG renderer ignores them: needs the framework's text image) |
| `linear-gradient(red, blue)` | a bar beside the gradient; hover shows what it becomes in WinUI |
| a `TrayMenuItem` with `icon="./icon.png"` | the picture beside the path; hover shows name, pixel size and file size |
| a prop with a CSS counterpart, such as `width="100"`, then Alt+Enter | the intention to move it into the style block |
| Settings, Editor, winui-svelte | the page opens; search for "glyph" finds it; changing a box enables Apply and does nothing until it is pressed |

Anything in the list that shows nothing is the thing to tell me, with its line
