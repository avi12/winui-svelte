import "#src/state/test-support/svelte-runes.js";
import {
  BatteryStatus,
  DisplayStatus,
  EffectivePowerMode,
  EnergySaverStatus,
  NetworkConnectivityLevel,
  NetworkCostType,
  PowerSupplyStatus,
  UserPresenceStatus
} from "#src/devices/bindings.js";
import { deliver, Trigger } from "#src/devices/live/live-runes/test-support/fixtures.js";
import type { NetworkReading } from "#src/devices/network/network-information.svelte.js";
import type { PowerReading } from "#src/devices/power/power.svelte.js";
import type { SystemPowerReading } from "#src/devices/power/system-power.js";
import { PrinterAttribute, type PrinterRecord, PrinterStatus } from "#src/devices/printing/printer-source.js";
import { FakeInformation, FakeWatcher } from "#src/devices/test-support/fake-watcher.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const { battery, systemPower } = await import("#src/devices/power/power.svelte.js");
const { track } = await import("#src/state/test-support/track.svelte.js");
const { tick } = await import("svelte");
const { networkInformation } = await import("#src/devices/network/network-information.svelte.js");
const { printers } = await import("#src/devices/printing/printers.svelte.js");
const { audioDevices } = await import("#src/devices/audio/audio-devices.svelte.js");

const WORK_PERCENT = 80;

const HEALTHY_PERCENT = 90;

const DESIGN_CAPACITY = 50_000;

const FULL_CAPACITY = 45_000;

const MILLISECONDS_PER_MINUTE = 60_000;

test("the battery reads live and follows a change in the power state", async () => {
  const trigger = new Trigger();
  let reading: PowerReading = {
    batteryStatus: BatteryStatus.Discharging,
    remainingChargePercent: WORK_PERCENT,
    powerSupplyStatus: PowerSupplyStatus.NotPresent,
    energySaverStatus: EnergySaverStatus.Off,
    remainingDischargeMilliseconds: MILLISECONDS_PER_MINUTE,
    chargeRateMilliwatts: -1,
    designCapacityMilliwattHours: DESIGN_CAPACITY,
    fullChargeCapacityMilliwattHours: FULL_CAPACITY,
    remainingCapacityMilliwattHours: FULL_CAPACITY
  };
  const power = battery({
    source: {
      read: () => reading,
      subscriptions: [trigger.subscription]
    },
    deliver
  });
  assert.equal(power.hasBattery, true);
  assert.equal(power.healthPercent, HEALTHY_PERCENT);
  assert.equal(trigger.listenerCount, 0, "reading outside an effect subscribes to nothing");

  const charging = track(() => power.isCharging);
  const percent = track(() => power.percent);
  assert.equal(trigger.listenerCount, 1, "the effects share one subscription");
  reading = {
    ...reading,
    batteryStatus: BatteryStatus.Charging,
    remainingChargePercent: 100,
    powerSupplyStatus: PowerSupplyStatus.Adequate
  };
  trigger.fire();
  assert.deepEqual(charging.values, [false, true]);
  assert.deepEqual(percent.values, [WORK_PERCENT, 100]);
  assert.equal(power.isOnAcPower, true);

  charging.stop();
  percent.stop();
  await tick();
  assert.equal(trigger.listenerCount, 0);
});

test("the session power state reads live: display, user, power mode and wakes", async () => {
  const trigger = new Trigger();
  let reading: SystemPowerReading = {
    displayStatus: DisplayStatus.On,
    effectivePowerMode: EffectivePowerMode.Balanced,
    userPresenceStatus: UserPresenceStatus.Present,
    resumeCount: 0
  };
  const session = systemPower({
    source: {
      read: () => reading,
      subscriptions: [trigger.subscription]
    },
    deliver
  });
  assert.equal(session.isDisplayOn, true);
  const isOn = track(() => session.isDisplayOn);
  const isPresent = track(() => session.isUserPresent);
  const resumes = track(() => session.resumeCount);
  reading = {
    ...reading,
    displayStatus: DisplayStatus.Off,
    userPresenceStatus: UserPresenceStatus.Absent
  };
  trigger.fire();
  reading = {
    ...reading,
    displayStatus: DisplayStatus.On,
    resumeCount: 1
  };
  trigger.fire();
  assert.deepEqual(isOn.values, [true, false, true]);
  assert.deepEqual(isPresent.values, [true, false, false], "an effect re-runs on each event");
  assert.deepEqual(resumes.values, [0, 0, 1]);
  assert.equal(session.effectivePowerMode, EffectivePowerMode.Balanced);
  isOn.stop();
  isPresent.stop();
  resumes.stop();
  await tick();
  assert.equal(trigger.listenerCount, 0);
});

test("a machine with no battery reports it and no health", () => {
  const power = battery({
    source: {
      read: () => ({
        batteryStatus: BatteryStatus.NotPresent,
        remainingChargePercent: 100,
        powerSupplyStatus: PowerSupplyStatus.Adequate,
        energySaverStatus: EnergySaverStatus.Disabled,
        remainingDischargeMilliseconds: null,
        chargeRateMilliwatts: null,
        designCapacityMilliwattHours: null,
        fullChargeCapacityMilliwattHours: null,
        remainingCapacityMilliwattHours: null
      }),
      subscriptions: []
    },
    deliver
  });
  assert.equal(power.hasBattery, false);
  assert.equal(power.healthPercent, null);
  assert.equal(power.isEnergySaverOn, false);
});

test("the network reports online, metered and the connection name, and follows a status change", () => {
  const trigger = new Trigger();
  const wired: NetworkReading = {
    connectivity: NetworkConnectivityLevel.InternetAccess,
    profileName: "Ethernet",
    costType: NetworkCostType.Unrestricted,
    isRoaming: false,
    isOverDataLimit: false,
    isApproachingDataLimit: false,
    isWifi: false,
    isMobile: false,
    signalBars: null,
    profileNames: ["Ethernet"]
  };
  let reading = wired;
  const network = networkInformation({
    source: {
      read: () => reading,
      subscriptions: [trigger.subscription]
    },
    deliver
  });
  const online = track(() => [network.isOnline, network.isMetered, network.profileName]);
  reading = {
    ...wired,
    connectivity: NetworkConnectivityLevel.LocalAccess,
    costType: NetworkCostType.Variable,
    profileName: "Cafe",
    isWifi: true
  };
  trigger.fire();
  assert.deepEqual(online.values, [[true, false, "Ethernet"], [false, true, "Cafe"]]);
  assert.equal(network.isWifi, true);
  online.stop();
});

test("a printer is offline, paused or faulted by its flags, and the default is marked", () => {
  const base: PrinterRecord = {
    name: "Office",
    serverName: null,
    shareName: null,
    portName: "IP_10.0.0.5",
    driverName: "Driver",
    location: null,
    comment: null,
    attributes: PrinterAttribute.local,
    status: 0,
    jobCount: 0
  };
  const records: PrinterRecord[] = [
    base,
    {
      ...base,
      name: "Label",
      status: PrinterStatus.offline | PrinterStatus.paused
    },
    {
      ...base,
      name: "Jammed",
      status: PrinterStatus.paperJam,
      attributes: PrinterAttribute.network | PrinterAttribute.shared
    },
    {
      ...base,
      name: "Manual",
      attributes: PrinterAttribute.workOffline
    }
  ];
  const watcher = new FakeWatcher();
  const list = printers({
    source: {
      list: () => records,
      defaultName: () => "Label"
    },
    pollMilliseconds: 0,
    createSource: () => watcher,
    deliver
  });
  const [office, label, jammed, manual] = list.printers;
  assert.equal(office?.isOffline, false);
  assert.equal(label?.isOffline, true);
  assert.equal(label?.isPaused, true);
  assert.equal(label?.isDefault, true);
  assert.equal(jammed?.hasError, true);
  assert.equal(jammed?.isNetwork, true);
  assert.equal(jammed?.isShared, true);
  assert.equal(manual?.isOffline, true, "Use Printer Offline counts as offline");
  assert.equal(list.defaultPrinter?.name, "Label");
});

test("printers arriving after the first listing re-read the list", () => {
  const watcher = new FakeWatcher();
  let names = ["Office"];
  const list = printers({
    source: {
      list: () => names.map(name => ({
        name,
        serverName: null,
        shareName: null,
        portName: null,
        driverName: null,
        location: null,
        comment: null,
        attributes: 0,
        status: 0,
        jobCount: 0
      })),
      defaultName: () => null
    },
    pollMilliseconds: 0,
    createSource: () => watcher,
    deliver
  });
  const counted = track(() => list.count);
  watcher.completeEnumeration();
  names = ["Office", "Label"];
  watcher.add(
    new FakeInformation({
      id: "label",
      name: "Label",
      signal: 0
    })
  );
  assert.deepEqual(counted.values.at(-1), 2);
  counted.stop();
});

test("the default audio endpoints follow the system", () => {
  const trigger = new Trigger();
  let outputId = "speakers";
  const audio = audioDevices({
    defaults: {
      read: role => ({
        outputId: `${outputId}${role}`,
        inputId: "microphone"
      }),
      subscriptions: [trigger.subscription]
    },
    createSource: () => new FakeWatcher(),
    deliver
  });
  const seen = track(() => audio.defaultOutputId);
  outputId = "headset";
  trigger.fire();
  assert.deepEqual(seen.values, ["speakers0", "headset0"]);
  assert.equal(audio.communicationsOutputId, "headset1");
  seen.stop();
  audio.outputs.stop();
  audio.inputs.stop();
});
