import { createPrintDocument } from "./print-document.ts";
import { printManagerOf, showPrintUiForWindow } from "./print-interop.ts";
import { PrintOutcome } from "./print-types.ts";
import type { PrintHost } from "./print-types.ts";
import { IPrintDocumentSource } from "#winui/windows/graphics/printing/IPrintDocumentSource";
import { PrintManager } from "#winui/windows/graphics/printing/PrintManager";
import { PrintTaskCompletion } from "#winui/windows/graphics/printing/PrintTaskCompletion";

function outcomeOf(completion: PrintTaskCompletion) {
  switch (completion) {
    case PrintTaskCompletion.Submitted: {
      return PrintOutcome.SUBMITTED;
    }

    case PrintTaskCompletion.Canceled: {
      return PrintOutcome.CANCELED;
    }

    case PrintTaskCompletion.Failed: {
      return PrintOutcome.FAILED;
    }

    default: {
      return PrintOutcome.ABANDONED;
    }
  }
}

/** Windows' own print dialog, with the pages drawn through Win2D. */
export function showWindowsPrintDialog({ window, content }: Parameters<PrintHost>[0]) {
  const isSupported = PrintManager.isSupported();
  if (!isSupported) {
    throw new Error("this version of Windows has no print dialog for apps");
  }

  const hwnd = window.appWindow.id.value;
  const document = createPrintDocument(content);
  const manager = printManagerOf(hwnd);
  return new Promise<PrintOutcome>((resolve, reject) => {
    const stop = manager.onPrintTaskRequested((_sender, args) => {
      const task = args.request.createPrintTask(content.title, source => {
        source.setSource(IPrintDocumentSource.from(document));
      });
      task.onCompleted((_task, completed) => {
        finish();
        resolve(outcomeOf(completed.completion));
      });
    });
    function finish() {
      stop();
      document.close();
    }

    try {
      showPrintUiForWindow(hwnd);
    } catch (error) {
      finish();
      reject(error);
    }
  });
}
