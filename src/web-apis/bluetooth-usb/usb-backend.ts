import { deviceChanges, findAllDevices } from "#src/devices/discovery/enumeration.js";
import { numberProperty } from "#src/web-apis/hardware/number-property.js";
import {
  type UsbBackend,
  type UsbConfigurationInfo,
  type UsbConnection,
  type UsbDeviceInfo,
  UsbDirection,
  UsbEndpointType,
  UsbFailure,
  UsbRecipient,
  UsbRequestType,
  type UsbSetup,
  UsbTransferStatus
} from "#src/web-apis/bluetooth-usb/usb-backend/types.js";
import {
  InputStreamOptions,
  UsbControlRequestType,
  UsbDevice,
  UsbSetupPacket
} from "#src/web-apis/hardware/hardware-bindings.js";
import { bufferOf, bytesOf } from "#src/winrt/winrt-buffers.js";

export type {
  UsbAlternateInfo,
  UsbBackend,
  UsbConfigurationInfo,
  UsbConnection,
  UsbDeviceInfo,
  UsbEndpointInfo,
  UsbInterfaceInfo,
  UsbSetup,
  UsbTransferResult,
} from "#src/web-apis/bluetooth-usb/usb-backend/types.js";
export {
  UsbDirection,
  UsbEndpointType,
  UsbFailure,
  UsbRecipient,
  UsbRequestType,
  UsbTransferStatus,
} from "#src/web-apis/bluetooth-usb/usb-backend/types.js";

const WINUSB_INTERFACE_CLASS = "dee824ef-729b-4a0e-9c14-b7117d33a817";

const BULK_IN_DIRECTION_BIT = 0x80;

const REQUEST_TYPE_SHIFT = 5;

const DIRECTION_SHIFT = 7;

const PROPERTY_VENDOR = "System.DeviceInterface.WinUsb.UsbVendorId";

const PROPERTY_PRODUCT = "System.DeviceInterface.WinUsb.UsbProductId";

const PROPERTY_CLASS = "System.DeviceInterface.WinUsb.UsbClass";

const PROPERTY_SUBCLASS = "System.DeviceInterface.WinUsb.UsbSubClass";

const PROPERTY_PROTOCOL = "System.DeviceInterface.WinUsb.UsbProtocol";

const PROPERTY_INSTANCE = "System.Devices.DeviceInstanceId";

const BCD_MAJOR_SHIFT = 8;

const BYTE_MASK = 0xFF;

const NIBBLE_SHIFT = 4;

const NIBBLE_MASK = 0xF;

function serialOf(instanceId: unknown) {
  const text = typeof instanceId === "string" ? instanceId : "";
  const last = text.split("\\").at(-1);
  const isSerial = last !== undefined && !last.includes("&");
  return isSerial ? last : undefined;
}

function setupByte({ direction, setup }: {
  direction: UsbDirection;
  setup: UsbSetup;
}) {
  const types = [UsbRequestType.STANDARD, UsbRequestType.CLASS, UsbRequestType.VENDOR];
  const recipients = [UsbRecipient.DEVICE, UsbRecipient.INTERFACE, UsbRecipient.ENDPOINT, UsbRecipient.OTHER];
  const directionBit = direction === UsbDirection.IN ? 1 : 0;
  return (directionBit << DIRECTION_SHIFT) | (types.indexOf(setup.requestType) << REQUEST_TYPE_SHIFT)
    | recipients.indexOf(setup.recipient);
}

function packetOf({ direction, setup, length }: {
  direction: UsbDirection;
  setup: UsbSetup;
  length: number;
}) {
  const requestType = UsbControlRequestType.create();
  requestType.asByte = setupByte({
    direction,
    setup
  });
  const packet = UsbSetupPacket.createDefault();
  packet.requestType = requestType;
  packet.request = setup.request;
  packet.value = setup.value;
  packet.index = setup.index;
  packet.length = length;
  return packet;
}

function configurationOf(device: UsbDevice) {
  const { configuration } = device;
  const usbInterfaces = [...configuration.usbInterfaces ?? []];
  return {
    configurationValue: configuration.configurationDescriptor.configurationValue,
    interfaces: usbInterfaces.map(usbInterface => ({
      interfaceNumber: usbInterface.interfaceNumber,
      alternates: [...usbInterface.interfaceSettings ?? []].map((setting, alternateSetting) => ({
        alternateSetting,
        interfaceClass: setting.interfaceDescriptor.classCode,
        interfaceSubclass: setting.interfaceDescriptor.subclassCode,
        interfaceProtocol: setting.interfaceDescriptor.protocolCode,
        endpoints: [
          ...[...setting.bulkInEndpoints ?? []].map(endpoint => ({
            endpointNumber: endpoint.endpointNumber,
            direction: UsbDirection.IN,
            type: UsbEndpointType.BULK,
            packetSize: endpoint.maxPacketSize
          })),
          ...[...setting.bulkOutEndpoints ?? []].map(endpoint => ({
            endpointNumber: endpoint.endpointNumber,
            direction: UsbDirection.OUT,
            type: UsbEndpointType.BULK,
            packetSize: endpoint.maxPacketSize
          })),
          ...[...setting.interruptInEndpoints ?? []].map(endpoint => ({
            endpointNumber: endpoint.endpointNumber,
            direction: UsbDirection.IN,
            type: UsbEndpointType.INTERRUPT,
            packetSize: endpoint.maxPacketSize
          })),
          ...[...setting.interruptOutEndpoints ?? []].map(endpoint => ({
            endpointNumber: endpoint.endpointNumber,
            direction: UsbDirection.OUT,
            type: UsbEndpointType.INTERRUPT,
            packetSize: endpoint.maxPacketSize
          }))
        ]
      }))
    }))
  } satisfies UsbConfigurationInfo;
}

function pipesOf({ device, direction, endpointNumber }: {
  device: UsbDevice;
  direction: UsbDirection;
  endpointNumber: number;
}) {
  const usbInterfaces = [...device.configuration.usbInterfaces ?? []];
  const isIn = direction === UsbDirection.IN;
  const bulk = usbInterfaces.flatMap(usbInterface => [
    ...(isIn ? usbInterface.bulkInPipes : usbInterface.bulkOutPipes) ?? []
  ]);
  const wanted = endpointNumber & ~BULK_IN_DIRECTION_BIT;
  return bulk.filter(pipe => pipe.endpointDescriptor.endpointNumber === wanted);
}

function connectionOf(device: UsbDevice) {
  const configuration = configurationOf(device);
  return {
    configurations: [configuration],
    activeConfigurationValue: configuration.configurationValue,
    close: () => device.close(),
    selectConfiguration(configurationValue) {
      const isCurrent = configurationValue === configuration.configurationValue;
      if (isCurrent) {
        return Promise.resolve();
      }

      return Promise.reject(
        new UsbFailure({
          message: "Windows selects the configuration of a WinUSB device itself",
          isUnsupported: true
        })
      );
    },
    claimInterface: () => Promise.resolve(),
    releaseInterface: () => Promise.resolve(),
    async selectAlternate({ interfaceNumber, alternateSetting }) {
      const usbInterface = [...device.configuration.usbInterfaces ?? []]
        .find(candidate => candidate.interfaceNumber === interfaceNumber);
      const setting = [...usbInterface?.interfaceSettings ?? []][alternateSetting];
      await setting?.selectSettingAsync();
    },
    async controlTransfer({ direction, setup, length, data }) {
      const packet = packetOf({
        direction,
        setup,
        length
      });
      const isRead = direction === UsbDirection.IN;
      if (isRead) {
        const buffer = await device.sendControlInTransferAsync(packet, bufferOf(new Uint8Array(length)));
        return {
          status: UsbTransferStatus.OK,
          data: bytesOf(buffer)
        };
      }

      const bytesWritten = await device.sendControlOutTransferAsync(packet, bufferOf(data ?? new Uint8Array()));
      return {
        status: UsbTransferStatus.OK,
        bytesWritten
      };
    },
    async transfer({ direction, endpointNumber, length, data }) {
      const [pipe] = pipesOf({
        device,
        direction,
        endpointNumber
      });
      const isMissing = pipe === undefined;
      if (isMissing) {
        throw new UsbFailure({
          message: "only bulk endpoints can be transferred on Windows",
          isUnsupported: true
        });
      }

      const isInput = "inputStream" in pipe;
      if (isInput) {
        const buffer = await pipe.inputStream.readAsync(
          bufferOf(new Uint8Array(length)),
          length,
          InputStreamOptions.Partial
        );
        return {
          status: UsbTransferStatus.OK,
          data: bytesOf(buffer)
        };
      }

      const bytesWritten = await pipe.outputStream.writeAsync(bufferOf(data ?? new Uint8Array()));
      return {
        status: UsbTransferStatus.OK,
        bytesWritten
      };
    },
    async clearHalt({ direction, endpointNumber }) {
      for (const pipe of pipesOf({
        device,
        direction,
        endpointNumber
      })) {
        await pipe.clearStallAsync();
      }
    },
    reset: () => Promise.reject(
      new UsbFailure({
        message: "Windows has no device reset for WinUSB devices",
        isUnsupported: true
      })
    )
  } satisfies UsbConnection;
}

/**
 * The real backend over `Windows.Devices.Usb.UsbDevice`: devices with the
 * WinUSB driver are listed without being opened, and opened only by
 * `open()`.
 *
 * @returns A backend over Windows USB.
 */
export function windowsUsbBackend() {
  const selector = UsbDevice.getDeviceSelector(WINUSB_INTERFACE_CLASS);
  return {
    async list() {
      const found = await findAllDevices({
        selector,
        requestedProperties: [
          PROPERTY_VENDOR,
          PROPERTY_PRODUCT,
          PROPERTY_CLASS,
          PROPERTY_SUBCLASS,
          PROPERTY_PROTOCOL,
          PROPERTY_INSTANCE
        ]
      });
      return found.map(snapshot => {
        const serialNumber = serialOf(snapshot.properties.get(PROPERTY_INSTANCE));
        return {
          id: snapshot.id,
          vendorId: numberProperty(snapshot.properties.get(PROPERTY_VENDOR)) ?? 0,
          productId: numberProperty(snapshot.properties.get(PROPERTY_PRODUCT)) ?? 0,
          usbVersion: 0,
          deviceVersion: 0,
          deviceClass: numberProperty(snapshot.properties.get(PROPERTY_CLASS)) ?? 0,
          deviceSubclass: numberProperty(snapshot.properties.get(PROPERTY_SUBCLASS)) ?? 0,
          deviceProtocol: numberProperty(snapshot.properties.get(PROPERTY_PROTOCOL)) ?? 0,
          productName: snapshot.name,
          ...serialNumber === undefined ? {} : { serialNumber }
        } satisfies UsbDeviceInfo;
      });
    },
    async open(id) {
      return connectionOf(await UsbDevice.fromIdAsync(id));
    },
    subscribe: onChange => deviceChanges({ selector })(onChange)
  } satisfies UsbBackend;
}

/**
 * The version bytes of a binary-coded decimal number, as WebUSB splits them
 * (`0x0210` is major 2, minor 1, subminor 0).
 *
 * @param bcd - The BCD number.
 * @returns Its major, minor and subminor.
 */
export function versionOfBcd(bcd: number) {
  return {
    major: (bcd >> BCD_MAJOR_SHIFT) & BYTE_MASK,
    minor: (bcd >> NIBBLE_SHIFT) & NIBBLE_MASK,
    subminor: bcd & NIBBLE_MASK
  };
}
