import type { SensorLike } from "#src/devices/power/sensors.js";
import { Accelerometer as NativeAccelerometer } from "#winui/windows/devices/sensors/Accelerometer";
import { Altimeter as NativeAltimeter } from "#winui/windows/devices/sensors/Altimeter";
import { Barometer as NativeBarometer } from "#winui/windows/devices/sensors/Barometer";
import { Compass as NativeCompass } from "#winui/windows/devices/sensors/Compass";
import { Gyrometer } from "#winui/windows/devices/sensors/Gyrometer";
import { LightSensor } from "#winui/windows/devices/sensors/LightSensor";
import { Magnetometer as NativeMagnetometer } from "#winui/windows/devices/sensors/Magnetometer";
import { OrientationSensor } from "#winui/windows/devices/sensors/OrientationSensor";
import { SensorReadingType } from "#winui/windows/devices/sensors/SensorReadingType";

const STANDARD_GRAVITY = 9.80665;

const HALF_TURN_DEGREES = 180;

const RADIANS_PER_DEGREE = Math.PI / HALF_TURN_DEGREES;

export const MILLISECONDS_PER_SECOND = 1000;

export const MATRIX_SIZE = 16;

/** The sensors this module offers; the last three are not in the Generic Sensor API and are WinUI-only. */
export const SensorKind = {
  ACCELEROMETER: "accelerometer",
  GYROSCOPE: "gyroscope",
  MAGNETOMETER: "magnetometer",
  ABSOLUTE_ORIENTATION: "absolute-orientation",
  RELATIVE_ORIENTATION: "relative-orientation",
  AMBIENT_LIGHT: "ambient-light",
  BAROMETER: "barometer",
  ALTIMETER: "altimeter",
  COMPASS: "compass"
} as const;

/** One of the values of `SensorKind`. */
export type SensorKind = (typeof SensorKind)[keyof typeof SensorKind];

/** A reading along three axes. */
export interface Vector3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A rotation: a quaternion `[x, y, z, w]` and the 3 by 3 matrix, row by row. */
export interface OrientationValue {
  readonly quaternion: readonly [number, number, number, number];
  readonly matrix: readonly number[];
  readonly yawAccuracy: number;
}

/** What each kind of sensor reads, in the units of the Generic Sensor API. */
export interface SensorValues {
  readonly accelerometer: Vector3;
  readonly gyroscope: Vector3;
  readonly magnetometer: Vector3 & { readonly accuracy: number };
  readonly "absolute-orientation": OrientationValue;
  readonly "relative-orientation": OrientationValue;
  readonly "ambient-light": { readonly illuminance: number };
  readonly barometer: { readonly pressure: number };
  readonly altimeter: { readonly altitude: number };
  readonly compass: {
    readonly magneticNorth: number;
    readonly trueNorth: number | null;
    readonly accuracy: number;
  };
}

/** One open sensor, already in standard units. */
export interface SensorChannel<Value> {
  read(): Value | null;
  listen(notify: () => void): () => void;
  setIntervalMilliseconds(milliseconds: number): void;
}

/** Stands between the sensor classes and Windows; the tests give their own. */
export interface SensorBackend {
  isAvailable(kind: SensorKind): boolean;
  open<Kind extends SensorKind>(kind: Kind): SensorChannel<SensorValues[Kind]> | null;
}

/** The part of a WinRT sensor that the channels use, over `SensorLike` from `src/devices`. */
export interface NativeSensor<Reading> extends SensorLike<Reading> {
  readonly minimumReportInterval: number;
  reportInterval: number;
}

interface OrientationReading {
  readonly quaternion: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly w: number;
  };
  readonly rotationMatrix: {
    readonly m11: number;
    readonly m12: number;
    readonly m13: number;
    readonly m21: number;
    readonly m22: number;
    readonly m23: number;
    readonly m31: number;
    readonly m32: number;
    readonly m33: number;
  };
  readonly yawAccuracy: unknown;
}

/** The WinRT sensors the Windows backend reads; a test gives its own to check the conversions. */
export interface WindowsSensors {
  readonly accelerometer: () => NativeSensor<{
    accelerationX: number;
    accelerationY: number;
    accelerationZ: number;
  }> | null;
  readonly gyroscope: () => NativeSensor<{
    angularVelocityX: number;
    angularVelocityY: number;
    angularVelocityZ: number;
  }> | null;
  readonly magnetometer: () => NativeSensor<{
    magneticFieldX: number;
    magneticFieldY: number;
    magneticFieldZ: number;
    directionalAccuracy: unknown;
  }> | null;
  readonly absoluteOrientation: () => NativeSensor<OrientationReading> | null;
  readonly relativeOrientation: () => NativeSensor<OrientationReading> | null;
  readonly ambientLight: () => NativeSensor<{ illuminanceInLux: number }> | null;
  readonly barometer: () => NativeSensor<{
    stationPressureInHectopascals: number;
  }> | null;
  readonly altimeter: () => NativeSensor<{
    altitudeChangeInMeters: number;
  }> | null;
  readonly compass: () => NativeSensor<{
    headingMagneticNorth: number;
    headingTrueNorth: number | null;
    headingAccuracy: unknown;
  }> | null;
}

function channelOf<Reading, Value>({ native, convert }: {
  native: NativeSensor<Reading>;
  convert: (reading: Reading) => Value;
}) {
  return {
    read() {
      const reading = native.getCurrentReading();
      return reading == null ? null : convert(reading);
    },
    listen: notify => native.onReadingChanged(notify),
    setIntervalMilliseconds(milliseconds) {
      native.reportInterval = Math.max(milliseconds, native.minimumReportInterval);
    }
  } satisfies SensorChannel<Value>;
}

function numberOrZero(value: unknown) {
  return typeof value === "number" ? value : 0;
}

function orientationOf(reading: OrientationReading) {
  const { quaternion, rotationMatrix: matrix } = reading;
  return {
    quaternion: [quaternion.x, quaternion.y, quaternion.z, quaternion.w],
    matrix: [
      matrix.m11,
      matrix.m12,
      matrix.m13,
      matrix.m21,
      matrix.m22,
      matrix.m23,
      matrix.m31,
      matrix.m32,
      matrix.m33
    ],
    yawAccuracy: numberOrZero(reading.yawAccuracy)
  } satisfies OrientationValue;
}

function nativeSensors() {
  return {
    accelerometer: () => NativeAccelerometer.getDefault(),
    gyroscope: () => Gyrometer.getDefault(),
    magnetometer: () => NativeMagnetometer.getDefault(),
    absoluteOrientation: () => OrientationSensor.getDefault(SensorReadingType.Absolute),
    relativeOrientation: () => OrientationSensor.getDefault(SensorReadingType.Relative),
    ambientLight: () => LightSensor.getDefault(),
    barometer: () => NativeBarometer.getDefault(),
    altimeter: () => NativeAltimeter.getDefault(),
    compass: () => NativeCompass.getDefault()
  } satisfies WindowsSensors;
}

/**
 * The backend over `Windows.Devices.Sensors`. Most desktops have none of
 * these; a kind the machine lacks is not available and its class is not
 * defined.
 *
 * @param sensors - Where the WinRT sensors come from; the machine's by default.
 * @returns A backend for `installSensors`.
 */
export function windowsSensorBackend(sensors: WindowsSensors = nativeSensors()) {
  const openers: { [Kind in SensorKind]: () => SensorChannel<SensorValues[Kind]> | null } = {
    "accelerometer"() {
      const native = sensors.accelerometer();
      return native && channelOf({
        native,
        convert: reading => ({
          x: reading.accelerationX * STANDARD_GRAVITY,
          y: reading.accelerationY * STANDARD_GRAVITY,
          z: reading.accelerationZ * STANDARD_GRAVITY
        })
      });
    },
    "gyroscope"() {
      const native = sensors.gyroscope();
      return native && channelOf({
        native,
        convert: reading => ({
          x: reading.angularVelocityX * RADIANS_PER_DEGREE,
          y: reading.angularVelocityY * RADIANS_PER_DEGREE,
          z: reading.angularVelocityZ * RADIANS_PER_DEGREE
        })
      });
    },
    "magnetometer"() {
      const native = sensors.magnetometer();
      return native && channelOf({
        native,
        convert: reading => ({
          x: reading.magneticFieldX,
          y: reading.magneticFieldY,
          z: reading.magneticFieldZ,
          accuracy: numberOrZero(reading.directionalAccuracy)
        })
      });
    },
    "absolute-orientation"() {
      const native = sensors.absoluteOrientation();
      return native && channelOf({
        native,
        convert: orientationOf
      });
    },
    "relative-orientation"() {
      const native = sensors.relativeOrientation();
      return native && channelOf({
        native,
        convert: orientationOf
      });
    },
    "ambient-light"() {
      const native = sensors.ambientLight();
      return native && channelOf({
        native,
        convert: reading => ({ illuminance: reading.illuminanceInLux })
      });
    },
    "barometer"() {
      const native = sensors.barometer();
      return native && channelOf({
        native,
        convert: reading => ({ pressure: reading.stationPressureInHectopascals })
      });
    },
    "altimeter"() {
      const native = sensors.altimeter();
      return native && channelOf({
        native,
        convert: reading => ({ altitude: reading.altitudeChangeInMeters })
      });
    },
    "compass"() {
      const native = sensors.compass();
      return native && channelOf({
        native,
        convert: reading => ({
          magneticNorth: reading.headingMagneticNorth,
          trueNorth: reading.headingTrueNorth,
          accuracy: numberOrZero(reading.headingAccuracy)
        })
      });
    }
  };
  return {
    isAvailable(kind) {
      return openers[kind]() !== null;
    },
    open: kind => openers[kind]()
  } satisfies SensorBackend;
}
