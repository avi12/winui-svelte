export type { BatteryOptions, PowerReading, PowerSource, SystemPowerOptions } from "./power.svelte.ts";
export { battery, systemPower, windowsPowerSource } from "./power.svelte.ts";
export {
  BatteryStatus,
  DisplayStatus,
  EffectivePowerMode,
  EnergySaverStatus,
  PowerSupplyStatus,
  UserPresenceStatus
} from "#src/devices/bindings.js";
export type { SystemPowerReading, SystemPowerSource } from "./system-power.ts";
export { windowsSystemPowerSource } from "./system-power.ts";
