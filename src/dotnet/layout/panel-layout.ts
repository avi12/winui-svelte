import { readSize, writeSize } from "./layout-codec.ts";
import type { LayoutChild, PanelLayout } from "./layout-types.ts";
import { loadedDotnetLibraries } from "#src/dotnet/loading/libraries.js";
import { reportUiError } from "#src/runtime/ui-errors.js";
import { projectAs } from "#winui/lifetime";
import { Panel } from "#winui/microsoft/ui/xaml/controls/Panel";
import type { UIElement } from "#winui/microsoft/ui/xaml/UIElement";

const PANEL_TYPE = "WinuiSvelte.Dotnet.ScriptPanel";
const ERROR_ORIGIN = "LayoutPanel";

function childOf(element: UIElement) {
  const child: LayoutChild = {
    element,
    measure(available) {
      element.measure(available);
      return element.desiredSize;
    },
    desiredSize: () => element.desiredSize,
    arrange: place => element.arrange(place)
  };
  return child;
}

function childrenOf(panel: Panel) {
  const { children } = panel;
  return Array.from({ length: children.size }, (_, i) => childOf(children.getAt(i)));
}

/** A panel that lays out by the latest layout given to `update`. */
export function createLayoutPanel(initial: PanelLayout) {
  const libraries = loadedDotnetLibraries();
  const control = libraries.create(PANEL_TYPE);
  const panel = projectAs(control.element, Panel);
  let layout = initial;

  // An exception must not travel back into .NET.
  function guarded({ run, fallback }: {
    readonly run: () => string;
    readonly fallback: string;
  }) {
    try {
      return run();
    } catch (error) {
      reportUiError({
        error,
        origin: ERROR_ORIGIN
      });
      return fallback;
    }
  }

  libraries.setPanelLayout({
    element: control.element,
    measure: request => guarded({
      run: () => writeSize(
        layout.measure({
        available: readSize(request),
        children: childrenOf(panel)
      })
      ),
      fallback: writeSize({
        width: 0,
        height: 0
      })
    }),
    arrange: request => guarded({
      run() {
        layout.arrange({
          final: readSize(request),
          children: childrenOf(panel)
        });
        return request;
      },
      fallback: request
    })
  });

  return {
    panel,
    update(next: PanelLayout) {
      layout = next;
      panel.invalidateMeasure();
      panel.invalidateArrange();
    }
  };
}
