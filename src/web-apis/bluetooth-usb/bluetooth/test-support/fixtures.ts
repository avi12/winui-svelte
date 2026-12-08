import { pickFirst } from "#src/web-apis/bluetooth-usb/test-support/shared.js";
import type { Uuid } from "#src/devices/bluetooth/bluetooth.js";
import type { DeviceChooser } from "#src/web-apis/hardware/device-grants.js";

const { installBluetooth } = await import("#src/web-apis/bluetooth-usb/bluetooth.js");
const { BluetoothFailure } = await import("#src/web-apis/bluetooth-usb/bluetooth-backend.js");

type Backend = NonNullable<Parameters<typeof installBluetooth>[0]>["backend"];

type Candidate = Awaited<ReturnType<NonNullable<Backend>["discover"]>>[number];

export const BATTERY = "0000180f-0000-1000-8000-00805f9b34fb";

const LEVEL = "00002a19-0000-1000-8000-00805f9b34fb";

const CCC = "00002902-0000-1000-8000-00805f9b34fb";

const LOCKED = "00002a1a-0000-1000-8000-00805f9b34fb";

export const HEART = "0000180d-0000-1000-8000-00805f9b34fb";

/**
 *
 */
export function candidateOf({ id, name, serviceUuids = [], companyId }: {
  id: string;
  name: string;
  serviceUuids?: Uuid[];
  companyId?: number;
}) {
  return {
    id,
    address: BigInt(`0x${id.replaceAll(":", "")}`),
    name,
    advertisement: {
      address: 0n,
      addressText: id,
      localName: name,
      serviceUuids,
      manufacturerData: companyId === undefined ? [] : [{
        companyId,
        data: Uint8Array.of(1, 2, 3)
      }],
      dataSections: [],
      rssi: -50,
      transmitPower: null,
      timestamp: new Date(0),
      type: 0,
      isConnectable: true,
      isScannable: false,
      isDirected: false,
      isScanResponse: false,
      isAnonymous: false
    }
  } satisfies Candidate;
}

function isWanted({ wanted, uuid }: {
  wanted: string | undefined;
  uuid: string;
}) {
  return wanted === undefined || wanted === uuid;
}

/**
 *
 */
export function fakeBackend({ isAvailable = true } = {}) {
  const log: string[] = [];
  const candidates = [
    candidateOf({
      id: "AA:00:00:00:00:01",
      name: "Heart Strap",
      serviceUuids: [HEART]
    }),
    candidateOf({
      id: "AA:00:00:00:00:02",
      name: "Battery Pack",
      serviceUuids: [BATTERY],
      companyId: 0x4C
    }),
    candidateOf({
      id: "AA:00:00:00:00:03",
      name: ""
    })
  ];
  let written: Uint8Array | undefined;
  let emit: ((value: Uint8Array) => void) | undefined;
  let disconnected: (() => void) | undefined;
  let advertise: ((advertisement: Candidate["advertisement"]) => void) | undefined;
  let watchSignal: AbortSignal | undefined;
  const descriptorWrites: Uint8Array[] = [];
  const descriptor = {
    uuid: CCC,
    read: () => Promise.resolve(Uint8Array.of(0, 0)),
    write(value: Uint8Array) {
      descriptorWrites.push(value);
      return Promise.resolve();
    }
  };
  const level = {
    uuid: LEVEL,
    flags: {
      broadcast: false,
      read: true,
      writeWithoutResponse: true,
      write: true,
      notify: true,
      indicate: false,
      authenticatedSignedWrites: false,
      reliableWrite: false,
      writableAuxiliaries: false
    },
    read: () => Promise.resolve(Uint8Array.of(87)),
    write({ value, isWithoutResponse }: {
      value: Uint8Array;
      isWithoutResponse: boolean;
    }) {
      written = value;
      log.push(`write ${isWithoutResponse}`);
      return Promise.resolve();
    },
    startNotifications(onValue: (value: Uint8Array) => void) {
      emit = onValue;
      log.push("notify on");
      return Promise.resolve(() => {
        emit = undefined;
        log.push("notify off");
        return Promise.resolve();
      });
    },
    descriptors: (uuid?: string) => Promise.resolve(
      [descriptor].filter(item => isWanted({
        wanted: uuid,
        uuid: item.uuid
      }))
    )
  };
  const locked = {
    ...level,
    uuid: LOCKED,
    flags: {
      ...level.flags,
      write: false,
      writeWithoutResponse: false,
      notify: false
    }
  };
  const backend = {
    isAvailable: () => Promise.resolve(isAvailable),
    discover: () => Promise.resolve(candidates),
    connect(candidate) {
      log.push(`connect ${candidate.id}`);

      if (candidate.id.endsWith("03")) {
        return Promise.reject(
          new BluetoothFailure({
            message: "out of range",
            kind: "unreachable"
          })
        );
      }

      return Promise.resolve({
        services: (uuid?: string) => Promise.resolve(
          [
            {
              uuid: BATTERY,
              characteristics: (wanted?: string) => Promise.resolve(
                [level, locked].filter(item => isWanted({
                  wanted,
                  uuid: item.uuid
                }))
              )
            },
            {
              uuid: HEART,
              characteristics: () => Promise.resolve([])
            }
          ].filter(service => uuid === undefined || service.uuid === uuid)
        ),
        close: () => log.push("close"),
        onDisconnected(callback: () => void) {
          disconnected = callback;
          return () => {
            disconnected = undefined;
          };
        }
      });
    },
    watch({ onAdvertisement, signal }) {
      advertise = onAdvertisement;
      watchSignal = signal;
    }
  } satisfies NonNullable<Backend>;
  return {
    backend,
    log,
    descriptorWrites,
    get written() {
      return written;
    },
    notify: (value: Uint8Array) => emit?.(value),
    dropLink: () => disconnected?.(),
    advertise: (advertisement: Candidate["advertisement"]) => advertise?.(advertisement),
    get watchSignal() {
      return watchSignal;
    },
    candidates
  };
}

/**
 *
 */
export async function withBluetooth({ fake = fakeBackend(), chooser = pickFirst, run }: {
  fake?: ReturnType<typeof fakeBackend>;
  chooser?: DeviceChooser<Candidate>;
  run: (fake: ReturnType<typeof fakeBackend>) => Promise<void>;
}) {
  const uninstall = installBluetooth({
    backend: fake.backend,
    chooser
  });
  try {
    await run(fake);
  } finally {
    uninstall();
  }
}
