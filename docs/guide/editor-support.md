# Editor support

## Editor support

Two optional add-ons for `.svelte` files, one for each editor:

- previews and completions for icon names, colours and installed fonts, also for `FluentGlyph.` and `SystemFont.`
  members, with the same preview in the completion popup; icon and colour names join the IDE's own row of the same
  name instead of adding a second one
- the `cursor:` keywords in a stylesheet, a `<style>` block or a `style=` attribute show the WinUI cursor in the
  documentation of the IDE's own row
- a small drawing of the mouse cursor beside the keyword of `cursor: x` (in a `<style>` block, a `style=` attribute
  or a `style:cursor` directive), larger in the popup; the *Cursor shape* switch in the settings turns it off
- previews of the pictures an `icon` or image `source` points to (tray menu
  items, tray icons, thumbnail buttons, `Image`): `.ico`, `.png`, `.svg`,
  `.jpg`, `.gif`, `.bmp`, with the light and dark taskbar pictures side by
  side; remote pictures only when you turn them on; in such a prop the completion lists the project's picture files
  relative to the document, each with its image (WebStorm plugin)
- Alt+Enter on a component's prop converts it to the CSS that sets the same
  value

| Editor | Download | Install |
| --- | --- | --- |
| VS Code | `winui-svelte-vscode-<version>.vsix`, or [the Visual Studio Marketplace page](https://marketplace.visualstudio.com/items?itemName=Avi.winui-svelte-vscode) | `code --install-extension winui-svelte-vscode-0.0.1.vsix`, or the Extensions view, the `...` menu, Install from VSIX |
| WebStorm | `winui-svelte-webstorm-<version>.zip`, or [the JetBrains Marketplace page](https://plugins.jetbrains.com/plugin/35835-winui-svelte) | Settings, Plugins, the gear, Install Plugin from Disk |

Both files are assets of the `editors-v*` releases, on their own tags apart
from the package's: [open the editors releases](https://github.com/avi12/winui-svelte/releases?q=editors-v)
and take the newest
