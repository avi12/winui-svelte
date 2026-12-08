import { pickFirst } from "#src/web-apis/bluetooth-usb/test-support/shared.js";
import type { UsbConnection, UsbDeviceInfo } from "#src/web-apis/bluetooth-usb/usb-backend.js";
import type { DeviceChooser } from "#src/web-apis/hardware/device-grants.js";

const { installUsb } = await import("#src/web-apis/bluetooth-usb/usb.js");
const { UsbFailure } = await import("#src/web-apis/bluetooth-usb/usb-backend.js");

type Backend = NonNullable<NonNullable<Parameters<typeof installUsb>[0]>["backend"]>;

/**
 *
 */
export function infoOf({ id, vendorId, productId, serialNumber }: {
  id: string;
  vendorId: number;
  productId: number;
  serialNumber?: string;
}) {
  return {
    id,
    vendorId,
    productId,
    usbVersion: 0x0210,
    deviceVersion: 0x0102,
    deviceClass: 0xFF,
    deviceSubclass: 1,
    deviceProtocol: 2,
    productName: `Device ${productId}`,
    ...serialNumber === undefined ? {} : { serialNumber }
  } satisfies UsbDeviceInfo;
}

/**
 *
 */
export function bytesOfView(view: DataView | undefined) {
  return view === undefined ? [] : [...new Uint8Array(view.buffer, view.byteOffset, view.byteLength)];
}

/**
 *
 */
export function fakeBackend() {
  const present = [
    infoOf({
      id: "usb-a",
      vendorId: 0x1234,
      productId: 1,
      serialNumber: "SN1"
    }),
    infoOf({
      id: "usb-b",
      vendorId: 0x1234,
      productId: 2
    }),
    infoOf({
      id: "usb-c",
      vendorId: 0x4321,
      productId: 3
    })
  ];
  const log: string[] = [];
  let notify: (() => void) | undefined;
  const connection = {
    configurations: [{
      configurationValue: 1,
      interfaces: [{
        interfaceNumber: 0,
        alternates: [
          {
            alternateSetting: 0,
            interfaceClass: 0xFF,
            interfaceSubclass: 0,
            interfaceProtocol: 0,
            endpoints: [
              {
                endpointNumber: 1,
                direction: "in",
                type: "bulk",
                packetSize: 64
              },
              {
                endpointNumber: 2,
                direction: "out",
                type: "bulk",
                packetSize: 64
              },
              {
                endpointNumber: 3,
                direction: "in",
                type: "isochronous",
                packetSize: 64
              }
            ]
          },
          {
            alternateSetting: 1,
            interfaceClass: 0xFF,
            interfaceSubclass: 0,
            interfaceProtocol: 0,
            endpoints: []
          }
        ]
      }]
    }],
    activeConfigurationValue: 1,
    close: () => log.push("close"),
    selectConfiguration(value: number) {
      log.push(`configuration ${value}`);
      return Promise.resolve();
    },
    claimInterface(interfaceNumber: number) {
      log.push(`claim ${interfaceNumber}`);
      return Promise.resolve();
    },
    releaseInterface(interfaceNumber: number) {
      log.push(`release ${interfaceNumber}`);
      return Promise.resolve();
    },
    selectAlternate({ interfaceNumber, alternateSetting }: {
      interfaceNumber: number;
      alternateSetting: number;
    }) {
      log.push(`alternate ${interfaceNumber}/${alternateSetting}`);
      return Promise.resolve();
    },
    controlTransfer({ direction, setup, length, data }: Parameters<UsbConnection["controlTransfer"]>[0]) {
      log.push(`control ${direction} ${setup.requestType} ${setup.request} ${length} ${data?.length ?? 0}`);
      const isRead = direction === "in";
      return Promise.resolve(
        isRead
          ? {
            status: "ok",
            data: Uint8Array.of(9, 8, 7)
          } as const
          : {
            status: "ok",
            bytesWritten: data?.length ?? 0
          } as const
      );
    },
    transfer({ direction, endpointNumber, length, data }: Parameters<UsbConnection["transfer"]>[0]) {
      log.push(`transfer ${direction} ${endpointNumber} ${length}`);
      const isRead = direction === "in";
      return Promise.resolve(
        isRead
          ? {
            status: "stall",
            data: Uint8Array.of(1, 2)
          } as const
          : {
            status: "ok",
            bytesWritten: data?.length ?? 0
          } as const
      );
    },
    clearHalt({ direction, endpointNumber }: {
      direction: string;
      endpointNumber: number;
    }) {
      log.push(`halt ${direction} ${endpointNumber}`);
      return Promise.resolve();
    },
    reset: () => Promise.reject(
      new UsbFailure({
        message: "no reset",
        isUnsupported: true
      })
    )
  } satisfies UsbConnection;
  const backend = {
    list: () => Promise.resolve([...present]),
    open(id) {
      log.push(`open ${id}`);

      const isLocked = id === "usb-c";
      if (isLocked) {
        return Promise.reject(new UsbFailure({ message: "access denied" }));
      }

      return Promise.resolve(connection);
    },
    subscribe(onChange) {
      notify = onChange;
      return () => {
        notify = undefined;
      };
    }
  } satisfies Backend;
  return {
    backend,
    log,
    present,
    change: () => notify?.(),
    get isWatching() {
      return notify !== undefined;
    }
  };
}

/**
 *
 */
export async function withUsb({ fake = fakeBackend(), chooser = pickFirst, run }: {
  fake?: ReturnType<typeof fakeBackend>;
  chooser?: DeviceChooser<UsbDeviceInfo>;
  run: (fake: ReturnType<typeof fakeBackend>) => Promise<void>;
}) {
  const uninstall = installUsb({
    backend: fake.backend,
    chooser
  });
  try {
    await run(fake);
  } finally {
    uninstall();
  }
}

/**
 *
 */
export function nextTick() {
  return new Promise<void>(resolve => {
    setImmediate(resolve);
  });
}
