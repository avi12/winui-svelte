# Size and limitations

## Size

An app with one `Button` bundles to under the byte budget of the bundle test
(`scripts/pack/bundle/treeshake.test.ts`, the one place the number lives; it is
lowered as the package shrinks and never raised, and `bun run test` fails when the
bundle grows past it), because the package is tree-shakeable: a consumer that
imports `Button` does not bundle `NavigationView`


## Limitations

Stated plainly, so nobody finds them by surprise:

<details>
<summary>Every known gap</summary>

- **Windows only**, and only Windows 10 1809 and newer
  Importing an entry
  point that loads WinRT on another system fails with dynwinrt's "Cannot find
  native binding" error, and `initWindowsAppSdk` throws a plain error naming
  the supported platforms; no entry point does work when imported
  The
  Windows App SDK runtime must be installed; the package does not install it
- **A window nobody sees is `<Window isParked>`, not `isHidden`.** A hidden
  window is a hidden page: Chromium throttles its timers and audio
  `isParked` shows the window left of the virtual screen as a tool window that
  is never activated, so its page runs at full speed; the position is chosen
  when the window opens, so a display layout change later is not followed
- **Drag and drop has gaps WinUI leaves.** The `drag` event on a source is
  emulated by a 50 ms timer that reads the cursor (WinUI has none), `setDragImage`
  takes an `ImageBitmap`, a canvas, a picture file or a picture's URI, not an
  element (anything it cannot turn into a picture leaves WinUI's own preview of
  the data), `relatedTarget` names only
  drop targets, never a plain element, and a component takes the web names only through the
  `dropzone` and `draggable` attachments (a raw element takes them after
  `enableDragEvents()`)
  The share pane needs a package identity, so `share` throws
  `ShareUnavailableError` from a plain Node.js or Electron process, and the
  clipboard and launcher calls run on the UI thread

- **A conic gradient on `Canvas2D` is a bitmap.** Its edges are soft by a
  pixel or more on a large canvas, and each new set of stops costs 30 to 70 ms,
  so do not animate the stops (animate the angle)
- **Blend modes on `Canvas2D` are not free.** `multiply`, `screen` and the
  other blend modes cost about 0.7 ms per shape and a second surface of the
  canvas's size; thousands of blended shapes a frame will not keep up
- **No `WriteableBitmap` component.** A `WriteableBitmap` takes its size when it
  is made, so `writeableBitmapOf({ width, height, pixels })` from
  `winui-svelte/media` makes one from RGBA bytes
- **The tray icon hears the mouse by polling.** WinUI has no tray API, and
  dynwinrt cannot make a JavaScript function a native window procedure, so
  `winui-svelte/tray` gives the icon's owner window a few bytes of machine code
  as its procedure (x64) and reads what the shell sent it
  Clicks, double clicks, middle clicks and right clicks (with their position)
  are also read from the pointer and the buttons every 30 ms
  Keyboard activation (Enter, the context-menu key, Shift+F10), touch and pen
  work on x64, and so do clicks on a balloon; on arm64 neither the keyboard
  nor a balloon can be heard
  The `menu` snippet opens its
  flyout from a one-pixel window made on the right click
  A Tauri or Electron
  host that already has a tray should keep using it
- **Direct3D is a small subset.** `winui-svelte/direct3d` draws with HLSL
  shader model 5 pipelines, vertex attributes of floats and one uniform buffer;
  it has no textures, depth buffer, compute shaders or WGSL, and a lost device
  needs a new context
- **Native callbacks take integers and pointers.** `winui-svelte/native-callback`
  has no floating point parameters; a call from another thread cannot wait for
  JavaScript, so it gets the fallback result at once
- **A XAML island is a child window.** `winui-svelte/island` cannot draw the
  host's own content over it, and Tab out of it is the host's to arrange
- **Base and thin acrylic are controller backdrops.** `acrylicBase` and
  `acrylicThin` put WinUI's `DesktopAcrylicController` behind the window, so
  `window.systemBackdrop` reads null for them (the controller holds the
  material)
- **Transparent windows are a composition brush and a window frame.**
  `backdrop="transparent"` puts a fully clear brush behind the content, since
  the Windows App SDK's `TransparentTintBackdrop` is in no runtime from 2.3 to
  2.6.5 and not in the metadata restored, and makes the whole window the window
  manager's frame with square corners, which is what makes the clear pixels
  show the desktop; `window.systemBackdrop` reads null for it, and the window
  wants `isBorderless`
- **Svelte is held to the releases checked.** The package reads a few spots of
  Svelte's runtime with edits, so the peer range is the span of releases the
  matrix (`bun run check:svelte-matrix`) runs the tests against, and it widens
  only after a release passes; 5.51.0 and older do not match an anchor
- **Write an attribute on a raw element in kebab case** (`corner-radius="4"`)
  Svelte's compiler lowercases the names of static attributes, so
  `cornerRadius="4"` reaches the element as `cornerradius`
- **`bind:` works on components, not on raw elements.**
  `<ToggleSwitch bind:isOn>` is supported; `<toggle-switch bind:is-on>` is not
  Use the component, or
  `{@attach control(...)}` and subscribe to the control's event yourself
- **A property whose name starts with "on"** (`ToggleSwitch.OnContent`) is a
  prop on components, but on a raw element Svelte takes the attribute for an
  event: write it as `On-content="On"` or `on-content={() => "On"}`
- **`:hover`, `:active` and `:disabled` reach a templated control as visual
  states for a Button, not for every control.** On a `button`,
  `repeat-button`, `hyperlink-button` and `drop-down-button` a rule's
  `background-color`, `background-image`, `color` and `border-color` become
  the `PointerOver`, `Pressed` and `Disabled` states of its template, so
  `:active` works where the control handles the pointer itself
  Any other control, any other property, `:checked` and a Button's `:focus`
  stay a Style when the control reports the event, which WinUI's template
  states take over from while they are active; override the control's theme
  resources there ([`src/css/API.md`](https://github.com/avi12/winui-svelte/blob/main/src/css/API.md#pseudo-classes-on-a-templated-control-visual-states))
- **Transitions on a raw element.** `blur` and `draw` need
  `winui-svelte/element-effects` (the Vite plugin turns it on for a component
  that imports either), and without it `blur` only fades; a directive goes on a
  raw element, and a `<path>` takes a `Geometry` (not path data) for `draw`
- **A leaving element and its panel.** In a keyed `{#each}` with `animate:` the
  siblings of a leaving element flip into place as it leaves when the panel has
  an axis (a `StackPanel`); in a `Grid` or `Canvas` the element keeps its place
  in the layout until it is gone
- **Two controls are not components:** `SwapChainBackgroundPanel` (the UWP
  panel WinUI 3 keeps for compatibility: it refuses Opacity, Width, Height, the
  min and max sizes and Margin, and is allowed only as the application's root
  visual or inside a Page, so it cannot go in a panel;
  `SwapChainPanel` replaces it) and `PivotHeaderItem` (WinUI makes it only
  inside a `Pivot`; style a header with the `header` snippet of `PivotItem`,
  which takes any element)
- **`WebView2` needs an ordinary desktop session.** A process a sandbox or a
  service started cannot launch the browser (error 0x8007139F), and a `data:`
  URL cannot be the top frame
- **One process folder, unless a control brings its own.** `WebView2` starts in
  the folder `initWindowsAppSdk` sets through `WEBVIEW2_USER_DATA_FOLDER`, with
  no Chromium switches; two profiles or switches in one process need
  `createWebView2Environment` and `startWebView2` first, and the app must start
  with `webViewUserDataFolder: false`, since the variable overrides the folder
  of an environment
- **Win2D effects on an element are built, not seen.** `applyEffect` puts a
  Win2D effect on an element as a Composition effect brush, but nothing reads
  pixels back from Composition without a screen capture, so only the drawing
  (`Canvas`, render targets) is proved by pixels
  An element cannot be its own
  effect source: its child visual would be part of what it samples
- **Win2D's overloads need the package's helpers.** The bindings pick an
  overload from the argument count and JavaScript types, so
  `session.fillRectangle(x, y, w, h, brush)` calls the Color overload; the
  functions of `winui-svelte/win2d` find the overload by its parameter names
- **CSS is WinUI's subset.** Layout follows the element's type (`src/css/API.md`
  has the table): `display: flex` is a `<stack-panel>`, `display: grid` a
  `<grid>` (tracks in `fr`, `px`, `auto`, `minmax()`), `position: absolute` a
  `<canvas>` child, `@media (min-width...)` restyles as the window resizes, and descendant, child
  and sibling selectors, `:first-child`, `:nth-child()`, `:is()` and `:has()` (its state arguments followed
  while the window runs) are resolved
  against the component's markup at build time
  A Style cannot reach an element's parent, children or siblings, so these are
  build errors that say what to write instead: `float`,
  `flex-wrap` outside a `<canvas>` (see "Wrapping chips"), a % size other than
  100%, `calc()` with a % or a variable, any unit but px, deg, s, ms, fr, auto and unitless numbers (the compiler and
  stylelint both refuse it), container style queries, `clip-path` as
  `rect()` or `xywh()`, `mask-position`, `mask-size`, `mask-repeat` and `url()`
  filters
  A container's `align-items`, `justify-content`, `place-items`, its children's
  `flex-grow`, `flex-basis` and `order`, and `display: flex` on a `<grid>` are
  lowered at build time into generated classes on the children (and the
  children are written in `order`), so they work where the markup fixes the
  children (`src/css/API.md`, Containers); `text-transform` shows the text
  changed and keeps the source text; a `transition` on `border-color` runs a
  color animation on the border brush
  `cursor` works through `winui-svelte/css/cursor` (the system cursor shapes;
  a `url()` cursor image has no WinUI counterpart)
  Gradients are linear, radial and conic (repeating or not)
  and replace `background-color`; a conic one, or one with `px` stops, is set on
  the element rather than its Style
  `@media (prefers-color-scheme)` and `@media (forced-colors: active)` can
  declare custom properties only (a Style cannot depend on the scheme)
- **Some CSS is opt-in, and approximate.** `transform` is a 2D RenderTransform
  that a transition animates only as translate, rotate and scale in that order;
  `filter`, `backdrop-filter`, `mix-blend-mode` and `mask-image` draw the element
  through a sprite in its parent's child visual slot, so an element with one
  draws over the later siblings it overlaps, and one whose parent already holds a
  Composition child visual of its own cannot take one; `-winui-elevation` is a `ThemeShadow`, which needs
  Windows 11 (or receivers a Style cannot set); `outline` is the control's focus
  visual
  A custom property on a class applies when the class is on the element
  as it is created: WinUI reads a theme resource again only on a theme change
- **Under the dev server nothing is restarted**: components, `.ts` and
  `.svelte.ts` modules and the tray swap in place (see "Hot swap" in
  `API.md`)
  A hot update that cannot compile or evaluate is reported and the window keeps
  its code; an edit of the file that calls `startDev` is reported as pending
  until you start that process again
- **A component's new root control after a hot update** replaces the old one in
  a panel's children, a border's child or a content control's content
  A host
  that holds the root somewhere else must listen with `mounted.onRootChange`
  (`createWindow` does)
- **Electron**: tested with a main process that spawns Node; the window also starts inside Electron's own Node

</details>
