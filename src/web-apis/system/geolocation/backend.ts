/** The names of `PositionSource`, by the number Windows reports. */
export const POSITION_SOURCES = ["cellular", "satellite", "wifi", "ip-address", "unknown", "default", "obfuscated"] as const;

/** Where a position came from; WinUI-only. */
export type GeolocationPositionSource = (typeof POSITION_SOURCES)[number];

/** The three reasons a position can fail, and the `code` each becomes. */
export const GeolocationFailureReason = {
  DENIED: "denied",
  UNAVAILABLE: "unavailable",
  TIMEOUT: "timeout"
} as const;

/** One of the values of `GeolocationFailureReason`. */
export type GeolocationFailureReason = (typeof GeolocationFailureReason)[keyof typeof GeolocationFailureReason];

/** What a `GeolocationBackend` rejects with; anything else counts as `unavailable`. */
export class GeolocationFailure extends Error {
  readonly reason: GeolocationFailureReason;

  /** Made by a backend. */
  constructor({ reason, message }: {
    reason: GeolocationFailureReason;
    message: string;
  }) {
    super(message);
    this.reason = reason;
  }
}

/** The answer of a backend to "may this app read the location". */
export const GeolocationAccess = {
  ALLOWED: "allowed",
  DENIED: "denied",
  UNSPECIFIED: "unspecified"
} as const;

/** One of the values of `GeolocationAccess`. */
export type GeolocationAccess = (typeof GeolocationAccess)[keyof typeof GeolocationAccess];

/** The address Windows resolved for a position; an empty string is unknown. */
export interface CivicAddress {
  readonly country: string;
  readonly state: string;
  readonly city: string;
  readonly postalCode: string;
}

/** Dilutions of precision from the satellites; null where Windows did not report one. */
export interface SatelliteData {
  readonly positionDilutionOfPrecision: number | null;
  readonly horizontalDilutionOfPrecision: number | null;
  readonly verticalDilutionOfPrecision: number | null;
  readonly geometricDilutionOfPrecision: number | null;
  readonly timeDilutionOfPrecision: number | null;
}

/** One position as a backend reports it. */
export interface GeolocationFix {
  readonly latitude: number;
  readonly longitude: number;
  readonly altitude: number | null;
  readonly accuracy: number;
  readonly altitudeAccuracy: number | null;
  readonly heading: number | null;
  readonly speed: number | null;

  /** Milliseconds since 1970. */
  readonly timestamp: number;
  readonly positionSource: GeolocationPositionSource;
  readonly isRemoteSource: boolean;
  readonly satelliteData: SatelliteData | null;
  readonly civicAddress: CivicAddress | null;
}

/** How a backend is asked for a position. */
export interface GeolocationRequest {
  readonly isHighAccuracy: boolean;
  readonly maximumAgeMilliseconds: number;
  readonly timeoutMilliseconds: number;
  readonly desiredAccuracyInMeters: number | undefined;
  readonly reportInterval: number | undefined;
  readonly movementThreshold: number | undefined;
}

/** What watching a position takes. */
export interface GeolocationWatch {
  readonly request: GeolocationRequest;
  readonly onFix: (fix: GeolocationFix) => void;
  readonly onFailure: (failure: GeolocationFailure) => void;
}

/** Stands between `navigator.geolocation` and Windows; the tests give their own. */
export interface GeolocationBackend {
  requestAccess(): Promise<GeolocationAccess>;
  getFix(request: GeolocationRequest): Promise<GeolocationFix>;

  /** Starts reporting changes; returns how to stop. */
  watch(watch: GeolocationWatch): () => void;
}
