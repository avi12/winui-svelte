import { DomErrorName } from "#src/web-apis/events/dom-exception.js";
import { MATRIX_SIZE, SensorKind } from "#src/web-apis/input/sensors/backend.js";
import { Sensor, type SensorOptions } from "#src/web-apis/input/sensors/sensor.js";

/** `x`, `y` and `z` of a sensor that reads along three axes. */
class AxisSensor<Kind extends "accelerometer" | "gyroscope" | "magnetometer"> extends Sensor<Kind> {
  get x() {
    return this.value?.x ?? null;
  }

  get y() {
    return this.value?.y ?? null;
  }

  get z() {
    return this.value?.z ?? null;
  }
}

/** Acceleration along each axis in meters per second squared, gravity included. */
export class Accelerometer extends AxisSensor<"accelerometer"> {
  /** Made by the app. */
  constructor(options?: SensorOptions) {
    super({
      kind: SensorKind.ACCELEROMETER,
      options
    });
  }

  get [Symbol.toStringTag]() {
    return "Accelerometer";
  }
}

/** Rotation speed around each axis in radians per second. */
export class Gyroscope extends AxisSensor<"gyroscope"> {
  /** Made by the app. */
  constructor(options?: SensorOptions) {
    super({
      kind: SensorKind.GYROSCOPE,
      options
    });
  }

  get [Symbol.toStringTag]() {
    return "Gyroscope";
  }
}

/** The magnetic field along each axis in microtesla. */
export class Magnetometer extends AxisSensor<"magnetometer"> {
  /** Made by the app. */
  constructor(options?: SensorOptions) {
    super({
      kind: SensorKind.MAGNETOMETER,
      options
    });
  }

  /** How far to trust the reading, as `MagnetometerAccuracy`. WinUI-only. */
  get accuracy() {
    return this.value?.accuracy ?? null;
  }

  get [Symbol.toStringTag]() {
    return "Magnetometer";
  }
}

/** The quaternion and rotation matrix of the device. */
class OrientationBase<Kind extends "absolute-orientation" | "relative-orientation"> extends Sensor<Kind> {
  /** The rotation as `[x, y, z, w]`, or null before a reading. */
  get quaternion() {
    return this.value?.quaternion ?? null;
  }

  /** How far to trust the heading, as `MagnetometerAccuracy`. WinUI-only. */
  get yawAccuracy() {
    return this.value?.yawAccuracy ?? null;
  }

  /**
   * Writes the rotation as a 4 by 4 column-major matrix.
   *
   * @param target - A `Float32Array`, `Float64Array` or `DOMMatrix` of 16 entries.
   * @throws {TypeError} When the target is not 16 entries long.
   * @throws {DOMException} `NotReadableError` before a reading.
   */
  populateMatrix(target: Float32Array | Float64Array) {
    const isWrongSize = target.length !== MATRIX_SIZE;
    if (isWrongSize) {
      throw new TypeError("The target must have 16 entries");
    }

    const matrix = this.value?.matrix;
    if (!matrix) {
      throw new DOMException("The sensor has no reading yet", DomErrorName.NOT_READABLE);
    }

    const [m11 = 0, m12 = 0, m13 = 0, m21 = 0, m22 = 0, m23 = 0, m31 = 0, m32 = 0, m33 = 0] = matrix;
    target.set([m11, m21, m31, 0, m12, m22, m32, 0, m13, m23, m33, 0, 0, 0, 0, 1]);
  }
}

/** The device's rotation relative to the Earth's magnetic north and gravity. */
export class AbsoluteOrientationSensor extends OrientationBase<"absolute-orientation"> {
  /** Made by the app. */
  constructor(options?: SensorOptions) {
    super({
      kind: SensorKind.ABSOLUTE_ORIENTATION,
      options
    });
  }

  get [Symbol.toStringTag]() {
    return "AbsoluteOrientationSensor";
  }
}

/** The device's rotation relative to where it started, with no compass. */
export class RelativeOrientationSensor extends OrientationBase<"relative-orientation"> {
  /** Made by the app. */
  constructor(options?: SensorOptions) {
    super({
      kind: SensorKind.RELATIVE_ORIENTATION,
      options
    });
  }

  get [Symbol.toStringTag]() {
    return "RelativeOrientationSensor";
  }
}

/** The light around the device in lux. */
export class AmbientLightSensor extends Sensor<"ambient-light"> {
  /** Made by the app. */
  constructor(options?: SensorOptions) {
    super({
      kind: SensorKind.AMBIENT_LIGHT,
      options
    });
  }

  get illuminance() {
    return this.value?.illuminance ?? null;
  }

  get [Symbol.toStringTag]() {
    return "AmbientLightSensor";
  }
}

/** Air pressure in hectopascals. WinUI-only: the Generic Sensor API has no barometer. */
export class Barometer extends Sensor<"barometer"> {
  /** Made by the app. */
  constructor(options?: SensorOptions) {
    super({
      kind: SensorKind.BAROMETER,
      options
    });
  }

  get pressure() {
    return this.value?.pressure ?? null;
  }

  get [Symbol.toStringTag]() {
    return "Barometer";
  }
}

/** The change of altitude in meters since the sensor started. WinUI-only. */
export class Altimeter extends Sensor<"altimeter"> {
  /** Made by the app. */
  constructor(options?: SensorOptions) {
    super({
      kind: SensorKind.ALTIMETER,
      options
    });
  }

  get altitude() {
    return this.value?.altitude ?? null;
  }

  get [Symbol.toStringTag]() {
    return "Altimeter";
  }
}

/** The compass heading in degrees. WinUI-only. */
export class Compass extends Sensor<"compass"> {
  /** Made by the app. */
  constructor(options?: SensorOptions) {
    super({
      kind: SensorKind.COMPASS,
      options
    });
  }

  get headingMagneticNorth() {
    return this.value?.magneticNorth ?? null;
  }

  get headingTrueNorth() {
    return this.value?.trueNorth ?? null;
  }

  get accuracy() {
    return this.value?.accuracy ?? null;
  }

  get [Symbol.toStringTag]() {
    return "Compass";
  }
}
