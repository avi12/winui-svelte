import { announcePermissionChange, PermissionName, PermissionStateName, registerPermission } from "./permissions.ts";
import { defineNavigatorProperty, defineProperty } from "#src/web-apis/install.js";
import {
  GeolocationAccess,
  type GeolocationBackend,
  GeolocationFailure,
  GeolocationFailureReason,
  type GeolocationRequest
} from "#src/web-apis/system/geolocation/backend.js";
import {
  GeolocationCoordinates,
  GeolocationErrorCode,
  type GeolocationOptionExtras,
  GeolocationPosition,
  GeolocationPositionError
} from "#src/web-apis/system/geolocation/position.js";
import {
  ACCESS_DENIED_PATTERN,
  TIMEOUT_PATTERN,
  windowsGeolocationBackend
} from "#src/web-apis/system/geolocation/windows.js";

export type {
  CivicAddress,
  GeolocationBackend,
  GeolocationFix,
  GeolocationPositionSource,
  GeolocationRequest,
  GeolocationWatch,
  SatelliteData,
} from "#src/web-apis/system/geolocation/backend.js";
export {
  GeolocationAccess,
  GeolocationFailure,
  GeolocationFailureReason,
} from "#src/web-apis/system/geolocation/backend.js";
export type { GeolocationOptionExtras } from "#src/web-apis/system/geolocation/position.js";
export {
  GeolocationCoordinates,
  GeolocationErrorCode,
  GeolocationPosition,
  GeolocationPositionError,
} from "#src/web-apis/system/geolocation/position.js";
export { windowsGeolocationBackend } from "#src/web-apis/system/geolocation/windows.js";

declare global {
  // The extras join the standard options wherever this module is imported.
  interface PositionOptions extends GeolocationOptionExtras {}
}

type SuccessCallback = (position: GeolocationPosition) => void;

type ErrorCallback = (error: GeolocationPositionError) => void;

interface Watching {
  isCleared: boolean;
  stop: (() => void) | undefined;
}

const FAILURE_CODES = new Map<GeolocationFailureReason, number>([
  [GeolocationFailureReason.DENIED, GeolocationErrorCode.PERMISSION_DENIED],
  [GeolocationFailureReason.TIMEOUT, GeolocationErrorCode.TIMEOUT]
]);

function asFailure(error: unknown) {
  const isFailure = error instanceof GeolocationFailure;
  if (isFailure) {
    return error;
  }

  const message = error instanceof Error ? error.message : String(error);
  const isDenied = ACCESS_DENIED_PATTERN.test(message);
  if (isDenied) {
    return new GeolocationFailure({
      reason: GeolocationFailureReason.DENIED,
      message
    });
  }

  const isTimeout = TIMEOUT_PATTERN.test(message);
  return new GeolocationFailure({
    reason: isTimeout ? GeolocationFailureReason.TIMEOUT : GeolocationFailureReason.UNAVAILABLE,
    message
  });
}

function requireCallback({ method, callback }: {
  method: string;
  callback: unknown;
}) {
  const isFunction = typeof callback === "function";
  if (!isFunction) {
    throw new TypeError(`Failed to execute '${method}' on 'Geolocation': The callback provided as parameter 1 is not a function.`);
  }
}

function positionError(failure: GeolocationFailure) {
  return new GeolocationPositionError({
    code: FAILURE_CODES.get(failure.reason) ?? GeolocationErrorCode.POSITION_UNAVAILABLE,
    message: failure.message
  });
}

function requestOf(options: PositionOptions | undefined) {
  const maximumAge = options?.maximumAge ?? 0;
  const timeout = options?.timeout ?? Infinity;
  return {
    isHighAccuracy: options?.enableHighAccuracy ?? false,
    maximumAgeMilliseconds: Math.max(0, maximumAge),
    timeoutMilliseconds: Math.max(0, timeout),
    desiredAccuracyInMeters: options?.desiredAccuracyInMeters,
    reportInterval: options?.reportInterval,
    movementThreshold: options?.movementThreshold
  } satisfies GeolocationRequest;
}

/** The `navigator.geolocation` object. */
export class Geolocation {
  private readonly backend: GeolocationBackend;
  private readonly watches = new Map<number, Watching>();
  private readonly onAccess: (access: GeolocationAccess) => void;
  private nextWatchId = 1;

  /** Made by `installGeolocation`. */
  constructor({ backend, onAccess }: {
    backend: GeolocationBackend;
    onAccess: (access: GeolocationAccess) => void;
  }) {
    this.backend = backend;
    this.onAccess = onAccess;
  }

  /**
   * Reads the position once.
   *
   * @param success - Called with the position.
   * @param error - Called with a `GeolocationPositionError` when it fails.
   * @param options - The standard `PositionOptions`, and the WinUI extras.
   */
  getCurrentPosition(success: SuccessCallback, error?: ErrorCallback | null, options?: PositionOptions) {
    requireCallback({
      method: "getCurrentPosition",
      callback: success
    });

    void this.fetchOnce({
      success,
      error,
      request: requestOf(options)
    });
  }

  /**
   * Starts watching the position.
   *
   * @param success - Called with each position.
   * @param error - Called with a `GeolocationPositionError` when it fails.
   * @param options - The standard `PositionOptions`, and the WinUI extras.
   * @returns The id that `clearWatch` takes.
   */
  watchPosition(success: SuccessCallback, error?: ErrorCallback | null, options?: PositionOptions) {
    requireCallback({
      method: "watchPosition",
      callback: success
    });

    const id = this.nextWatchId;
    this.nextWatchId += 1;
    const watching: Watching = {
      isCleared: false,
      stop: undefined
    };
    this.watches.set(id, watching);
    void this.startWatch({
      watching,
      success,
      error,
      request: requestOf(options)
    });
    return id;
  }

  /**
   * Stops a watch.
   *
   * @param id - What `watchPosition` returned.
   */
  clearWatch(id: number) {
    const watching = this.watches.get(id);
    if (!watching) {
      return;
    }

    watching.isCleared = true;
    watching.stop?.();
    this.watches.delete(id);
  }

  private async mayRead() {
    const access = await this.backend.requestAccess();
    this.onAccess(access);
    return access !== GeolocationAccess.DENIED;
  }

  private async fetchOnce({ success, error, request }: {
    success: SuccessCallback;
    error: ErrorCallback | null | undefined;
    request: GeolocationRequest;
  }) {
    try {
      const isAllowed = await this.mayRead();
      if (!isAllowed) {
        error?.(
          new GeolocationPositionError({
            code: GeolocationErrorCode.PERMISSION_DENIED,
            message: "User denied Geolocation"
          })
        );
        return;
      }

      success(new GeolocationPosition(await this.backend.getFix(request)));
    } catch (caught) {
      error?.(positionError(asFailure(caught)));
    }
  }

  private async startWatch({ watching, success, error, request }: {
    watching: Watching;
    success: SuccessCallback;
    error: ErrorCallback | null | undefined;
    request: GeolocationRequest;
  }) {
    const isAllowed = await this.mayRead().catch(() => false);
    if (watching.isCleared) {
      return;
    }

    if (!isAllowed) {
      error?.(
        new GeolocationPositionError({
          code: GeolocationErrorCode.PERMISSION_DENIED,
          message: "User denied Geolocation"
        })
      );
      return;
    }

    watching.stop = this.backend.watch({
      request,
      onFix(fix) {
        success(new GeolocationPosition(fix));
      },
      onFailure(failure) {
        error?.(positionError(failure));
      }
    });
  }

  get [Symbol.toStringTag]() {
    return "Geolocation";
  }
}

const PERMISSION_BY_ACCESS = new Map<GeolocationAccess, PermissionStateName>([
  [GeolocationAccess.ALLOWED, PermissionStateName.GRANTED],
  [GeolocationAccess.DENIED, PermissionStateName.DENIED]
]);

/** What `installGeolocation` takes. */
export interface GeolocationInstallOptions {
  /** Stands in for Windows; the tests give one. */
  readonly backend?: GeolocationBackend;
}

/**
 * Defines `navigator.geolocation`, the `Geolocation`, `GeolocationPosition`,
 * `GeolocationCoordinates` and `GeolocationPositionError` globals, and
 * answers the Permissions API's `geolocation`. Nothing is defined until this
 * is called.
 *
 * @param options - Test stand-ins.
 * @returns The function that takes it away again.
 */
export function installGeolocation(options: GeolocationInstallOptions = {}) {
  let access: GeolocationAccess = GeolocationAccess.UNSPECIFIED;
  const backend = options.backend ?? windowsGeolocationBackend();
  function onAccess(latest: GeolocationAccess) {
    const hasChanged = latest !== access;
    access = latest;

    if (hasChanged) {
      announcePermissionChange(PermissionName.GEOLOCATION);
    }
  }
  const geolocation = new Geolocation({
    backend,
    onAccess
  });
  const uninstalls = [
    defineNavigatorProperty({
      name: "geolocation",
      value: geolocation
    }),
    defineProperty({
      name: "Geolocation",
      value: Geolocation
    }),
    defineProperty({
      name: "GeolocationPosition",
      value: GeolocationPosition
    }),
    defineProperty({
      name: "GeolocationCoordinates",
      value: GeolocationCoordinates
    }),
    defineProperty({
      name: "GeolocationPositionError",
      value: GeolocationPositionError
    }),
    registerPermission({
      name: PermissionName.GEOLOCATION,
      provider: {
        state() {
          return PERMISSION_BY_ACCESS.get(access) ?? PermissionStateName.PROMPT;
        },
        async request() {
          onAccess(await backend.requestAccess());
          return PERMISSION_BY_ACCESS.get(access) ?? PermissionStateName.PROMPT;
        }
      }
    })
  ];
  return () => {
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }
  };
}
