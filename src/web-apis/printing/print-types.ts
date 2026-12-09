import type { CanvasDrawingSession } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";

/** How a print dialog ended. */
export const PrintOutcome = {
  SUBMITTED: "submitted",
  CANCELED: "canceled",
  FAILED: "failed",
  ABANDONED: "abandoned"
} as const;
/** One of the {@link PrintOutcome} values. */
export type PrintOutcome = typeof PrintOutcome[keyof typeof PrintOutcome];

/** The paper chosen in the dialog, in device independent pixels (96 per inch). */
export interface PrintLayout {
  readonly width: number;
  readonly height: number;

  /** The part of the paper the printer can mark. */
  readonly printableArea: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

/** One page to draw. */
export interface PrintPage extends PrintLayout {
  /** The first page is 1. */
  readonly pageNumber: number;

  /** The Win2D session to draw the page with. It is closed for you. */
  readonly session: CanvasDrawingSession;
}

/** The pages an app prints; it draws them itself, for the preview and for the printer. */
export interface PrintContent {
  /** The name of the print job. */
  readonly title: string;

  /** The number of pages, or a count that depends on the paper. */
  readonly pageCount: number | ((layout: PrintLayout) => number);
  readonly draw: (page: PrintPage) => void;
}

/** The window the print dialog opens from: a `WindowHandle` or the native `Window`. */
export interface PrintWindow {
  readonly appWindow: {
    readonly id: {
      readonly value: bigint;
    };
  };
}

/** What shows the dialog; Windows by default. */
export type PrintHost = (options: {
  window: PrintWindow;
  content: PrintContent;
}) => Promise<PrintOutcome>;
