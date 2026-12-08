import { dateOfWindowsTime } from "#src/devices/live/property-value.js";
import {
  GeolocationAccess,
  type GeolocationBackend,
  GeolocationFailure,
  GeolocationFailureReason,
  type GeolocationFix,
  type GeolocationRequest,
  POSITION_SOURCES
} from "#src/web-apis/system/geolocation/backend.js";
import { HIGH_ACCURACY_METERS } from "#src/web-apis/system/geolocation/position.js";
import { Geolocator } from "#winui/windows/devices/geolocation/Geolocator";

export const ACCESS_DENIED_PATTERN = /0x80070005|access is denied/iu;

export const TIMEOUT_PATTERN = /0x800705b4|timed out|timeout/iu;

const TICKS_PER_MILLISECOND = 10_000;

const MAXIMUM_TICKS = 9_223_372_036_854_775_807n;

/** The numbers `GeolocationAccessStatus` has (the binding is a placeholder). */
const ACCESS_STATUS = {
  UNSPECIFIED: 0,
  ALLOWED: 1,
  DENIED: 2
} as const;

const ACCESS_BY_STATUS = new Map<unknown, GeolocationAccess>([
  [ACCESS_STATUS.ALLOWED, GeolocationAccess.ALLOWED],
  [ACCESS_STATUS.DENIED, GeolocationAccess.DENIED]
]);

function nullIfNaN(value: number | null) {
  const isNumber = typeof value === "number" && !Number.isNaN(value);
  return isNumber ? value : null;
}

function sourceOf(source: unknown) {
  const isKnown = typeof source === "number" && source >= 0 && source < POSITION_SOURCES.length;
  return isKnown ? POSITION_SOURCES[source] ?? "unknown" : "unknown";
}

function ticksOf(milliseconds: number) {
  const isUnbounded = !Number.isFinite(milliseconds);
  return { duration: isUnbounded ? MAXIMUM_TICKS : BigInt(Math.round(milliseconds * TICKS_PER_MILLISECOND)) };
}

function fixOf(position: Awaited<ReturnType<Geolocator["getGeopositionAsync"]>>) {
  const { coordinate, civicAddress } = position;
  const satellite = coordinate.satelliteData;
  const hasCivic = civicAddress != null && civicAddress.country !== "";
  return {
    latitude: coordinate.latitude,
    longitude: coordinate.longitude,
    altitude: nullIfNaN(coordinate.altitude),
    accuracy: coordinate.accuracy,
    altitudeAccuracy: nullIfNaN(coordinate.altitudeAccuracy),
    heading: nullIfNaN(coordinate.heading),
    speed: nullIfNaN(coordinate.speed),
    timestamp: dateOfWindowsTime(coordinate.timestamp.universalTime).getTime(),
    positionSource: sourceOf(coordinate.positionSource),
    isRemoteSource: coordinate.isRemoteSource,
    satelliteData: satellite == null ? null : {
      positionDilutionOfPrecision: satellite.positionDilutionOfPrecision,
      horizontalDilutionOfPrecision: satellite.horizontalDilutionOfPrecision,
      verticalDilutionOfPrecision: satellite.verticalDilutionOfPrecision,
      geometricDilutionOfPrecision: satellite.geometricDilutionOfPrecision,
      timeDilutionOfPrecision: satellite.timeDilutionOfPrecision
    },
    civicAddress: hasCivic ? {
      country: civicAddress.country,
      state: civicAddress.state,
      city: civicAddress.city,
      postalCode: civicAddress.postalCode
    } : null
  } satisfies GeolocationFix;
}

function locatorFor(request: GeolocationRequest) {
  const locator = Geolocator.create();
  const meters = request.desiredAccuracyInMeters ?? (request.isHighAccuracy ? HIGH_ACCURACY_METERS : undefined);
  Object.assign(locator, {
    ...meters === undefined ? {} : { desiredAccuracyInMeters: meters },
    ...request.reportInterval === undefined ? {} : { reportInterval: request.reportInterval },
    ...request.movementThreshold === undefined ? {} : { movementThreshold: request.movementThreshold }
  });
  return locator;
}

/**
 * The backend over `Windows.Devices.Geolocation.Geolocator`. The Windows
 * location switch must be on; with it off, `requestAccess` answers denied.
 *
 * @returns A backend for `installGeolocation`.
 */
export function windowsGeolocationBackend() {
  return {
    async requestAccess() {
      return ACCESS_BY_STATUS.get(await Geolocator.requestAccessAsync()) ?? GeolocationAccess.UNSPECIFIED;
    },
    async getFix(request) {
      const locator = locatorFor(request);
      return fixOf(
        await locator.getGeopositionAsync(
          ticksOf(request.maximumAgeMilliseconds),
          ticksOf(request.timeoutMilliseconds)
        )
      );
    },
    watch({ request, onFix, onFailure }) {
      const locator = locatorFor(request);
      const stopPositions = locator.onPositionChanged((_sender, event) => {
        onFix(fixOf(event.position));
      });
      const stopStatus = locator.onStatusChanged((_sender, event) => {
        const status: unknown = event.status;
        const isDisabled = status === 1;
        if (isDisabled) {
          onFailure(
            new GeolocationFailure({
              reason: GeolocationFailureReason.DENIED,
              message: "Location is turned off in Windows"
            })
          );
        }
      });
      return () => {
        stopPositions();
        stopStatus();
      };
    }
  } satisfies GeolocationBackend;
}
