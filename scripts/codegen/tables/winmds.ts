// The winmd the components are read from; the rest only resolve the types
// their properties name.
export const COMPONENT_WINMD = "Microsoft.UI.Xaml.winmd";

export const referenceWinmds = [
  "Microsoft.UI.Text.winmd",
  "Microsoft.UI.winmd",
  "Microsoft.Foundation.winmd",
  "Microsoft.Graphics.winmd",
  "Microsoft.Web.WebView2.Core.winmd",
  "Windows.Foundation.FoundationContract.winmd",
  "Windows.Foundation.UniversalApiContract.winmd"
];

/**
 * Packages beyond WinUI whose controls become components too: the winmd they
 * are read from (an entry of extraPackages), the namespace they live in, the
 * folder of src/components/generated and subpath export they are written to,
 * and the classes that become components (the rest of the winmd is reached
 * through bindings and the drawing API). Their parents are WinUI's levels.
 */
export const componentWinmds = [
  {
    winmd: "Microsoft.Graphics.Canvas.winmd",
    namespace: "Microsoft.Graphics.Canvas",
    folder: "win2d",
    classes: [
      "Microsoft.Graphics.Canvas.UI.Xaml.CanvasAnimatedControl",
      "Microsoft.Graphics.Canvas.UI.Xaml.CanvasControl",
      "Microsoft.Graphics.Canvas.UI.Xaml.CanvasSwapChainPanel",
      "Microsoft.Graphics.Canvas.UI.Xaml.CanvasVirtualControl"
    ]
  }
];

// Classes whose bindings scripts/bindings/after-winapp.ts makes after winapp's
// run (`bun run bindings`), so they stay out of the list winapp is given: WebView2's
// events name Microsoft.Web.WebView2.Core types, and winapp passes that winmd to
// dynwinrt-codegen neither to emit nor to resolve against; the swap chain panels
// reach Microsoft.UI.Input.PointerEventArgs and Windows.UI.Core.PointerEventArgs
// in one pass, where the second names the latter differently from the first, and
// makes no trouble in a pass of its own. All in the controls namespace.
export const bindingsAfterWinapp = new Set([
  "Microsoft.UI.Xaml.Controls.SwapChainPanel",
  "Microsoft.UI.Xaml.Controls.WebView2"
]);

// The Windows metadata the winui-svelte/devices classes are in.
export const DEVICES_WINMD = "Windows.Foundation.UniversalApiContract.winmd";

/** How an extra package's classes reach the bindings. */
export const BindingScope = {
  // The classes of bindingsAfterWinapp, emitted with the Microsoft.UI.Xaml metadata.
  LISTED: "listed",
  // Every namespace of the package's own winmd.
  WHOLE_PACKAGE: "whole-package"
} as const;

export type BindingScope = typeof BindingScope[keyof typeof BindingScope];

/**
 * The NuGet packages beyond the Windows App SDK that winapp.yaml restores and
 * scripts/bindings/after-winapp.ts makes bindings for (winapp's own run cannot
 * pass their metadata): the one table that script and the build both read.
 * `libraries` are the native files the package ships per architecture;
 * `restoredLibrary` is set when winapp does not copy the library to .winapp/bin
 * itself, and says where in the package it is.
 */
export const extraPackages: {
  name: string;
  winmd: string;
  scope: BindingScope;
  libraries: string[];
  restoredLibrary?: {
    file: string;
    runtimeFolder: string;
  };
}[] = [
  {
    name: "WebView2",
    winmd: "Microsoft.Web.WebView2.Core.winmd",
    scope: BindingScope.LISTED,
    libraries: ["WebView2Loader.dll", "Microsoft.Web.WebView2.Core.dll"],
    restoredLibrary: {
      file: "Microsoft.Web.WebView2.Core.dll",
      runtimeFolder: "native_uap"
    }
  },
  {
    name: "Win2D",
    winmd: "Microsoft.Graphics.Canvas.winmd",
    scope: BindingScope.WHOLE_PACKAGE,
    libraries: ["Microsoft.Graphics.Canvas.dll"]
  }
];

// Exports of the bindings that are not metadata types: the generic
// instantiations the conversions name, under the `alias` where the generated
// name carries a hash.
export const extraBindings: {
  name: string;
  alias?: string;
  module: string;
}[] = [
  {
    name: "IReference_Boolean",
    module: "#winui/windows/foundation/IReference_Boolean"
  },
  {
    name: "IReference_Double",
    module: "#winui/windows/foundation/IReference_Double"
  },
  {
    name: "IReference_WindowsFoundationTimeSpan_g75cd585a528e9bb3",
    alias: "IReference_TimeSpan",
    module: "#winui/windows/foundation/IReference_WindowsFoundationTimeSpan_g75cd585a528e9bb3"
  },
  {
    name: "IReference_WindowsFoundationDateTime_g49e2fdd1bcf351db",
    alias: "IReference_DateTime",
    module: "#winui/windows/foundation/IReference_WindowsFoundationDateTime_g49e2fdd1bcf351db"
  },
  {
    name: "IReference_WindowsFoundationPoint_g401c6a14650e6826",
    alias: "IReference_Point",
    module: "#winui/windows/foundation/IReference_WindowsFoundationPoint_g401c6a14650e6826"
  },
  {
    name: "IReference_WindowsFoundationRect_g7d5f48bd5717ecb2",
    alias: "IReference_Rect",
    module: "#winui/windows/foundation/IReference_WindowsFoundationRect_g7d5f48bd5717ecb2"
  },
  // The list components hold their keys in a vector of boxed values (in a
  // vector of groups, a grouped list's), and
  // narrow the controls WinUI hands back (projectAs).
  {
    name: "IVector_Object",
    module: "#winui/windows/foundation/collections/IVector_Object"
  },
  {
    name: "IObservableVector_Object",
    module: "#winui/windows/foundation/collections/IObservableVector_Object"
  },
  {
    name: "projectAs",
    module: "#winui/lifetime"
  }
];
