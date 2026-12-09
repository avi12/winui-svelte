import { WinGuid } from "@microsoft/dynwinrt";
import { InteropBase, managerForWindow, showForWindow } from "#src/win32/window-interop.js";
import type { WindowInterop } from "#src/win32/window-interop.js";
import {
  DataTransferManager,
  IID_DataTransferManager
} from "#winui/windows/application-model/data-transfer/DataTransferManager";

// IDataTransferManagerInterop (shobjidl_core.h).
function shareInterop() {
  return {
    className: "Windows.ApplicationModel.DataTransfer.DataTransferManager",
    name: "IDataTransferManagerInterop",
    iid: WinGuid.parse("3a3dcd6c-3eab-43dc-bcde-45671ce800c8"),
    base: InteropBase.UNKNOWN,
    showName: "ShowShareUIForWindow"
  } satisfies WindowInterop;
}

/**
 * The share manager of a window (`GetForWindow`), which is what raises
 * `DataRequested` when that window's share pane opens.
 *
 * @param hwnd - The window's handle.
 * @returns The manager.
 */
export function dataTransferManagerOf(hwnd: bigint) {
  return managerForWindow({
    interop: shareInterop(),
    hwnd,
    wrapper: DataTransferManager,
    iid: IID_DataTransferManager
  });
}

/**
 * Opens the share pane of a window (`ShowShareUIForWindow`).
 *
 * @param hwnd - The window's handle.
 */
export function showShareUiForWindow(hwnd: bigint) {
  showForWindow({
    interop: shareInterop(),
    hwnd
  });
}
