# Getting started

## Requirements

| | |
| --- | --- |
| OS | Windows 10 1809 (17763) or newer, Windows 11 |
| Runtime | Bun 1.4.5 or newer, or Node 24 or newer ([what differs under Bun](../../README.md#running-under-bun)) |
| Windows App SDK runtime | 2.7, installed on the machine. A missing runtime makes `initWindowsAppSdk` throw `WindowsAppRuntimeMissing`; the package does not install it (your app ships the installer and offers it) |
| Svelte | 5.51.1 to 5.58.1 (the peer range `5.51.1 - 5.58.1` is what `bun run check:svelte-matrix` proves; the package edits a few spots of Svelte's runtime and says so, naming the file and the release, when one no longer matches) |
| Vite | 8 (for the dev server and hot reload) |


## Running under Bun

The dev server, hot reload, `buildApp` and the built app run under Bun too,
with these differences

- A single executable is a stub that loads the built app from the folder
  beside it, compiled with `--compile-autoload-package-json` so that the native
  module resolves from that folder's `node_modules`:

  ```ts
  // stub.ts
  import path from "node:path";
  import { pathToFileURL } from "node:url";

  await import(pathToFileURL(path.join(path.dirname(process.execPath), "main.js")).href);
  ```

  ```sh
  bun build --compile --compile-autoload-package-json --windows-hide-console     stub.ts --outfile dist-app/app.exe
  ```

- Code that imports `.svelte` files from source with no dev server calls
  `registerSvelte()` from `winui-svelte/testing` and starts Bun with
  `--conditions=browser`
- The default app data folder is named after the running program, so it is
  `bun` where Node.js gives `node`; name it (`appDataFolder({ appName })`) in an
  app that keeps data there; saved window state does not carry over
- An idle window uses more processor time than under Node.js: the package's
  idle test measured a median of 4% of one core, against under 2%


Under Node, `buildApp`'s `executable` option makes the executable
([A single executable](../../API.md#a-single-executable))


## Quick start

The files below are the [hello example](https://github.com/avi12/winui-svelte/tree/main/examples/hello), run for real by
`examples/hello/run.ps1` (it flips the switch through UI Automation and edits
`App.svelte` to check hot reload)

`vite.config.ts` is one line of plugin:

<!-- hello/vite.config.ts:start -->

```ts
import { defineConfig } from "vite";
import { winuiSvelte } from "winui-svelte/vite";

export default defineConfig({
  plugins: [winuiSvelte()]
});
```

<!-- hello/vite.config.ts:end -->

`App.svelte` is the window's content
`bind:isOn` works on the component like
any Svelte binding:

<!-- hello/App.svelte:start -->

```svelte
<script lang="ts">
  import { StackPanel, TextBlock, ToggleSwitch } from "winui-svelte/components";

  let isOn = $state(true);
</script>

<StackPanel class="hello">
  <TextBlock class="title">Hello from WinUI</TextBlock>
  <ToggleSwitch header="Lights" bind:isOn />
  <TextBlock>
    {#if isOn}
      The lights are on
    {:else}
      The lights are off
    {/if}
  </TextBlock>
</StackPanel>

<style>
  .hello {
    gap: 12px;
    padding: 24px;
  }

  .title {
    font-size: 24px;
  }
</style>
```

<!-- hello/App.svelte:end -->

`main.ts` is the host: `startDev` (the package's `/dev` entry) starts the Windows
App SDK, the dev server and the window on its own thread, so that a saved file
updates the open window; the pieces it joins (`startModuleServer`,
`createWindowModuleRunner`, `runOnUiThread`) stay available for a host that
needs its own:

<!-- hello/main.ts:start -->

```ts
import { startDev } from "winui-svelte/dev";

// The host: it opens App.svelte in a window and keeps it live, so a saved
// file updates the open window.
//
//   bun main.ts

const WINDOW_WIDTH = 480;
const WINDOW_HEIGHT = 320;

process.exitCode = await startDev({
  root: import.meta.dirname,
  configFile: `${import.meta.dirname}/vite.config.ts`,
  component: "/App.svelte",
  window: {
    title: "Hello",
    size: {
      width: WINDOW_WIDTH,
      height: WINDOW_HEIGHT
    },
    isBackground: process.env["WINUI_SVELTE_BACKGROUND"] === "1"
  }
});
```

<!-- hello/main.ts:end -->

A Tauri or Electron app starts a file like this as its sidecar (a Node process the
framework owns), with `host: "stdio"` or a transport of its own; the component
then receives the framework's state as a `channel` prop (see the [dev loop in
API.md](https://github.com/avi12/winui-svelte/blob/main/API.md#dev-loop-winui-sveltedev) and the
[hosts section](https://github.com/avi12/winui-svelte/blob/main/API.md#hosts-tauri-electron-and-node))

```sh
bun main.ts
```

`node main.ts` does the same under Node.js

Edit the text in `App.svelte` and save: the window follows within a moment
Set `WINUI_SVELTE_BACKGROUND=1` to open the window without taking focus (for
scripts and captures)

State changes need no `flushSync`: the window's loop hands each WinUI message
to its handler with no JavaScript under it, so Node drains microtasks after
each one and Svelte's own flush runs
([experiment](https://github.com/avi12/winui-svelte/blob/main/examples/scheduling/README.md))


## Production build

The Quick start serves the window's modules from a Vite dev server, so Vite and
Svelte's compiler run at every start
A shipped app runs on plain Bun or Node from files built ahead of time:
`buildApp` (from `winui-svelte/vite`) compiles the components and the
package's own rune modules, bundles Svelte's browser runtime and the
package, and writes one self-contained file per entry

```ts
import path from "node:path";
import { buildApp } from "winui-svelte/vite";

await buildApp({
  root: import.meta.dirname,
  entries: {
    main: path.join(import.meta.dirname, "main.ts"),
    window: path.join(import.meta.dirname, "window.ts")
  },
  outDirectory: path.join(import.meta.dirname, "dist-app")
});
```

```sh
bun dist-app/main.js
```

- The entries are the host's main thread and the UI thread's worker file; each
  is a file of its own because the two are separate JavaScript realms
  The host starts the worker from the built file next to it:
  `new Worker(path.join(import.meta.dirname, "window.js"))`
- In the built `window.ts` the app's modules are plain imports
  (`await import("./App.svelte")` inside `runOnUiThread`, after the apartment
  is entered); there is no module runner and no timer for hot updates
- The output folder is self-contained: `buildApp` writes beside the bundles
  what the app reads at run time, so `bun dist-app/main.js` needs no
  `node_modules`, no copy of this package and no `@microsoft/dynwinrt` in your
  own dependencies; copy the whole folder to ship, and build on the
  architecture you ship for; a file that is not there is an error that names it
  - `node_modules/@microsoft/dynwinrt`: the native module, its JavaScript and
    the `.node` file of the architecture that builds, with `vcruntime140.dll`
    beside it
  - `bin/<arch>`: the Windows App SDK bootstrapper and the libraries WebView2
    and Win2D load by name; `initWindowsAppSdk()` finds them with no argument
  - `css/winui-resources.g.json`: the catalogue every `resources` prop reads
- `isMinified: true` is safe for the controls (a control is known by the tag
  it was registered under, not by its class name); leave it off for an app
  that draws with Win2D, whose overloads are found by parameter name, or
  that places a control with the raw `<host>` tag, which takes its type from
  the class's own name
- Minify is off by default because of what the saving costs: the production
  example's `window.js` is 20.7 MB plain and 10.8 MB minified, but removing
  whitespace and dead code without renaming leaves 17.5 MB, so the saving is
  the renaming, and renaming is what breaks a Win2D overload (found by the
  names of its parameters in the bindings' source) and the raw `<host>` tag
  (typed by the class's own name); an app that uses neither can turn it on
- A tray app that starts with no window uses `<Window isHidden>`: the window
  is created and never shown (the first show honors the prop), so there is no
  flash to hide afterwards; show it later with `restoreFromTray(handle)`, and
  hide it again with `hideToTray(handle)`
- `config` is merged over the Vite settings, for an `alias` or a plugin of
  your own

[`examples/production`](examples/production) is a host and a window built
this way, and `test/app/production-build.test.ts` builds it, plain and minified,
and runs it on a hidden desktop

### MSIX and package identity

`registerAppIdentity` and `packageApp` (also from `winui-svelte/vite`) turn the
built folder into an app with a package identity, through `winapp`
(add `@microsoft/winappcli` to your `devDependencies`)

```ts
import { packageApp } from "winui-svelte/vite";

await packageApp({
  appDirectory: "dist-app",
  packagePath: "release/my-app.msix",
  logo: "logo.png",
  identity: { name: "Contoso.MyApp", publisher: "CN=Contoso", version: "1.0.0.0" },
  displayName: "My app",
  publisherDisplayName: "Contoso",
  executableName: "my-app.exe",
  certificate: { thumbprint: process.env.SIGNING_THUMBPRINT }
});
```

A `share-target` extension makes the app receive shares, read with
`shareTargetActivation()` from `winui-svelte/app/activation`
Windows AI is in `winui-svelte/web-apis/built-in-ai`, as Chrome's
`LanguageModel`, `Summarizer` and `Rewriter`

Layouts, extensions and limits are in [`API.md`](API.md)


## Entry points

The published package ships `dist/`: the TypeScript compiled with its
declarations, and the Svelte files as source (with `types` and `svelte`
conditions on `exports`), which your Vite compiles (`winuiSvelte()`)

<details>
<summary>Every subpath of the package</summary>

| Specifier | What |
| --- | --- |
| `winui-svelte` | `control`, `withControl`, `mountControl`, `registerControls`, `dispatch` / `flush`, the value helpers |
| `winui-svelte/components` | every control as a component, and its props type; `xamlOf`, `goToState`, `installXaml` |
| `winui-svelte/enums` | every closed set a prop or option takes (`HorizontalAlignment`, `Backdrop`, `ThemeBrush`...), each a value and a type of one name ([`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#closed-sets-winui-svelteenums)) |
| `winui-svelte/win2d`, `/win2d/context-2d` | `Canvas` and the Win2D helpers; `createCanvas2D` and `Canvas2D`, a `CanvasRenderingContext2D` over Win2D (both opt-in) |
| `winui-svelte/win2d/manifest` | `win2dActivatableClasses`, the `AppxManifest.xml` fragment that lets a packaged app activate Win2D (a build-time helper) |
| `winui-svelte/state` | the window's side of host state |
| `winui-svelte/state/host` | a JavaScript host's side: `diff`, transports, message types |
| `winui-svelte/messaging` | `defineMessaging`: typed request and response messages over a transport, loadable in plain Node |
| `winui-svelte/messaging/web-view2`, `/messaging/page` | `webView2Transport` and the `WebView2` helpers (scripts, cookies, downloads, permissions, request filters, the DevTools protocol, trusted input, an environment and profile folder per control, recovery from a browser crash); the web page's end of the link, free of WinUI (both opt-in) |
| `winui-svelte/messaging/web-view2`, `/messaging/page` | `webView2Transport` and the `WebView2` helpers (scripts, cookies, downloads, permissions, request filters, the DevTools protocol, trusted input, an environment and profile folder per control, recovery from a browser crash); the web page's end of the link, free of WinUI (both opt-in) |
| `winui-svelte/vite` | `winuiSvelte()` for `vite.config.ts`; `startModuleServer()` for hot reload; `buildApp()` for the production bundle; `packageApp()` and `registerAppIdentity()` for MSIX and package identity |
| `winui-svelte/dev` | `startDev()`, one call that opens a component in a window and keeps it live as the files are saved |
| `winui-svelte/runner` | `createWindowModuleRunner()`, the window thread's side of the module server |
| `winui-svelte/window` | `runWindow`, `createWindow`, `startTimer`, `exitApplication`, `systemSettings` |
| `winui-svelte/thread` | `runOnUiThread`, the first call of the UI thread's worker |
| `winui-svelte/bootstrap` | `initWindowsAppSdk` (which also makes the process per-monitor DPI aware, and skips the bootstrapper in a packaged app that declares the runtime), `hasPackageIdentity`, `BootstrapMode`, `processDpiAwareness`, for the host's main thread |
| `winui-svelte/testing` | Runs `.svelte` files from source under Node.js or Bun, for tests |
| `winui-svelte/compile`, `/host`, `/keyed-list` | the compiler hook, the renderer, a keyed collection sync |
| `winui-svelte/element-animation` | `enableElementAnimation` (the Vite plugin calls it for you; Svelte's `transition:` and `animate:` run on WinUI) |
| `winui-svelte/attached-owners` | `preloadAttachedOwners` (the Vite plugin calls it for a component that names `canvasLeft`, `gridRow` and the like, so a placed control has its place at its first layout; a prop named nowhere needs the call by hand) |
| `winui-svelte/element-effects` | `enableElementEffects` (the Vite plugin calls it from a component that imports `blur` or `draw`): the blur transition blurs for real and `draw` measures a `path`, with Composition and Win2D |
| `winui-svelte/app` | single-instance handling over a named pipe, app notifications, `activateOrLaunch` to signal or start the app from another process, `startTray` to start the built `tray.js` once, `relaunch` and restart after a crash |
| `winui-svelte/app/recovery` | `createRecoveryState`: a schema-checked state staged on change, read back after a crash, a hang or a kill (opt-in; [`API.md`](API.md)) |
| `winui-svelte/app/activation` | `navigator.registerProtocolHandler`, `registerFileTypes`, `launchAtLogin` for the current user, and every start (link, file, sign-in, a later copy) as one typed `ActivationEvent`, in a package too (`packagedActivation`: a protocol address or a startup task, with the manifest snippets in the Packaged apps part of the API reference) (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#activation-winui-svelteappactivation)) |
| `winui-svelte/app/native-messaging` | `registerNativeMessagingHost` for Chrome, Edge, Brave and Chromium in the current user's registry, and `isInstanceRunning` in `winui-svelte/app` for a host to ask whether the app runs (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#native-messaging-host-winui-svelteappnative-messaging)) |
| `winui-svelte/win32` | A thin, unstable escape hatch for calling a Win32 function WinRT lacks: `bindDll`, `bind`, `hasPackageIdentity` and the memory helpers (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#win32-seam-winui-sveltewin32)) |
| `winui-svelte/app/jump-list` | Tasks in the taskbar button's right-click menu; a chosen task reaches `startActivation` as a `jumpList` event (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#jump-list-tasks-winui-svelteappjump-list)) |
| `winui-svelte/app/shell` | `trash` (Recycle Bin), `openWith`, `createShortcut`, `readShortcut`, `registerAppPath`; reveal and open stay in `winui-svelte/data-transfer` (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#shell-verbs-winui-svelteappshell)) |
| `winui-svelte/bindings/*` | Every bound WinRT and Windows App SDK class as it is named there, for the as-is kind (`winui-svelte/bindings/windows/storage/StorageFolder`) |
| `winui-svelte/web-apis`, `/web-apis/notification`, `/web-apis/media-devices`, `/web-apis/speech`, `/web-apis/media-session`, `/web-apis/images` | `installWebApis`, `installPermissions` and the Web APIs as opt-in installers: `Notification` over app notifications, media devices (cameras, and screen capture with `getDisplayMedia`, `ImageCapture` and `track.cropTo`), speech, the media session and image codecs (`createImageBitmap`, `ImageDecoder`, `toBlob`) (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#web-apis-winui-svelteweb-apis)) |
| `winui-svelte/data-transfer` | web-shaped drag and drop, `NativeFile`, pickers, the clipboard and the launcher (opt-in) |
| `winui-svelte/selection` | A lasso or rectangle selection as a pure state machine with its geometry, and `CroppedView`, which shows only a rectangle of a captured monitor (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#selection-overlay-winui-svelteselection)) |
| `winui-svelte/incremental` | `createIncrementalSource`: a list that loads its next batch as the user scrolls near the end, with idle, loading, error and done states, retry and cancel (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#incremental-loading-winui-svelteincremental)) |
| `winui-svelte/chrome/storage` | `ChromeStorage`: `chrome.storage` with `local`, `sync` (local fallback), `session` and `managed`, quotas and `onChanged`, backed by a JSON file in the app data folder (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#chrome-storage-winui-sveltechromestorage)) |
| `winui-svelte/chrome/permissions` | `ChromePermissions`: `chrome.permissions` (`getAll`, `contains`, `request`, `remove`, `onAdded`, `onRemoved`) over the Permissions API providers and the OS consent; the grants are saved in the app's data folder (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#chromepermissions-winui-sveltechromepermissions)) |
| `winui-svelte/chrome/context-menus` | `ChromeContextMenus`: `chrome.contextMenus` (`create`, `update`, `remove`, `removeAll`, `onClicked`; normal, checkbox, radio and separator items, `contexts`, `parentId`) drawn by the tray menu model, for the tray icon and a window's context flyout (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#chromecontextmenus-winui-sveltechromecontext-menus)) |
| `winui-svelte/downloads` | `Downloads`: `chrome.downloads` with the same names and shapes, and `fetchToFile` for `showSaveFilePicker` handles; streamed, resumable, with the Mark of the Web and optional taskbar progress (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#downloads-winui-sveltedownloads)) |
| `winui-svelte/security` | `protectData`, `unprotectData`, `wipe`: Windows DPAPI with no native addon, the same blobs as .NET `ProtectedData`, for API keys and sessions kept on disk (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#security-winui-sveltesecurity)) |
| `winui-svelte/web-apis/shape-detection` | `BarcodeDetector` (QR codes, EAN-13, EAN-8, UPC-A and Code 128, decoded natively off the calling thread) and `TextDetector`: the web's Shape Detection API over the OCR that ships with Windows; `detect` takes an `ImageBitmap`, `ImageData`, a canvas or a `Blob` and returns one `DetectedText` per line, plus extras for picking words off a frozen screen (`words` with their own boxes, `languages`, `region`, `TextDetector.availableOcrLanguages()`) (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#shape-detection-winui-svelteweb-apisshape-detection)) |
| `winui-svelte/progress/core` | The registry, `ProgressOperation`, `trackOperation` and `progressText` of `winui-svelte/progress` without `<TaskbarProgress />`: no Svelte component and no window code, for a tray-only process (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#trays-and-windows-are-independent)) |
| `winui-svelte/progress` | `ProgressOperation` (a promise, an `EventTarget` with `progress` and `loadend`, and reactive `value`), `ProgressRegistry`, `<TaskbarProgress />`, `trackOperation`; downloads, file reads and your own work report through it, scoped by group per window or tray icon (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#progress-winui-svelteprogress)) |
| `winui-svelte/chrome/runtime` | `Runtime`: `chrome.runtime` for a native app (manifest, messages and ports between the app's contexts, native messaging hosts, `onInstalled`, `onStartup`, `onSuspend`) (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#chrome-runtime-winui-sveltechromeruntime)) |
| `winui-svelte/chrome/notifications` | `ChromeNotifications`: `chrome.notifications` (`create`, `update`, `clear`, `getAll`, `getPermissionLevel`, `onClicked`, `onButtonClicked`, `onClosed`; basic, image, list and progress templates, buttons) over the web `Notification`, one notification pipeline (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#chrome-notifications-winui-sveltechromenotifications)) |
| `winui-svelte/chrome/commands` | `ChromeCommands`: `chrome.commands` (`getAll`, `onCommand`) with `suggested_key` shortcuts as global hotkeys (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#chrome-commands-winui-sveltechromecommands)) |
| `winui-svelte/chrome/action` | `ChromeAction`, `createChromeAction`: `chrome.action` (`setTitle`, `setIcon`, `setBadgeText`, `enable`, `disable`, `onClicked` and the getters) over the tray icon, the badge a tooltip suffix (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#chrome-action-winui-sveltechromeaction)) |
| `winui-svelte/i18n` | `createI18n`: reactive translation (`{name}` parameters, plural variants, locale fallback, `flowDirection`; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#translation-winui-sveltei18n)) |
| `winui-svelte/chrome/i18n` | `ChromeI18n`, `installLanguageDefaults`: `chrome.i18n` (`getMessage`, `getUILanguage`, `getAcceptLanguages`, `detectLanguage`) over the standard `_locales` folders with the locale fallback, and `navigator.language` and `Intl` defaults from the same source (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#chrome-i18n-winui-sveltechromei18n)) |
| `winui-svelte/chrome/install` | `installChromeApis`, `ChromeGlobal`: defines `globalThis.chrome` with exactly the namespace instances the app passes (`storage`, `runtime`, `permissions`, `contextMenus`, `commands`, `action`, `notifications`, `i18n`, `alarms`, `downloads`), so extension code runs unchanged (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#chrome-global-winui-sveltechromeinstall)) |
| `winui-svelte/chrome/system` | `createChromeSystem`: `chrome.system` (`cpu.getInfo`, `memory.getInfo`, `storage.getInfo`, `display.getInfo`, `display.onDisplayChanged`) over Node `os` and the display areas the web `screen` reads (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#chrome-system-winui-sveltechromesystem)) |
| `winui-svelte/chrome/windows` | `ChromeWindows`, `createChromeWindows`: `chrome.windows` (`create`, `get`, `getAll`, `getCurrent`, `getLastFocused`, `update`, `remove`, `onCreated`, `onRemoved`, `onFocusChanged`, `onBoundsChanged`) over the app's `WindowHandle`s (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#chrome-windows-winui-sveltechromewindows)) |
| `winui-svelte/input` | the web's pointer, wheel, key and focus events on any element (`enableInputEvents`), pointer capture, `activeElement`, `moveFocus`, `trapFocus` (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#input-events-and-focus-winui-svelteinput)) |
| `winui-svelte/media` | `bitmapImageOf`, `svgImageSourceOf`, `createMediaPlayer`: image sources and a windowless `MediaPlayer` (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#media-winui-sveltemedia)) |
| `winui-svelte/app/schedule` | `chrome.alarms` for Windows: `create`, `get`, `getAll`, `clear`, `clearAll`, `onAlarm` and `onStartup`, through Task Scheduler, waking the app when it is closed (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#alarms-winui-svelteappschedule)) |
| `winui-svelte/app/hotkeys` | `registerHotkey`: a system-wide key combination, heard in any app (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#global-hotkeys-winui-svelteapphotkeys)) |
| `winui-svelte/tray` | `TrayIcon`, `createTrayIcon`, `hideToTray`: a notification-area icon (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#system-tray-winui-sveltetray)) |
| `winui-svelte/tray/menu` | `resolveMenu`, `defineMenu`, `describeMenu`: one pure tray-menu model, from a simple menu to a long one, with levels and a profile the user edits (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#one-tray-menu-for-every-renderer-winui-sveltetraymenu)) |
| `winui-svelte/tray/menu/svelte` | `TrayMenu`, `TrayMenuItem`, `TrayMenuSubmenu`, `TrayMenuSeparator`, `TrayMenuHeader`: the tray menu model written as markup inside `<TrayIcon>`, drawn as a native `MenuFlyout`; `TrayMenuEditor`: the settings control where the user picks how much of the menu shows (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#the-tray-menu-in-a-window-winui-sveltetraymenusvelte), [editor](https://github.com/avi12/winui-svelte/blob/main/API.md#letting-the-user-customize-the-tray-menu)) |
| `winui-svelte/tray/standalone` | `createStandaloneTray`: a notification-area icon and a native popup menu, the model of `winui-svelte/tray/menu` (levels and a user profile when you pass `resolve: resolveMenu`; balloons, `bounds` and a light and dark icon pair when you pass `balloons`, `bounds` and `themedIcon` in `extras`), in a plain Node process, with no window, no WinUI and no components, that starts or signals the full app; `defineTray` for `entrypoints/tray.ts`, or the menu as markup in `entrypoints/tray.svelte`, lowered at build with no Svelte runtime: a tray the build bundles apart so the app never imports it (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#tray-with-no-window-winui-sveltetraystandalone), [entrypoint](https://github.com/avi12/winui-svelte/blob/main/API.md#tray-as-an-entrypoint-entrypointstrayts)) |
| `winui-svelte/notice` | `showNotice`: a message box with no window or app, for a check that ends a run before it starts (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#notice-with-no-app-winui-sveltenotice)) |
| `winui-svelte/window/taskbar` | `handle.taskbar`: a progress bar, an overlay icon or badge, flashing and the thumbnail's tooltip and clip on the window's taskbar button, and the unpackaged `setAppBadge` fallback (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#taskbar-button-winui-sveltewindowtaskbar)) |
| `winui-svelte/window/foreground` | `trackForeground`: which app is in front, event driven, ignoring the shell and the app's own windows, and `bringWindowToFront` for another app's window (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#following-the-foreground-app-winui-sveltewindowforeground)) |
| `winui-svelte/window/message-hooks` | `addMessageHook`: the messages posted to the UI thread's windows, before the windows get them (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md)) |
| `winui-svelte/window/properties` | `setWindowProperty`: one value in the property store the shell reads from a window (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md)) |
| `winui-svelte/forms` | `Form`, `FormField` and the attachments that join a control to a form by name, with HTML's constraint validation and zod (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#forms-winui-svelteforms)) |
| `winui-svelte/store` | `getAppLicense`, `watchLicense`, `checkForUpdates`, `watchPackages`, `getStartupTask`: the Store licence, updates, package events and startup task, answering `hasPackage: false` outside a package (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#store-and-package-winui-sveltestore)) |
| `winui-svelte/accessibility`, `/accessibility/audit` | `announce` and `liveRegion` say a change to a screen reader (`aria-live`, `role="alert"`) over UI Automation notifications; `auditAccessibility` checks a window for unnamed buttons, unlabeled inputs, duplicate access keys and low contrast (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#accessibility-winui-svelteaccessibility)); `auditComponent` in `/accessibility/audit/headless` runs the layout-free rules with no window) |
| `winui-svelte/direct3d` | `createDirect3DContext`: HLSL pipelines drawn into a `SwapChainPanel` (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#direct3d-winui-sveltedirect3d)) |
| `winui-svelte/native-callback` | `createNativeCallback`: a JavaScript function as a window procedure, hook or enumeration callback (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#native-callbacks-winui-sveltenative-callback)) |
| `winui-svelte/island` | `createXamlIsland`: a component inside an existing window, of this or another process (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#xaml-islands-winui-svelteisland)) |
| `winui-svelte/automation` | `createUiaWorker` and `withUiaClient` read the exact text and headings of another window over UI Automation (a worker with a hard deadline, so a hung app cannot stall yours); [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#ui-automation-client-winui-svelteautomation) |
| `winui-svelte/devices`, `/devices/enumeration`, `/devices/input`, `/devices/bluetooth`, `/devices/printers`, `/devices/power`, `/devices/network`, `/devices/audio`, `/devices/display`, `/devices/gamepad`, `/devices/sensors` | device enumeration, input devices, Bluetooth, printers, power, network, displays, audio, gamepads, sensors: Windows' own device APIs as runes (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#windows-devices-winui-sveltedevices)) |
| `winui-svelte/implicit-layout-animation` | `implicitLayoutAnimation`, `LayoutEasing`: the children of a panel slide to their new places when the layout moves them |
| `winui-svelte/settings` | `SettingsCard`, `SettingsExpander`: Fluent settings cards after the Community Toolkit's |
| `winui-svelte/scroll-timeline` | `installScrollTimeline`: `ScrollTimeline`, `ViewTimeline` and `element.animate(keyframes, { timeline })` over Composition (opt-in) |
| `winui-svelte/view-transitions` | `installViewTransitions`: `document.startViewTransition` over WinUI's connected animations, paired by `view-transition-name` (opt-in) |
| `winui-svelte/dialogs` | `installDialogs`, `showDialog`: `alert`, `confirm` and `prompt` over WinUI's `ContentDialog`, as promises, in the window activated last (opt-in) |
| `winui-svelte/connected-animation` | `connectElement` and `startConnected`, WinUI's connected animation between pages |
| `winui-svelte/composition` | `animateOnCompositor`, `compositorAnimation`, `visualReference`, `createPropertySet` and springs: typed expression and spring animations the compositor runs off the UI thread (opt-in; [`API.md`](https://github.com/avi12/winui-svelte/blob/main/API.md#composition-animations-winui-sveltecomposition)) |
| `winui-svelte/css/transform`, `/css/animation`, `/css/scroll-timeline`, `/css/typography`, `/css/visual-states`, `/css/effects`, `/css/filter`, `/css/clip`, `/css/focus`, `/css/surface`, `/css/shadow`, `/css/position`, `/css/sticky`, `/css/container`, `/css/queries`, `/css/environment`, `/css/compat`, `/css/resources`, `/css/view-transition` | the opt-in CSS groups: 2D transform, animations, OpenType typography, the state brushes of a Button, aspect ratio, filters and masks, clip shapes, focus visuals, surfaces and Composition shadows, position and inset, media and container queries, media preferences and display features, browser-stylesheet properties, theme resources, view transition names ([`src/css/API.md`](https://github.com/avi12/winui-svelte/blob/main/src/css/API.md)) |
| `winui-svelte/css/background`, `/css/background-layers`, `/css/border-image`, `/css/object-fit`, `/css/svg-geometry`, `/css/border-sides`, `/css/sizing`, `/css/overflow-clip`, `/css/grid-flow`, `/css/anchor-position`, `/css/text-lines`, `/css/web-fonts`, `/css/transform-3d`, `/css/motion-path`, `/css/transition-easing`, `/css/scroller`, `/css/into-view`, `/css/scrollbar-color`, `/css/touch`, `/css/inert`, `/css/window-drag`, `/css/states`, `/css/parts`, `/css/container-states`, `/css/layers` | the rest of them, which the build imports by itself where a style needs one: images and layers, borders and sizes, grids that place their children, anchors, 3D and motion paths, scrolling, states and parts of controls, style and scroll-state queries ([what CSS is taken](https://github.com/avi12/winui-svelte/blob/main/src/css/SUPPORT.md)) |
| `winui-svelte/ecmascript`, `/ecmascript/text-imports` | `installBuiltIns`: the finished JavaScript built-ins the running engine lacks (opt-in), and the types of a text import ([JavaScript](https://github.com/avi12/winui-svelte/blob/main/docs/guide/javascript.md)) |
| `winui-svelte/css`, `/css/vite`, `/css/sheet-module`, `/css/gradients`, `/css/conic-gradient`, `/css/shape`, `/css/control`, `/css/stylesheet` | the CSS runtime, its Vite plugin, the sheet module compiler, the gradient parser a sheet with a gradient imports, the painter of a conic one and the type declaration for a `.css` import ([`src/css/API.md`](https://github.com/avi12/winui-svelte/blob/main/src/css/API.md)) |
| `winui-svelte/preprocess`, `winui-svelte/stylelint`, `winui-svelte/vscode-css-data.json` | the editor side of the CSS: a Svelte preprocessor, a stylelint rule and VS Code custom data, all from the same validator and tables, so the editor, the linter and the build say the same thing ([`src/css/API.md`](https://github.com/avi12/winui-svelte/blob/main/src/css/API.md#diagnostics-in-the-editor-the-linter-and-the-build)) |

</details>

### Source maps

<details>
<summary>Source maps in the package and in Node</summary>

Every compiled file ships with its source map, and the TypeScript they point at
is in the package (`node_modules/winui-svelte/src`), so your IDE opens the
implementation instead of the declaration: Go to Definition on a
`.d.ts` lands in the `.ts` (declaration maps), and the debugger and your
bundler's production source maps step through the original code
In a Node
process that runs the compiled files, start Node with `--enable-source-maps` so
stack traces name the TypeScript lines
The dev server maps the components it
compiles for you; a component compiled through `compileSvelte` (tests,
`winui-svelte/compile`) ends with an inline map of its own

</details>
