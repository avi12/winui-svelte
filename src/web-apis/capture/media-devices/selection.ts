import { FacingMode, MediaDeviceKind } from "./types.ts";
import { CameraPanel } from "#src/web-apis/capture/media-devices/types.js";
import { MediaPermission } from "#src/web-apis/capture/media-access.js";
import {
  type MediaTrackConstraints,
  type MediaTrackConstraintSet,
  wishesOf
} from "#src/web-apis/capture/media-constraints.js";
import { type CaptureDevice, OverconstrainedError } from "#src/web-apis/capture/media-devices/types.js";

const ID_PENALTY = 4;

const FACING_PENALTY = 2;

/**
 * The device kind a constraint set asks for.
 *
 */
export function inputKindOf(permission: MediaPermission) {
  return permission === MediaPermission.CAMERA ? MediaDeviceKind.VIDEO_INPUT : MediaDeviceKind.AUDIO_INPUT;
}

function panelMatches({ panel, facing }: {
  panel: CameraPanel;
  facing: string;
}) {
  const isUser = facing === FacingMode.USER;
  const isEnvironment = facing === FacingMode.ENVIRONMENT;
  return (isUser && panel === CameraPanel.FRONT) || (isEnvironment && panel === CameraPanel.BACK);
}

function rankedDevices({ devices, constraints }: {
  devices: readonly CaptureDevice[];
  constraints: MediaTrackConstraintSet;
}) {
  const ids = wishesOf(constraints.deviceId);
  const facing = wishesOf(constraints.facingMode);
  const required = devices.filter(device => ids.exact.length === 0 || ids.exact.includes(device.id));
  const hasRequired = required.length > 0;
  if (!hasRequired) {
    throw new OverconstrainedError("deviceId", "No device has the requested id");
  }

  function isFacingWanted(device: CaptureDevice) {
    return facing.exact.some(wish => panelMatches({
      panel: device.panel,
      facing: wish
    }));
  }

  const faced = required.filter(device => facing.exact.length === 0 || isFacingWanted(device));
  const hasFaced = faced.length > 0;
  if (!hasFaced) {
    throw new OverconstrainedError("facingMode", "No camera faces the requested way");
  }

  function rank(device: CaptureDevice) {
    const isIdealId = ids.ideal.includes(device.id);
    const isIdealFacing = facing.ideal.some(wish => panelMatches({
      panel: device.panel,
      facing: wish
    }));
    return (isIdealId ? 0 : ID_PENALTY) + (isIdealFacing ? 0 : FACING_PENALTY) + (device.isDefault ? 0 : 1);
  }

  return [...faced].sort((first, second) => rank(first) - rank(second));
}

/**
 * The constraints of one kind from the request.
 *
 */
export function trackConstraintsOf(value: boolean | MediaTrackConstraints | undefined) {
  const isObject = typeof value === "object";
  return isObject ? value : {};
}

/**
 * The devices ranked by the constraints, or none when none can match.
 *
 */
export function rankedDevicesOrNone({ devices, constraints }: {
  devices: readonly CaptureDevice[];
  constraints: MediaTrackConstraints;
}) {
  const isEmpty = devices.length === 0;
  return isEmpty ? [] : rankedDevices({
    devices,
    constraints
  });
}
