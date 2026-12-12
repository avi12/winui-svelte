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

Cost: latency risk (needs a real-IDE check)

- A glyph completion answers about 1,700 items, each with its own SVG icon (about 400 bytes): roughly 700 KB of JSON per
  ask, and the host asks on every keystroke inside the value
- Shared images (`imageId`) do not help, since every glyph has its own picture
- Wished: `sortText`, and a way to send one icon-font glyph as a code point instead of an SVG per row
- Workaround: none; the icon is the point of the provider

## 2 Pictures: glyph and raster as first-class images

Cost: DX and an unverified rendering path

- `image` is `{ svg }` or `{ png }`; a glyph of the icon font has to be an SVG `<text>` with the font family, and a
  JPEG, GIF, WebP or BMP has to be wrapped in an SVG with an `<image href="data:...">`
  (`src/language/picture-image.ts`)
- `readImage` redraws a JPEG or GIF as `{ png }`, but not a WebP or BMP, nor on a background color, so the wrapper stays
- Wished: `{ glyph: { fontFamily, codePoint, color? } }`, `{ dataUri }` for any raster format the JVM decodes, and a
  `{ text, fontFamily }` image for labels (the contrast ratio and the `@media` answer are text drawn into the line)
- Workaround: SVG text and wrapped rasters; the first thing to check in a real IDE

## 3 The framework's web globals clash with a library's own

Cost: the repository's root type check

- The root `tsconfig.json` includes this plugin, so the framework's ambient `getBattery`, `getScreenDetails`,
  `showOpenFilePicker` and `showDirectoryPicker` meet the same declarations of `winui-svelte`'s `src/web-apis`:
  4 `Duplicate identifier` errors in `tsrs --noEmit` at the root; `tsrs -p ide/webstorm-svelte/tsconfig.json` passes
- Wished: framework globals that merge with another declaration of the same member
- Workaround: none here; leaving this folder out of the root `include` would settle it

## 4 Smaller things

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
