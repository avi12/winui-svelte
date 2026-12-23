# Contributing to winui-svelte

Windows only (the package draws WinUI 3 windows), Node 24 or newer, and **Bun**
(the version in `package.json`'s `packageManager`), the package manager
No pnpm, no yarn, no second lockfile; run a script with `bun run <name>`
(`bun test` is Bun's own test runner, not the `test` script)

The coding rules are in [CLAUDE.md](CLAUDE.md): Google's TypeScript style guide,
plus the house rules that sit on top of it
Read it before sending code

## Set up

```powershell
bun install
bun run restore      # downloads the Windows App SDK and its metadata
bun run bindings     # generates the WinUI bindings, then WebView2's
```

`bun install` also installs the pre-commit hook (`scripts/hooks`, into the
repository's shared hooks folder, so every worktree has it): on the staged files
it runs oxlint `--fix`, ESLint `--fix` and oxlint, then `bun run fallow:audit`
and re-stages what they fixed; a commit with a finding is refused, and the hook is
never skipped

`bun run restore` reads `winapp.yaml` and writes `.winapp/`, which is not
committed
`bun run bindings` reads `package.json`'s `winapp.jsBindings` (the list
of WinUI classes) and writes `.winapp/bindings` in two steps: `winapp node
generate-bindings`, then `scripts/bindings/after-winapp.ts`. The second exists
because winapp gives the code generator no `Microsoft.Web.WebView2.Core`
metadata (so WebView2's events cannot be bound in its run) and trips over
`SwapChainPanel`'s two `PointerEventArgs`
Those classes are in
`bindingsAfterWinapp` in `scripts/codegen/tables/winmds.ts`, which keeps them out of the
list winapp is given; the step runs the generator for them alone, adds
the files winapp's run did not make, and restores `Microsoft.Web.WebView2.Core.dll`
beside the bootstrappers
The same step does it for every package of
`extraPackages` (Win2D, whose winmd it generates whole) and for `lateClasses`
(single Windows App SDK classes the Win2D helpers need), so a class of those
lists is added by running `bun run bindings:after-winapp`, not the full run
The first run downloads the SDK and takes about ten
minutes; it is a cache after that
Run `bun run bindings` again when the class
list changes (`bun run gen:components` rewrites it)

The components import the bindings as `#winui/*`, which `package.json`'s
`imports` map to `dist/bindings`: `bun run build` copies `.winapp/bindings` there,
along with the native libraries in `dist/bin/<architecture>` (the Windows App
SDK bootstrapper, `WebView2Loader.dll` and `Microsoft.Web.WebView2.Core.dll`),
so the published package carries them all and an app installs only
`winui-svelte`
Build once before `bun run check` or the examples

## Bun

The package supports Bun 1.4.5 beside Node.js as a runtime, and Bun is the
package manager
Everything that differs between the two runtimes asks `isBun()`
(`src/runtime/runtime-engine.ts`)

```powershell
bun run test:bun                   # the unit tests and the mount test under Bun
bun run build
bun scripts/test-windows.ts     # the window tests under Bun
```

Bun's test runner writes no spec log, so a failed window test is read from its
`.verify/test-windows/<name>.xml`

## Everyday commands

| Command | What it does |
| --- | --- |
| `bun run build` | compiles `src` into `dist/` (what is published); returns in about 2 seconds when nothing it reads changed since the last build (`bun run build --force` rebuilds) |
| `bun run lint:full` | `bun run lint` plus the memory-heavy steps (`check:editor`, `check:webstorm`, `check:webstorm-plugin`, `check:package`); CI and a release run it |
| `bun run lint` | every light check, side by side (at most 4 at once, never two of the memory-heavy ones (`tsc` with `svelte-check`, the editor check, the tarball check) together, and WebStorm alone at the end, the steps that read `dist/` after the build, each step's output printed whole when it ends) and all of them even when one fails: build, oxlint, ESLint (the house rules in `CLAUDE.md`, from `avi12/lint-config`), stylelint, `tsc`, `svelte-check`, fallow, the generated-files check and the tarball check |
| `bun run lint:eslint` | ESLint at two workers with a cache under `.verify`; it reads no type information, so a cached result never lags a change in another file; the shared rules come from the `lint-config` package of the public `avi12/lint-config` repository, installed from a tag |
| `bun run lint:fix` | the fixers over the whole tree: ESLint `--fix` (which also removes unused imports), then oxlint `--fix` |
| `bun run fallow:audit` | fallow on what changed against `HEAD` only |
| `bun run lint:summary` | counts the violations per rule and per folder (`--folder src/css` lists one folder's files) |
| `bun run test` | build, then every unit test and the mount test (every component made in a real WinUI window that opens off screen and never takes focus) |
| `bun run bindings` | the WinUI bindings in `.winapp/bindings`: winapp's run, then WebView2's (`scripts/bindings/`) |
| `bun run test:windows` | every `test/*.test.ts` that opens real windows (all but the mount test), one file at a time, in the background (see below). Needs an ordinary desktop session |
| `bun run gen:components` | regenerates `src/components/generated`, the class list in `package.json` and the tables in the README from WinUI's metadata. Never edit those files by hand |
| `bun run gen:ide-data` | writes `ide/shared/data/winui-ide-data.json`, the one data set both editor plugins read and `web-types.json` is derived from (`bun run gen:ide-data:check` is a step of `bun run lint`): the WinUI resource names with their light and dark swatches (`scripts/css/export-winui-resources.ts` writes the swatches), every `winui-svelte/enums` set with its members, the `@attach` helpers and web event names of the entry points, and the CSS properties the translation handles. Run it, then `bun run gen:components`, after changing any of them |
| `bun run fetch:documentation` | by hand, never in `gen:components`: reads Microsoft's published reference for each member the NuGet XML does not document and records its text in `scripts/codegen/documentation/documentation-fallback.json` (pinned to a commit; CC BY 4.0, credited in `NOTICE`), then run `bun run gen:components` |
| `bun run check:svelte-matrix` | runs the Svelte-facing tests against every release of the peer range (slow; see "Svelte versions") |
| `bun run check:package` | packs the tarball and runs publint and Are The Types Wrong on it |
| `bun run check:consumer` | installs the tarball in a fresh app and uses it as an app does: a window under the dev server, a build and the `winui` command, under Node.js and Bun |
| `bun run check:release` | whether HEAD can be released: committed, pushed, a new version, CI green |

Examples and tests resolve `winui-svelte` the way a consumer does, through
`package.json`'s `exports`, which point at `dist/`: run `bun run build` after
changing `src/` and before running an example

## Develop locally

Each editor plugin runs in a sandbox IDE that its framework starts, with hot
swap, and never in your own IDE window

| Command | What it does |
|---|---|
| `bun run dev:webstorm` | `intellij-svelte dev` for `ide/webstorm-svelte` |
| `bun run dev:vscode` | `vscode-svelte dev` for `ide/vscode` |
| `bun run dev:frameworks` | says whether each framework is the npm release or a sibling checkout |
| `bun run dev:local-frameworks` | links `../intellij-svelte` and `../vscode-svelte` into the root and `ide/*`, to test a change not yet released |
| `bun run dev:npm-frameworks` | removes those links and restores the lockfile's releases |

The links replace folders in `node_modules` only; `package.json` and the
lockfile stay as committed
Each dev command prints which build it runs
Run one sandbox IDE at a time, and stop only the process you started

## Tests that need a desktop session

Every test window runs in the background, so you can keep working on the same
desktop while they run: `WINUI_SVELTE_BACKGROUND=1` (set by `bun run test:windows`
and by `test/support/example-process.ts`, read by `src/window/events/background-mode.ts`)
makes each window open left of every display (computed from the virtual
screen, never a fixed coordinate), never activate it, never keep it always on
top and give it no taskbar button or Alt+Tab entry (`WS_EX_NOACTIVATE` and
`WS_EX_TOOLWINDOW`); WinUI still lays out, paints and answers UI Automation
Write a window test with `ExampleProcess` and it is in the background with no
further work; a test that makes a `Window` of its own calls
`backgroundPlacement` and `keepInBackground` (`src/window/events/background.ts`)

What cannot be hidden:

- A tray icon is in the real notification area while `test/tray/tray-shell.test.ts`
  runs (the only test on the default desktop, see below); the rest of the tray
  is `test/tray/tray.test.ts`, which runs hidden
- WebView2 starts browser processes of its own (they end with the window); they
  start on the desktop of the test, and `test/web/web.test.ts` gives each run a
  profile folder of its own
- A combo box's drop-down is a window of its own that WinUI keeps on the
  nearest display, so it shows for a moment at the edge of the display next to
  the off-screen window
- Popups that can stay inside their window (flyouts, menus) are made to, in a
  background run

Off screen and no-activate do not keep the foreground by themselves: focusing
a control (a form's first invalid field, a UI Automation `Invoke` or
`SetFocus`) activates its window whatever its styles say, and the person at
the desk loses their window for as long as the test runs
So `scripts/test-windows.ts` starts each file on a desktop object of its own
(`scripts/desktop/run-on-desktop.ps1`: `CreateDesktopW`, then `CreateProcessW`
with that desktop; every process the test starts, the examples and the
UI Automation scripts, inherits it), and a window there can
never take the foreground; UI Automation, WinUI and Win2D work on it
One file cannot run there and stays on the default desktop
(`DEFAULT_DESKTOP_TESTS` in the script): `tray-shell.test.ts`, because the
notification area is the shell's; it asks the shell only whether it accepts,
draws and forgets the icon, hides the window to the tray and back, sends no
input, opens no menu, and ends the example through its own close so the
example's exit hook removes the icon even after a failed assertion (a killed
example would leave a ghost icon)
Where each file runs:

| File | Desktop | Why |
|---|---|---|
| `tray-shell.test.ts` | default | the shell's notification area and taskbar |
| `tray.test.ts` | hidden | the shell refuses the icon there, and the props, balloon call, menu and removal are checked without it |
| `web.test.ts` | hidden | WebView2's browser starts there when the profile folder is the run's own; the shared per-app folder answered 0x800700AA (ERROR_BUSY) when another run held it |
| every other file | hidden | no shell needed |

On the hidden desktop a WebView2 window closes but its process does not leave
(the worker thread that ran it does not finish), so `web.test.ts` ends at the
window's close and kills the example it started
Set `WINUI_SVELTE_TEST_DESKTOP=default` to run every file on the default
desktop instead; a file run with `node --test` directly is not on its own
desktop either, so run it through the script
(`bun run test:windows test/controls/forms.test.ts`)

The single executable is built with the Node that runs the tests
(`src/vite/single-executable/single-executable.test.ts`)
Node 24 and Node 25.5 or later embed the script in different ways, so set
`WINUI_SVELTE_EXECUTABLE_NODE` to a `node.exe` of the other kind to cover both

Start the whole run and read the result later:

```sh
bun run test:windows
cat .verify/test-windows.txt
```

`scripts/test-windows.ts` runs the files one at a time at below-normal
priority, each with a timeout of ten minutes; `.verify/test-windows.txt` has a
PASS, FAIL or TIMEOUT line per file, `.verify/test-windows/<name>.log` the spec
output and `<name>.xml` the JUnit report; name files to run only those
(`bun run test:windows test/web/web.test.ts`)
Run each file as its own scheduled task when the machine is shared
Every scheduled task for a window test uses the action
`conhost.exe --headless cmd.exe /c "<file>.cmd"`; a bare `.cmd` pops a
visible console onto the desktop of whoever is working (the processes the
scripts spawn pass `windowsHide`, so they show none)

WebView2 starts a real browser process, so run from
an ordinary desktop session: a process a sandbox or a service started cannot
launch the browser (WebView2 reports 0x8007139F), and the tests skip where the
Windows App SDK was not restored or the WebView2 Runtime is not installed

`test/interaction/keys.test.ts` drives the keyboard's routes without real input: it
posts `WM_KEYDOWN`, `WM_KEYUP`, `WM_SYSKEYDOWN`, `WM_CHAR` and `WM_IME_CHAR` to
the `InputSiteWindowClass` window inside the window of `examples/keys` (the
process the test started; `examples/harness/tools/post-messages.ps1`, never
`SendInput`), and reads back what the controls received: the tab order
(also with Shift), Space on a button, a Ctrl+S `KeyboardAccelerator`, an
Alt+F access key, typed Latin and Hebrew text, Backspace, Delete, arrows, Home,
End and Shift+arrows in a `TextBox`, Enter and Escape in a `ContentDialog`
Posted messages do not update the thread's key state, so the script sets the
modifier it holds in the input state the window's thread shares
(`AttachThreadInput` and `SetKeyboardState` on the test's own process)

What only a person with a real keyboard can check, after a change to the pump
or to `ContentPreTranslateMessage` handling (run `examples/keys` or any app):

- Tab and Shift+Tab move focus in the tab order; arrows move inside lists,
  radio groups and menus
- Ctrl+C, Ctrl+X, Ctrl+V and Ctrl+Z in a `TextBox` and a `RichEditBox`
- Hebrew typing (right to left caret, mixed Hebrew and Latin), switching the
  layout with Alt+Shift or Win+Space
- An IME (Japanese or Chinese pinyin): the composition underline, the
  candidate window placed at the caret, committing with Enter
- Dead keys (an accent then a letter) and AltGr characters
- The emoji panel (Win+.), clipboard history (Win+V) and voice typing (Win+H)
  inserting at the caret
- The touch keyboard appearing when a `TextBox` takes focus by touch
- Alt+F style access keys showing their tips, and Enter and Escape in a
  `ContentDialog`
- Click-through: run `examples/click-through` over Notepad, click and drag
  through the ring and through the hole, and confirm the text caret moves in
  Notepad (`test/interaction/click-through.test.ts` asks Windows who a click would reach
  but sends none)

What only a person with a real mouse can check, once per release that touches
input, the pump or the window frame (run `examples/stroke-budget`, which covers
a display with a borderless, topmost tool window; `bun run test:windows`
replays its strokes with no pointer and prints the draw budget):

- On the 4K display, press, drag a loop slowly, then fast with a gaming mouse,
  and release; the stroke follows with no lag you can see
- Press, drag out of the window past the screen's edge onto a second monitor,
  release there; the stroke ends once and the capture is released
- Press, Alt+Tab, then release; the stroke ends (the capture is lost) and
  nothing stays captured
- A right click ends the stroke and clears it, as Escape would
- A global hotkey with another app in front (`examples/hotkeys`) fires without
  the window ever taking the focus
- A triple click on one spot within the double-click time counts as three
  (WinUI gives no click count; the app counts)
- The cursor shapes (cross, move, resize) follow the CSS `cursor` over the
  right areas
- With `isActivatable={false}` the moves still arrive; with it on, the window
  takes the focus only when asked
- Touch and pen are out of scope: a pen arrives as `pointerType` `pen`, with
  the same events

What only a person with a second monitor can check, after a change to
`src/capture` or `src/devices/display` (run `examples/capture-tiles`, which
draws a live tile per monitor):

- Unplug a monitor, or turn it off in Settings, while the tiles run; its tile
  goes and the others carry on; plug it in again and the tile comes back
- Change a monitor's refresh rate in Settings; its tile's target follows
- In a packaged app that declares both capture capabilities, the first
  `allowBorderlessCapture()` may show Windows' prompt; the tiles are live with
  their border while it waits, and lose it once it is allowed

Tests must never inject real input into the desktop of whoever runs them: no
`SetCursorPos`, `mouse_event`, `SendInput`, `keybd_event`, no clicks on the
taskbar or the notification area, and no messages posted to windows the test
did not create
Check what a window shows by asking WinUI or the shell
(`Shell_NotifyIconGetRect` for a tray icon), and drive the code under test
through its own commands or a fake of the Win32 layer

## The standalone tray's menu thread

Node's main thread pumps no Win32 messages
The shell's callback messages for the icon are still read from its owner
window (through the mailbox of `src/tray/events/message-mailbox.ts`), but a
`TrackPopupMenuEx` run on that thread starts with whatever the thread's queue
holds: the button messages of the click that dismissed the last menu make the
new menu return 0 at once, and while it is open the whole event loop is blocked

So the menu runs on a worker thread of its own (`menu-thread.ts`), the way
WinForms' `NotifyIcon` does it: an owner window, `SetForegroundWindow`,
`TrackPopupMenuEx`, then `WM_NULL` for the owner
The thread is started for each menu and ends with it, so it starts with an
empty queue and an idle tray holds no extra thread or isolate; starting one
takes about 30 ms
Only the blocking call moves: the menu is built, read and its pick run on the
caller's thread (a `HMENU` belongs to the process, not to a thread), and the
focus is taken from the caller's thread, which is where `focusWindow` is tested
The thread grants `AllowSetForegroundWindow` itself when a line is picked,
because only a process in front can, and it is in front until the owner is gone
`menu-thread.test.ts` drives real menus on the thread and dismisses each one
with `WM_CANCELMODE` posted to the thread's own owner window, once
`GetGUIThreadInfo` shows it in menu mode

## Changing what is generated

Everything the generator decides by hand is a table in
`scripts/codegen/tables.ts`; nothing else decides it

- **A new family of value objects or controls:** add its abstract base to
  `rootClasses`
  Every concrete class below a root becomes a component, and a
  property typed as one becomes a snippet prop
  A class WinUI activates but the
  generator must leave out goes in `nonConstructible` with the reason (the mount
  test finds them)
- **A control that shows its items by snippet:** add it to `itemsHosted` with
  the host that fits (`list` for a `ListViewBase`, `repeater` for an
  `ItemsRepeater`, `itemContainer` for an `ItemContainer` root)
  The hosts are
  in `src/components/hand-written/items`; the component then takes `items`,
  `key` and `item` in place of its children and items source
- Then run `bun run gen:components` (it rewrites the components, the class list in
  `package.json`, the components table in API.md and the quick start in the README), `bun run bindings` (the new classes need
  bindings) and `bun run test`
  Put what the new components must do in
  `test/components/Slots.fixture.svelte` and its expectations in `test/mount/mount-all.svelte.ts`
  (a value object in a property, items written with `{#each}`), and an emission
  test beside the generator when the output's shape changes
  (`scripts/codegen/emit/emit-hosted.test.ts`)

## The wire contract

The names the dev server, the window and the launcher agree on (live events,
launcher switches, environment names) live in `protocol/contract.json`
Run `bun run gen:protocol` after editing it; it rewrites the TypeScript, Rust and
C# constants (`src/vite/dev/live/protocol.generated.ts`,
`launcher/src/protocol.rs`, `dotnet-host/Protocol.cs`), never edit those
`bun run gen:protocol:check` fails on drift, and the fixtures in `test/golden`
are read by a TypeScript, a Rust and a .NET test, so a changed message shape
fails all three until the contract changes

## Coverage of WinUI's classes

`scripts/codegen/metadata/coverage.test.ts` reads every class of WinUI's metadata and
fails for one that is not a component, hand-written, non-constructible, an
abstract base, or in `scripts/codegen/metadata/not-components.ts` with a reason (a
single entry, a name pattern, or `knownGaps` for what should become a
component)
A WinUI update that adds a class fails it until the class is
sorted
The counts and the gaps are committed in
`scripts/codegen/metadata/coverage.json`; `UPDATE_COVERAGE=1` rewrites it

## Editor integration

Two checks run what an editor underlines, so a pass in `bun run lint` means the
editor is clean too:

| Check | Asks | Notes |
| --- | --- | --- |
| `bun run check:editor` | the Svelte language server VS Code's Svelte extension runs | any diagnostic, and any inlay hint where a type collapsed to `any`, fails |
| `bun run check:webstorm` | WebStorm's own command-line inspections | runs where WebStorm is installed (`WEBSTORM_HOME`, the per-user install, the Toolbox, Program Files) and the Svelte plugin is in its config; elsewhere it skips and passes. About a minute; `--require` makes a missing WebStorm a failure |

`check:webstorm` starts a WebStorm of its own, isolated under `.verify/webstorm`,
so it is safe to run while WebStorm is open on this project
Its checks are
listed in `scripts/editor/webstorm/profile.xml`

To make your editor show what the checks see:

- **VS Code**: install the Svelte extension
  Its server uses the workspace's
  TypeScript and Svelte; the `svelte.language-server.ls-path` user setting can
  point it at this repo's `node_modules/svelte-language-server/bin/server.js`,
  the pinned and patched server the check runs
- **WebStorm**: install the Svelte plugin (Settings, Plugins, Marketplace)
  Under
  Settings, Languages & Frameworks, TypeScript, leave the language service on and
  choose this repo's TypeScript (`node_modules/typescript/lib`); under
  Svelte, use this repo's `svelte` package
  The `#src/*`, `#scripts/*` and
  `#examples/*` imports are read from `package.json`

## The WebStorm plugin

`ide/webstorm` is a Kotlin plugin for WebStorm (Gradle Kotlin DSL, IntelliJ
Platform Gradle plugin 2); it is not part of the npm package
On a component's prop in a `.svelte` file, Alt+Enter offers to write the prop as
CSS (the prop's own declaration); where it goes is a project setting, Settings,
Editor, winui-svelte, saved in `.idea/winui-svelte.xml`:

- "`<style>` block" (the default): "Move to <style> as display: none" removes the
  attribute and puts the declaration in the rule of the element's class in the
  file's first `<style>` block
  The class is the first token of a static `class` attribute; an element
  without one gets `class="text-block"` (its tag name in kebab case, with `-2`,
  `-3` while the name is in use); a dynamic `class` gets no offer
  An existing rule gets the declaration appended (the value is replaced when the
  property is there already), a missing rule is added at the end of the block, and
  a file with no block gets one at its end; a block in another language than CSS
  gets no offer
  A condition (a ternary, nested ones too) becomes one
  `class:<base>--<modifier>={condition}` directive for each of its values and a
  `.<base>--<modifier>` rule; the modifier is the enum member in kebab case
  (`collapsed`) or the property and the value (`font-size-14`), the else side is
  negated, and a value that is the property's default (the documentation's "The
  default value is Visible") gets none, so `Visible` leaves nothing; the
  element's `class` attribute, static or dynamic, stays as it is
- "`style:` directive": "Convert to style:display" writes `style:display="none"`
  or `style:display={cond ? "block" : "none"}`, nothing is left out, and a tag
  that has the directive already gets no offer

It converts `visibility="Collapsed"`, `visibility={Visibility.Collapsed}`, a
number for a length, a color, a thickness or corner radius written as text, a
number or a list, and conditions of those; whatever it cannot convert safely gets
no offer

Entry points, all one undoable command each:

- the quick fix on one attribute (also what "Fix all 'winui-svelte prop that has a
  CSS counterpart' problems in file", Code Cleanup and Run Inspection by Name
  apply: the fix works in batch mode)
- the intention "Convert all winui-svelte attributes in this file to CSS" on
  Alt+Enter, offered where the file has something to convert
- "Convert winui-svelte Attributes to CSS in This File", in the editor context
  menu and under Code, winui-svelte, default shortcut Ctrl+Alt+Shift+K
- "Convert winui-svelte Attributes to CSS" in the Project view context menu, on a
  selection of files and folders (folders expand to their `.svelte` files,
  `node_modules`, `dist` and excluded folders are skipped, other files are
  ignored), default shortcut Ctrl+Alt+Shift+X; a progress dialog shows while it
  works and a notification gives the counts (attributes converted, files
  changed, files skipped with the reason)

Both shortcuts are free in the default keymap (checked against the installed
WebStorm's `keymaps/$default.xml` and the shortcuts of its bundled plugins) and
can be rebound in Settings, Keymap, under Main menu, Code, winui-svelte
Several elements in one file get distinct class names, and a second run changes
nothing
Every entry point, the settings page note aside, is hidden or unavailable unless
a `package.json` lists `winui-svelte` as a dependency, a devDependency, a
peerDependency or an optionalDependency (the file's nearest one, or one at a
content root), including a `link:`, `file:` or `workspace:` specifier; the
Project view action is visible when one selected path qualifies and converts the
files that qualify

The plugin also completes the Svelte plugin for classes on a component (in a
project that depends on `winui-svelte`): the Svelte plugin already links a static
`class="note"` and a `class:note` directive on a component to the rule in
`<style>` (rename, find usages, go to declaration, completion), and this plugin
adds the strings of a class array and the string keys of an object in it
(`class={["note", { "note--collapsed": hidden }]}`), through a reference
contributor and a `css.classOrIdUsagesProvider`, so that renaming either side
updates the other and the HTML elements the Svelte plugin links; it also keeps
the value of a `class:` directive when the directive is renamed with its rule (the
IDE wrote `="{x}"` around it)

The CSS plugin's "Selector is never used" inspection asks the usages providers
whether a class has a user; the Svelte plugin's provider does not count a
`class:name` directive on a component, so this plugin's provider does (with the
strings of a class array and the string keys of an object in it), and a rule the
fixes above write is never reported or offered for removal; a rule with no user
anywhere is still reported, and nothing changes in a project without the
dependency

Completing a prop typed `GlyphInput` (`glyph="..."` on a `FontIcon` or `FontIconSource`) shows each Fluent
icon drawn next to its name, with its code point (`U+E74E`) as type text, in
a project that depends on `winui-svelte`
The icon is the glyph in the installed "Segoe Fluent Icons" (Windows 11) or
"Segoe MDL2 Assets" (Windows 10) font, in the editor's foreground colour; with
neither font there is no icon and the completion is the platform's
The names the web-types already offer are decorated, not repeated, and where
they offer none the plugin adds the names itself; the table is
`ide/webstorm/src/main/resources/fluent-glyphs.json`, written by `bun run
gen:components` from `FluentGlyph` (a test fails if they differ)

Hovering a Fluent icon's name in `glyph="..."` (or a single icon character)
previews it, large, with its name and code point, in the same font
(`GlyphDocumentationProvider`; nothing shows for another component, an unknown
name or a project without the dependency)

A component of your own counts too when its file declares the prop as `GlyphInput`
(`glyph: GlyphInput` in its `Props`, found by following the import)

The same icon is drawn inside the string, before the name, as an inlay (`GlyphInlayProvider`;
switch it off in Settings, Editor, Inlay Hints)

A colour is drawn as a swatch before it, inside the string, wherever it is written:
a colour prop (`background="red"`), a `style:color="yellow"` directive and each
colour declaration of a `style="..."` attribute (names, hex, `rgb()` and `hsl()`;
the names come from the same table as the translator's, in
`winui-css-mappings.json`)

In the completion of a font family (the `fontFamily` prop, `style:font-family`,
a `style` attribute and a `font-family` in `<style>`) each installed family is
shown with an "Aa" sample drawn in it

Typing `var(--` in a `<style>` block (or a `style` attribute) completes the
resources WinUI defines (`ResourceCompletionContributor`); each color has a swatch
in the list and the documentation shows its light and dark value over the ground
of each theme (`ResourceDocumentationProvider`); the data is `winui-ide-data.json`
(`WinuiIdeData`), the VS Code extension reads the same file, and Settings,
winui-svelte turns the feature off

`web-types.json` also lists the members of every enum prop as completion values
(`backdrop="mi"` offers `mica`) and the web event names as events, both from
`winui-ide-data.json`; the `@attach` helpers are left out, because WebStorm
reads a JavaScript symbol there as a global, and a local of the same name
(`const control`) is then reported as unused

### Picture previews

Both add-ons draw the picture beside a path or URL written in an `icon` or
an image `source`, and a larger popup (name, pixel size, file size, the frames
of an `.ico`); a light and dark taskbar pair is drawn side by side on the
taskbar colors, a local file that is not there gets a marker and a warning, and
a remote picture is fetched unless "Preview remote pictures" (WebStorm) or
`winuiSvelte.previews.remotePictures` (VS Code) is turned off

The remote policy is in the spec (`remote`) and in `RemoteDownload.kt` and
`picture-remote.ts`: http and https only, no credentials in the URL, none
sent, no link-local host, redirects followed by hand and checked at every hop
(never from https to http, at most `maxRedirects`), one timeout for the whole
exchange, a streamed size cap, the format found from the first bytes and not
from the URL, `maxConcurrent` fetches at a time off the editor thread, a
cache on disk for `maxAgeHours`, a failure remembered for
`failureRetryMinutes`, and nothing fetched in a project or workspace that is
not trusted

Besides a literal, a picture is found as `new URL("./x.png", import.meta.url)`
and as a name that an image import or a `const` binds
(`PictureBindings`, `picture-bindings.ts`), at the place the name is used;
`file:` URLs, the `$lib/`, `@/` and `~/` aliases and a leading slash read
under `public/` resolve like any path (`aliases` and `publicFolder` in the
spec)

No add-on knows a component: to make a new prop previewable, type it with
`PictureSource` (`src/winrt/picture-source.ts`, exported from `winui-svelte/media`
and `winui-svelte/tray`) and run `bun run gen:ide-data`

`PictureSource<Extra>` is a string plus the other forms the prop takes
(`IconPixels`, `TaskbarPictures`); a generated prop is typed through
`ImageSourceInput`, which the codegen table already names for WinUI's
`ImageSource`, so a new WinUI picture prop needs no edit at all

The generator (`scripts/ide/picture-data.ts`) finds every member with that
type through the TypeScript checker, follows the aliases (`TrayIconImage`,
`ImageSourceInput`) and the props of every component, and writes
`pictureProps` (owner, name, forms, the components that take it) and
`pictureVariants` (the keys of a light and dark pair, tagged
`@taskbarTheme`) into `winui-ide-data.json`; `scripts/ide/ide-data.test.ts`
fails when a member typed with the alias is not in the data, and when a listed
member is gone

The rules both add-ons share are in `ide/picture-previews.spec.json`: the image
formats, the `ms-appx:///`, `data:` and remote schemes, the size limits, the
remote policy, the taskbar colors, and the cases that pin path resolution, image
sizes and which strings are pictures; the WebStorm plugin loads it as a
resource and both test suites run its cases

A markup attribute is a picture when the component takes it in `pictureProps`
(or a wrapper component declares it `PictureSource`); `key: "..."` in a script
is one for any key in `pictureProps`, and a value is a picture only when it is
a path with an image extension, an `ms-appx` path, a data URI or a URL

Pictures decode as far as the IDE can: `.ico` (the best frame; PNG frames and
32 and 24 bit bitmap frames in WebStorm), `.png`, `.jpg`, `.gif` (first
frame), `.bmp`, `.svg`, and `.webp` where the IDE reads it; any other kind
shows a marker with its type and size

The props and their conversions are not written by hand: `bun run gen:components`
asks the translator which CSS property sets each WinUI property and what each
value lowers to, and writes `ide/webstorm/src/main/resources/winui-css-mappings.json`
(`bun run gen:components:check` covers it); a prop whose CSS property also sets
other WinUI properties, or that no plain value reaches, is listed as
`unsupported` with the reason

```sh
bun run check:webstorm-plugin
```

builds the plugin against the installed WebStorm and the Svelte plugin build that
the JetBrains Marketplace serves for that WebStorm's build (Gradle fetches it for
the tests with `compatiblePlugin`, the check downloads it into
`.verify/svelte-plugin`; the Svelte plugin of your own WebStorm is not read, so a
WebStorm that has just updated and not yet updated Svelte still checks, and
offline that copy stands in), runs its tests, installs it into the isolated
WebStorm of `.verify/webstorm` and inspects two fixture projects: lines marked
`<!-- convert -->` in `ide/webstorm/fixtures/with-dependency` must report and no
other may, and `without-dependency` must report nothing
The zip is `ide/webstorm/build/distributions/winui-svelte-webstorm-<pluginVersion>.zip`
(the version is `pluginVersion` in `ide/webstorm/gradle.properties`);
install it with Settings, Plugins, Install Plugin from Disk, or run
`bun run install:webstorm-plugin`, which builds the plugin and unpacks it into the
plugins folder of your own WebStorm (`--skip-build` reuses the zip); it never
closes WebStorm, and while one runs it writes nothing and exits 2, so close
WebStorm first and start it afterwards to load the plugin
The plugin states no upper build (`untilBuild` is unset), so it loads in every
later WebStorm until one breaks it; `bun run check:webstorm-plugin-compat` is how to
learn that first: JetBrains' Plugin Verifier runs the built zip against the
installed WebStorm and lists the API that is gone, changed or experimental
(today only the old inlay hints API of `GlyphInlayProvider` and
`ColorInlayProvider`, kept because the declarative one cannot draw an icon);
run it after every WebStorm update, and add `recommended()` to the `ides` block
of `pluginVerification` in `ide/webstorm/build.gradle.kts` to verify against
every recommended release (it downloads each IDE)
The Kotlin follows Google's Kotlin style guide with sb-companion's 2-space indent (the Android guide says 4; the row for `.kt` in `CLAUDE.md` says the rest) and is linted as in sb-companion: ktlint (formatting, `ide/webstorm/.editorconfig`)
and detekt (correctness, `ide/webstorm/config/detekt/detekt.yml`), both run by the
`ktLint` Gradle task that the check includes; `bun run lint:fix` runs `ktLintFix`
(detekt 1.23.8 reads Kotlin 2.4, and the ktlint Gradle plugin is 14.2.0 with ktlint 1.8.0)
The command-line inspection cannot apply a quick fix, so the edit is covered by
the plugin's own tests (`ide/webstorm/gradlew test`, run with the same
`-PwebstormHome=` and `-PsvelteHome=` as the check)

## The Svelte build

winui-svelte runs on a published Svelte (the `svelte` devDependency is the one
the package is developed on, and the peer range `5.51.1 - 5.58.1` is the span
the matrix below proves)
It adds no compiler
option: components compile with Svelte's own compiler, and the tree draws as a
DOM (`src/renderer/tree/dom.ts`, `document.ts`)
A few spots of Svelte's
client runtime are read with edits (`src/vite/runtime/runtime-patch.ts`); each edit is
an anchor matched by its tokens (whitespace may differ), and a Svelte release
that moves one makes the plugin and `svelteHooks()` throw, naming the file and
the release
An edit marked optional is for releases that still have its anchor

## The fast loop

The dev server (`src/vite`) is what an app author waits on
Cold start of `examples/hello` (the window is up) went from about 9 s to
about 3 s, and a saved edit shows in about 0.25 s with the window's state kept
- Names taken from `winui-svelte` or `winui-svelte/components` are taken, in
  `serve` only, from the modules that declare them
  (`src/vite/plugins/barrel`); the window then fetches the controls it uses, not
  all six hundred
  It covers `import`, `export ... from`, and an import made as the code runs whose
  names can be told: `const { mountControl } = await import("winui-svelte")`
  A new barrel the package exports goes in `BARRELS`, and the package's own
  modules import a component from its file, never from an index
- The server compiles ahead: what a module imports, as soon as it has compiled
  the module (`warmupRequest` in `src/vite/dev/module-environment.ts`), and the
  app's component as soon as it starts, while the window's thread still starts
  its runtime
- What the disk says of a package's file or folder is kept for a quarter of a second
  (`src/vite/dev/live/brief-answers.ts`), as every import asks it again
- A `<style>` is translated once per content: the validator and the sheet
  module share one translation (`translateComponent`), and an edit that
  leaves the style alone translates nothing
- A component is parsed for animation directives only when its source writes
  one

## Svelte versions

`bun run check:svelte-matrix` proves the peer range
`scripts/svelte-matrix/versions.json` lists the releases, each with the
integrity the npm registry publishes
For each one it installs that exact release from the registry into
`.verify/svelte-<version>` with its own `bun install --ignore-workspace
--ignore-scripts` (the shared `node_modules` is never touched), checks the
integrity, and runs the renderer, host, tree, blocks and transition tests, and
the anchor test, with `WINUI_SVELTE_SVELTE_ROOT` pointing the loader (and the
Svelte compiler) at that copy
It takes about a minute, so `bun run lint` does not run it; run it before a
release and after any edit of `runtime-patch.ts`
`bun run check:svelte-matrix --version 5.57.3` runs one release

To add a Svelte release
- add it to `versions.json` with its integrity (`npm view svelte@<version>
  dist.integrity`), in order, and run `bun run check:svelte-matrix --version
  <version>`
- if an anchor moved, change `runtime-patch.ts` so one edit matches both
  shapes, or mark the edit optional when the older releases alone have it
- the peer range in `package.json` must read `<oldest> - <newest>` of the list
  (`scripts/svelte-matrix/peer-range.test.ts` fails otherwise)
- run `bun run test` (the bundle test reads the one-Button size)

## Dependencies

Updates are made by hand, not by a bot: `bun outdated --recursive`, then `cargo
update` in each crate, then the NuGet references and the actions; one group
per commit, each through `bun run lint` and `bun run test`
What is held back, and why:

- `svelte` stays on 5.58: 5.61 adds a native custom renderer and moves the
  internals `runtime-patch.ts` anchors on; the patch and the Svelte matrix
  are rewritten for it first
- `@microsoft/dynwinrt` and its codegen stay on 0.1.0-preview.24:
  preview.26 changes the generated enums (each maps its numbers back to
  names) and makes many values nullable, which the component generator and
  about 850 places in `src` must take first
- `oxlint` stays on 1.97: 1.98's `no-unused-private-class-members` reports a
  private method called on another instance of its class, or by name from a
  table
- `typescript` stays on 6: TypeScript 7 is the `tsrs` port the repository
  already runs, and `svelte-check` needs the TypeScript 6 package
- `@types/node` stays on 24, as `engines.node` is 24
- `@types/vscode` equals the lowest VS Code the extension supports
  (`engines.vscode`)
- `@types/web` is pinned to the DOM types that leave out `navigator.serial`,
  which `src/web-apis/ports/serial.ts` declares; later ones declare Web
  Serial themselves, with types that clash with ours
- `fallow` stays on 2: fallow 3 reports about 25 new findings (test
  fixtures, `.d.svelte.ts` default exports, class members) that need a
  pass of their own
- `lint-config` stays on 0.15: 0.16 replaces ESLint with template-lint for
  Svelte, a migration of its own
- the `windows` and `windows-core` crates stay below 0.63 in
  `direct3d-native` and `shell-server`: 0.63 and later are a migration, as
  their COM types lose `Send` and `Sync`, which the shell server relies on

## Patches

`patches/svelte-language-server@0.19.2.patch` (applied by Bun through
`patchedDependencies` in `package.json`) stops the editor check from
reporting the inlay hints svelte2tsx writes for a component's content snippet
It affects only `bun run check:editor`, never the published package
Drop it when
a language-server release fixes the hint

## Releasing the editor add-ons

The VS Code extension and the WebStorm plugin go out as assets of a GitHub
release on an `editors-vX.Y.Z` tag, apart from the package's `vX.Y.Z`:

1. Bump `version` in `ide/vscode/package.json` and `pluginVersion` in
   `ide/webstorm/gradle.properties`, commit
2. Tag `editors-vX.Y.Z` and push the tag; `.github/workflows/editors.yml`
   builds the `.vsix` and creates the release with it attached
3. The runner has no WebStorm, so the plugin is attached by hand: run
   `bun run install:webstorm-plugin` (it builds the zip) and then
   `gh release upload editors-vX.Y.Z ide/webstorm/build/distributions/winui-svelte-webstorm-X.Y.Z.zip`

### The registries

Both add-ons are optional and carry their own icon and description
(`ide/icon.svg` is the one source: `ide/vscode/images/icon.png` is its 256 px
render, and `ide/webstorm/src/main/resources/META-INF/pluginIcon.svg` its copy
at 40 px; render the PNG again after changing the SVG)

- VS Code Marketplace and Open VSX: set the repository secrets `VSCE_PAT`
  and `OVSX_PAT`; the workflow then publishes the `.vsix` after it attaches it
  to the release
- JetBrains Marketplace: upload the plugin zip by hand on the plugin's page
  (the first upload goes through JetBrains' review; it needs the
  `pluginIcon.svg` and the description of `plugin.xml`, both in place)

## Releasing

Releases go out only when the maintainer asks: bump `version`, `bun run
gen:components`, `bun run lint:full`, `bun run test`, commit and push, and once
CI is green on that commit `bun run check:release` says whether it can go out
Creating the GitHub release `vX.Y.Z` publishes it: the publish workflow runs all
of CI on the tag, and `npm publish --provenance` ships the very tarball those
checks packed, linted and used in a fresh app, so a version with a red check
never reaches npm

`bun run check:consumer` is that last check: it installs the tarball in an app
outside the repository and opens real windows with it, under the dev server and
from a build, under Node.js and Bun (`scripts/consumer/scenarios.ts`)
It refuses code that is in no commit, since such code makes every check here
pass and is in no release; a bug that reached a published version gets its
scenario there

`bun pm pack --dry-run` shows what will ship, which
must never include `CLAUDE.md`, the tests or the test support; it does include
`dist` with its source maps and the `src` TypeScript they point at

## Barcode engine

`BarcodeDetector` decodes in `barcode-native`, a Rust addon over rxing; it needs
the Rust toolchain

- `bun run build:barcode` builds the addon for this machine and writes its types to
  `barcode-native/index.d.cts`, which is committed; run it before `bun run test` on a
  fresh checkout
- `bun run build:barcode --target aarch64-pc-windows-msvc` cross-builds, after
  `rustup target add aarch64-pc-windows-msvc` and with the ARM64 build tools of
  Visual Studio installed; CI and the publish workflow build both architectures
- `bun run check:barcode` (part of `bun run lint`) runs `cargo fmt` and `cargo clippy`;
  run `cargo deny check` in `barcode-native` after changing a dependency
- `bun run gen:barcode-notices` rewrites the licence notices of the linked crates,
  after changing a dependency
- The types in the addon are the contract: a format is added to the Rust
  `Symbology` enum and to the TypeScript `Symbology` object, and a test compares
  them

## Native callback and Direct3D addons

`winui-svelte/native-callback` and `winui-svelte/direct3d` run on the Rust addons
`callback-native` and `direct3d-native`, which follow the barcode addon's steps

- `bun run build:callback` and `bun run build:direct3d` build for this machine; run them
  before `bun run test` on a fresh checkout, and commit the `index.d.cts` they write
- `bun run build:callback:all` and `bun run build:direct3d:all` build both
  architectures, as CI and the publish workflow do
- `bun run build:native:x64` builds the barcode, callback and direct3d addons and
  the shell server for x64 only, for a consumer that links a checkout
- `bun run check:callback` and `bun run check:direct3d` are part of `bun run lint`; run
  `cargo deny check` in the crate after changing a dependency
- `bun run gen:barcode-notices` rewrites the notices of all three addons

## Licence

By contributing you agree that your work is under the licence of the folder it lands in: the Apache License 2.0
for the package (everything outside `ide/`), the GNU General Public License 3.0 for the editor plugins
(`ide/vscode`, `ide/webstorm-svelte`, `ide/shared`)
