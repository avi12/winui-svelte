import { CELL_HEIGHT, CELL_WIDTH, CELLS, placeOf, STAGE } from "./cells.ts";
import type { Cell } from "./cells.ts";
import { pathGeometryOf } from "#src/components/convert/path-data.js";
import { borderImageGroups } from "#src/css/decoration/border-image.js";
import { cursorGroups } from "#src/css/controls/cursor.js";
import { objectGroups } from "#src/css/controls/object-fit.js";
import { clipGroups } from "#src/css/decoration/clip.js";
import { visualEffectGroups } from "#src/css/decoration/filter.js";
import { shadowGroups } from "#src/css/decoration/shadow.js";
import { shapeGroups } from "#src/css/decoration/shape.js";
import { surfaceGroups } from "#src/css/decoration/surface.js";
import { svgGeometryGroups } from "#src/css/decoration/svg-geometry.js";
import { overflowClipGroups } from "#src/css/layout/boxes/overflow-clip.js";
import { registerPropertyGroups, registerStyleSheet, styledElement } from "#src/css/runtime/runtime.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { errorsOf, translateStyleSheet } from "#src/css/translate/translate.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { exitApplication, runWindow } from "#src/window/application/application.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import { runOnUiThread } from "#src/window/bootstrap/thread.js";
import { Uri } from "#winui/windows/foundation/Uri";
import { Border } from "#winui/microsoft/ui/xaml/controls/Border";
import { Canvas } from "#winui/microsoft/ui/xaml/controls/Canvas";
import { Image } from "#winui/microsoft/ui/xaml/controls/Image";
import { SolidColorBrush } from "#winui/microsoft/ui/xaml/media/SolidColorBrush";
import { BitmapImage } from "#winui/microsoft/ui/xaml/media/imaging/BitmapImage";
import { Ellipse } from "#winui/microsoft/ui/xaml/shapes/Ellipse";
import { Path } from "#winui/microsoft/ui/xaml/shapes/Path";
import { Rectangle } from "#winui/microsoft/ui/xaml/shapes/Rectangle";
import { IUIElementProtected } from "#winui/microsoft/ui/xaml/IUIElementProtected";
import { Window } from "#winui/microsoft/ui/xaml/Window";
import { createInterface } from "node:readline";
import { isMainThread, parentPort, Worker } from "node:worker_threads";

// The cells in a window of their own process, styled by the CSS runtime from
// the sheets the build makes: no Svelte and no module server. It answers
// `stats` with the display scale, takes every class off and puts it back on
// `restyle`, and closes on `close`.

const WINDOW_MARGIN = 60;
const OFF_SCREEN = -8000;
const BARE_MILLISECONDS = 600;
const UNCLIPPED = ".unclipped { clip-path: none; corner-shape: round }";
// What no JavaScript holds is let go of: the window, which ends the application, and the controls the CSS runtime follows
const held: object[] = [];
const controls: object[] = [];
const styled: ReturnType<typeof styledElement>[] = [];

function made(cell: Cell) {
  switch (cell.type) {
    case "ellipse":
      return new Ellipse();
    case "image": {
      const image = new Image();
      image.source = new BitmapImage(new Uri(cell.source ?? ""));
      return image;
    }
    case "path": {
      const path = new Path();
      const geometry = pathGeometryOf(cell.data ?? "");
      if (geometry !== null && cell.data !== undefined) {
        path.data = geometry;
      }

      return path;
    }
    case "rectangle":
      return new Rectangle();
    default: {
      const border = new Border();
      border.width = CELL_WIDTH;
      border.height = CELL_HEIGHT;
      return border;
    }
  }
}

function setEveryClass(classesOf: (iCell: number) => string) {
  for (const [iCell, element] of styled.entries()) {
    element.setClasses(classesOf(iCell));
  }
}

// The clips alone go first, then every class, and then they come back.
function restyle() {
  const steps = [
    () => setEveryClass(iCell => `cell${iCell} unclipped`),
    () => setEveryClass(() => ""),
    () => setEveryClass(iCell => `cell${iCell}`),
    () => parentPort?.postMessage({ kind: "restyled" })
  ];
  for (const [iStep, step] of steps.entries()) {
    setTimeout(step, iStep * BARE_MILLISECONDS);
  }
}

function open() {
  registerPropertyGroups([
    ...borderImageGroups(),
    ...clipGroups(),
    ...visualEffectGroups(),
    ...objectGroups(),
    ...overflowClipGroups(),
    ...cursorGroups(),
    ...shadowGroups(),
    ...shapeGroups(),
    ...surfaceGroups(),
    ...svgGeometryGroups()
  ]);
  const { sheet, diagnostics } = translateStyleSheet({
    file: "cells.svelte",
    css: CELLS.map(({ type, css }, iCell) => `${type}.cell${iCell} { ${css} }`).concat(UNCLIPPED).join("\n"),
    resources: loadWinuiCatalogue()
  });
  const errors = errorsOf({ diagnostics });
  if (errors.length > 0) {
    throw new Error(errors.map(({ message }) => message).join("; "));
  }

  registerStyleSheet(sheet);
  const stage = new Canvas();
  stage.width = STAGE.width;
  stage.height = STAGE.height;
  stage.background = new SolidColorBrush({
    a: 255,
    r: 255,
    g: 0,
    b: 0
  });
  const window = new Window();
  window.content = stage;
  held.push(window);
  for (const [iCell, cell] of CELLS.entries()) {
    const control = made(cell);
    const { x, y } = placeOf(iCell);
    Canvas.setLeft(control, x);
    Canvas.setTop(control, y);
    stage.children.append(control);
    controls.push(control);
    const element = styledElement({
      control,
      elementType: cell.type,
      refreshText: () => undefined
    });
    element.setClasses(`cell${iCell}`);
    styled.push(element);
  }

  window.appWindow.moveAndResize({
    x: OFF_SCREEN,
    y: 0,
    width: 2 * STAGE.width,
    height: 2 * (STAGE.height + WINDOW_MARGIN)
  });
  window.appWindow.show(false);
  parentPort?.on("message", (line: string) => {
    const isClosing = line.includes("close");
    if (isClosing) {
      exitApplication();
      return;
    }

    const isRestyling = line.includes("restyle");
    if (isRestyling) {
      restyle();
      return;
    }

    parentPort?.postMessage({
      kind: "stats",
      cursors: controls.filter(control => IUIElementProtected.from(read(control, "_obj")).protectedCursor !== null).length,
      scale: stage.xamlRoot?.rasterizationScale ?? 1
    });
  });
}

if (isMainThread) {
  initWindowsAppSdk();
  const worker = new Worker(new URL(import.meta.url));
  worker.on("message", message => process.stdout.write(`${JSON.stringify(message)}\n`));
  worker.on("error", error => {
    process.stderr.write(`${error.stack ?? String(error)}\n`);
    process.exit(1);
  });
  worker.on("exit", code => process.exit(code));
  createInterface({ input: process.stdin }).on("line", line => worker.postMessage(line));
} else {
  await runOnUiThread(() => runWindow({ onStart: open }));
}
