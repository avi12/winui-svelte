import { type CursorCapture, FacingMode, type SurfaceKind } from "./types.ts";
import { CameraPanel } from "#src/web-apis/capture/media-devices/types.js";
import type { CaptureDevice, MediaDeviceKind } from "#src/web-apis/capture/media-devices/types.js";

/**
 * The size settings of an opened capture.
 *
 */
export function sizeSettingsOf(size: {
  readonly width: number;
  readonly height: number;
}) {
  return {
    width: size.width,
    height: size.height,
    aspectRatio: size.width / size.height
  };
}

/**
 * The facing setting of a camera, from the panel it sits on.
 *
 */
export function facingSettingsOf(panel: CameraPanel) {
  const isFront = panel === CameraPanel.FRONT;
  const isBack = panel === CameraPanel.BACK;
  if (isFront) {
    return { facingMode: FacingMode.USER };
  }

  return isBack ? { facingMode: FacingMode.ENVIRONMENT } : {};
}

/** The standard `MediaDeviceInfo`. */
export class MediaDeviceInfo {
  readonly deviceId: string;
  readonly kind: MediaDeviceKind;
  readonly label: string;
  readonly groupId: string;
  readonly isDefault: boolean;
  readonly panel: CameraPanel;

  /** Made by `enumerateDevices`. */
  constructor({ device, isRevealed }: {
    device: CaptureDevice;
    isRevealed: boolean;
  }) {
    this.deviceId = isRevealed ? device.id : "";
    this.kind = device.kind;
    this.label = isRevealed ? device.name : "";
    this.groupId = isRevealed ? device.groupId : "";
    this.isDefault = device.isDefault;
    this.panel = device.panel;
  }

  /** The device as plain data, as `JSON.stringify` wants it. */
  toJSON() {
    return {
      deviceId: this.deviceId,
      kind: this.kind,
      label: this.label,
      groupId: this.groupId
    };
  }

  get [Symbol.toStringTag]() {
    return "MediaDeviceInfo";
  }
}

/** What `getSettings()` of a track reports. */
export interface MediaTrackSettings {
  readonly deviceId: string;
  readonly groupId: string;
  readonly width?: number;
  readonly height?: number;
  readonly frameRate?: number;
  readonly aspectRatio?: number;
  readonly facingMode?: typeof FacingMode.USER | typeof FacingMode.ENVIRONMENT;
  readonly displaySurface?: typeof SurfaceKind.MONITOR | typeof SurfaceKind.WINDOW;
  readonly cursor?: typeof CursorCapture.ALWAYS | typeof CursorCapture.NEVER;
}

/** What `getCapabilities()` of a track reports. */
export interface MediaTrackCapabilities {
  readonly deviceId: string;
  readonly groupId: string;
  readonly width?: {
    readonly min: number;
    readonly max: number;
  };
  readonly height?: {
    readonly min: number;
    readonly max: number;
  };
  readonly frameRate?: {
    readonly min: number;
    readonly max: number;
  };
  readonly facingMode?: readonly string[];
}
