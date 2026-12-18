import { GraphicsCaptureAccess } from "#winui/windows/graphics/capture/GraphicsCaptureAccess";
import { GraphicsCaptureAccessKind } from "#winui/windows/graphics/capture/GraphicsCaptureAccessKind";
import { AppCapabilityAccessStatus } from "#winui/windows/security/authorization/app-capability-access/AppCapabilityAccessStatus";

// Windows draws a border around whatever an app captures until the app asks to leave it out:
// declaring the graphicsCaptureWithoutBorder capability is not enough, `isBorderRequired = false`
// holds only after this request is allowed. Asked once per process; every capture after it shares
// the answer.

let request: Promise<boolean> | undefined = undefined;

/**
 * Asks Windows to capture without the border, once.
 *
 * @returns Whether captures may go without it; false leaves the border on (no capability, or refused).
 */
export function allowBorderlessCapture() {
  request ??= GraphicsCaptureAccess.requestAccessAsync(GraphicsCaptureAccessKind.Borderless).then(
    status => status === AppCapabilityAccessStatus.Allowed,
    () => false
  );
  return request;
}
