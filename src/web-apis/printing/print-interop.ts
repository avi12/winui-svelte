import { WinGuid } from "@microsoft/dynwinrt";
import { InteropBase, managerForWindow, showForWindow } from "#src/win32/window-interop.js";
import type { WindowInterop } from "#src/win32/window-interop.js";
import { IID_PrintManager, PrintManager } from "#winui/windows/graphics/printing/PrintManager";

// IPrintManagerInterop (PrintManagerInterop.h).
function printInterop() {
  return {
    className: "Windows.Graphics.Printing.PrintManager",
    name: "IPrintManagerInterop",
    iid: WinGuid.parse("c5435a42-8d43-4e7b-a68a-ef311e392087"),
    base: InteropBase.INSPECTABLE,
    showName: "ShowPrintUIForWindowAsync",
    // IAsyncOperation<boolean>
    showResult: WinGuid.parse("cdb5efb3-5788-509d-9be1-71ccb8a3362a")
  } satisfies WindowInterop;
}

/**
 * The print manager of a window, which raises `PrintTaskRequested` when that
 * window's print dialog opens.
 *
 * @param hwnd - The window's handle.
 * @returns The manager.
 */
export function printManagerOf(hwnd: bigint) {
  return managerForWindow({
    interop: printInterop(),
    hwnd,
    wrapper: PrintManager,
    iid: IID_PrintManager
  });
}

/**
 * Opens the print dialog of a window.
 *
 * @param hwnd - The window's handle.
 */
export function showPrintUiForWindow(hwnd: bigint) {
  showForWindow({
    interop: printInterop(),
    hwnd
  });
}
