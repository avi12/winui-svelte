import type {
  CivicAddress,
  GeolocationFix,
  GeolocationPositionSource,
  SatelliteData
} from "#src/web-apis/system/geolocation/backend.js";

export const HIGH_ACCURACY_METERS = 10;

/** What Windows adds to the standard `PositionOptions`. Every member is optional and a browser ignores it. */
export interface GeolocationOptionExtras {
  /** Wins over `enableHighAccuracy`: the accuracy wanted, in meters. */
  readonly desiredAccuracyInMeters?: number;

  /** The shortest time between two reports of a watch, in milliseconds. */
  readonly reportInterval?: number;

  /** The distance in meters a watched device must move before a new report. */
  readonly movementThreshold?: number;
}

/** The codes of `GeolocationPositionError`. */
export const GeolocationErrorCode = {
  PERMISSION_DENIED: 1,
  POSITION_UNAVAILABLE: 2,
  TIMEOUT: 3
} as const;

/** Why a position could not be had; passed to the error callback. */
export class GeolocationPositionError {
  static readonly PERMISSION_DENIED = GeolocationErrorCode.PERMISSION_DENIED;
  static readonly POSITION_UNAVAILABLE = GeolocationErrorCode.POSITION_UNAVAILABLE;
  static readonly TIMEOUT = GeolocationErrorCode.TIMEOUT;
  readonly PERMISSION_DENIED = GeolocationErrorCode.PERMISSION_DENIED;
  readonly POSITION_UNAVAILABLE = GeolocationErrorCode.POSITION_UNAVAILABLE;
  readonly TIMEOUT = GeolocationErrorCode.TIMEOUT;
  readonly code: number;
  readonly message: string;

  /** Made by `navigator.geolocation`. */
  constructor({ code, message }: {
    code: number;
    message: string;
  }) {
    this.code = code;
    this.message = message;
  }

  get [Symbol.toStringTag]() {
    return "GeolocationPositionError";
  }
}

/** The `coords` of a position. */
export class GeolocationCoordinates {
  readonly latitude: number;
  readonly longitude: number;
  readonly altitude: number | null;
  readonly accuracy: number;
  readonly altitudeAccuracy: number | null;
  readonly heading: number | null;
  readonly speed: number | null;

  /** Made by `navigator.geolocation`. */
  constructor(fix: GeolocationFix) {
    this.latitude = fix.latitude;
    this.longitude = fix.longitude;
    this.altitude = fix.altitude;
    this.accuracy = fix.accuracy;
    this.altitudeAccuracy = fix.altitudeAccuracy;
    this.heading = fix.heading;
    this.speed = fix.speed;
  }

  toJSON() {
    return {
      latitude: this.latitude,
      longitude: this.longitude,
      altitude: this.altitude,
      accuracy: this.accuracy,
      altitudeAccuracy: this.altitudeAccuracy,
      heading: this.heading,
      speed: this.speed
    };
  }

  get [Symbol.toStringTag]() {
    return "GeolocationCoordinates";
  }
}

/** A position, passed to the success callback. */
export class GeolocationPosition {
  readonly coords: GeolocationCoordinates;
  readonly timestamp: number;

  /** Where the position came from: satellite, wifi, ip-address and so on. WinUI-only. */
  readonly positionSource: GeolocationPositionSource;

  /** Whether another device reported it. WinUI-only. */
  readonly isRemoteSource: boolean;

  /** Satellite precision, or null when it did not come from satellites. WinUI-only. */
  readonly satelliteData: SatelliteData | null;

  /** The street address Windows knows for the place, or null. WinUI-only. */
  readonly civicAddress: CivicAddress | null;

  /** Made by `navigator.geolocation`. */
  constructor(fix: GeolocationFix) {
    this.coords = new GeolocationCoordinates(fix);
    this.timestamp = fix.timestamp;
    this.positionSource = fix.positionSource;
    this.isRemoteSource = fix.isRemoteSource;
    this.satelliteData = fix.satelliteData;
    this.civicAddress = fix.civicAddress;
  }

  toJSON() {
    return {
      coords: this.coords.toJSON(),
      timestamp: this.timestamp
    };
  }

  get [Symbol.toStringTag]() {
    return "GeolocationPosition";
  }
}
