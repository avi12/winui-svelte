import type { Delivery } from "#src/devices/live/delivery.js";
import { type SensorBackend, SensorKind, windowsSensorBackend } from "#src/web-apis/input/sensors/backend.js";
import {
  AbsoluteOrientationSensor,
  Accelerometer,
  Altimeter,
  AmbientLightSensor,
  Barometer,
  Compass,
  Gyroscope,
  Magnetometer,
  RelativeOrientationSensor
} from "#src/web-apis/input/sensors/classes.js";
import { context, Sensor, setContext } from "#src/web-apis/input/sensors/sensor.js";
import { defineProperty } from "#src/web-apis/install.js";
import { PermissionName, PermissionStateName, registerPermission } from "#src/web-apis/system/permissions.js";

export type {
  NativeSensor,
  OrientationValue,
  SensorBackend,
  SensorChannel,
  SensorValues,
  Vector3,
  WindowsSensors,
} from "#src/web-apis/input/sensors/backend.js";
export { SensorKind, windowsSensorBackend } from "#src/web-apis/input/sensors/backend.js";
export type { SensorOptions } from "#src/web-apis/input/sensors/sensor.js";
export { Sensor, SensorErrorEvent } from "#src/web-apis/input/sensors/sensor.js";
export {
  AbsoluteOrientationSensor,
  Accelerometer,
  Altimeter,
  AmbientLightSensor,
  Barometer,
  Compass,
  Gyroscope,
  Magnetometer,
  RelativeOrientationSensor,
} from "#src/web-apis/input/sensors/classes.js";

/** What `installSensors` takes. */
export interface SensorsInstallOptions {
  /** Stands in for Windows; the tests give one. */
  readonly backend?: SensorBackend;

  /** How a reading reaches the thread the app runs on; the default is the UI thread's dispatcher queue. */
  readonly deliver?: Delivery;
}

const CLASSES = [
  [SensorKind.ACCELEROMETER, "Accelerometer", Accelerometer],
  [SensorKind.GYROSCOPE, "Gyroscope", Gyroscope],
  [SensorKind.MAGNETOMETER, "Magnetometer", Magnetometer],
  [SensorKind.ABSOLUTE_ORIENTATION, "AbsoluteOrientationSensor", AbsoluteOrientationSensor],
  [SensorKind.RELATIVE_ORIENTATION, "RelativeOrientationSensor", RelativeOrientationSensor],
  [SensorKind.AMBIENT_LIGHT, "AmbientLightSensor", AmbientLightSensor],
  [SensorKind.BAROMETER, "Barometer", Barometer],
  [SensorKind.ALTIMETER, "Altimeter", Altimeter],
  [SensorKind.COMPASS, "Compass", Compass]
] as const;

const PERMISSIONS = [
  [SensorKind.ACCELEROMETER, PermissionName.ACCELEROMETER],
  [SensorKind.GYROSCOPE, PermissionName.GYROSCOPE],
  [SensorKind.MAGNETOMETER, PermissionName.MAGNETOMETER],
  [SensorKind.AMBIENT_LIGHT, PermissionName.AMBIENT_LIGHT_SENSOR]
] as const;

/**
 * Defines the Generic Sensor classes for the sensors the machine has, and
 * `Sensor` with them. A kind the machine lacks gets no class, so feature
 * detection (`"Accelerometer" in globalThis`) works as in a browser. The
 * Permissions API answers `accelerometer`, `gyroscope`, `magnetometer` and
 * `ambient-light-sensor`: granted where the sensor exists, denied where not.
 *
 * @param options - Test stand-ins.
 * @returns The function that takes it away again.
 */
export function installSensors(options: SensorsInstallOptions = {}) {
  const backend = options.backend ?? windowsSensorBackend();
  const previous = context;
  setContext({
    backend,
    deliver: options.deliver
  });
  const uninstalls = [
    defineProperty({
      name: "Sensor",
      value: Sensor
    }),
    ...CLASSES.filter(([kind]) => backend.isAvailable(kind)).map(([, name, value]) => defineProperty({
      name,
      value
    })),
    ...PERMISSIONS.map(([kind, name]) => {
      const state = backend.isAvailable(kind) ? PermissionStateName.GRANTED : PermissionStateName.DENIED;
      return registerPermission({
        name,
        provider: {
          state: () => state
        }
      });
    })
  ];
  return () => {
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }

    setContext(previous);
  };
}
