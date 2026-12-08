import type { PrintContent, PrintLayout } from "./print-types.ts";
import { win2dFailureMessage } from "#src/win2d/activation-failure.js";
import { CanvasPrintDocument } from "#winui/microsoft/graphics/canvas/printing/CanvasPrintDocument";
import type { PrintTaskOptions } from "#winui/windows/graphics/printing/PrintTaskOptions";

function layoutOf(options: PrintTaskOptions) {
  const { pageSize, imageableRect } = options.getPageDescription(1);
  return {
    width: pageSize.width,
    height: pageSize.height,
    printableArea: imageableRect
  } satisfies PrintLayout;
}

function pageCountOf({ content, layout }: {
  content: PrintContent;
  layout: PrintLayout;
}) {
  const { pageCount } = content;
  return typeof pageCount === "function" ? pageCount(layout) : pageCount;
}

/**
 * The Win2D print document that paints `content` as the preview and the printed pages.
 *
 * @param content - The pages.
 * @returns The document; close it when the print task ends.
 */
export function createPrintDocument(content: PrintContent) {
  let document: CanvasPrintDocument;
  try {
    document = new CanvasPrintDocument();
  } catch (error) {
    const message = win2dFailureMessage(error);
    throw message === null ? error : new Error(message, { cause: error });
  }

  document.onPrintTaskOptionsChanged((_sender, args) => {
    document.setPageCount(
      pageCountOf({
        content,
        layout: layoutOf(args.printTaskOptions)
      })
    );
  });
  document.onPreview((_sender, args) => {
    content.draw({
      ...layoutOf(args.printTaskOptions),
      pageNumber: args.pageNumber,
      session: args.drawingSession
    });
  });
  document.onPrint((_sender, args) => {
    const layout = layoutOf(args.printTaskOptions);
    const count = pageCountOf({
      content,
      layout
    });
    for (let pageNumber = 1; pageNumber <= count; pageNumber++) {
      const session = args.createDrawingSession();
      try {
        content.draw({
          ...layout,
          pageNumber,
          session
        });
      } finally {
        session.close();
      }
    }
  });
  return document;
}
