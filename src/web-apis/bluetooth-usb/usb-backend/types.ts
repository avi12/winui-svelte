/** The three outcomes of a USB transfer. */
export const UsbTransferStatus = {
  OK: "ok",
  STALL: "stall",
  BABBLE: "babble"
} as const;

/** One of the values of `UsbTransferStatus`. */
export type UsbTransferStatus = (typeof UsbTransferStatus)[keyof typeof UsbTransferStatus];

/** Which way a transfer or an endpoint goes, seen from the host. */
export const UsbDirection = {
  IN: "in",
  OUT: "out"
} as const;

/** One of the values of `UsbDirection`. */
export type UsbDirection = (typeof UsbDirection)[keyof typeof UsbDirection];

/** The kinds of endpoint. */
export const UsbEndpointType = {
  BULK: "bulk",
  INTERRUPT: "interrupt",
  ISOCHRONOUS: "isochronous"
} as const;

/** One of the values of `UsbEndpointType`. */
export type UsbEndpointType = (typeof UsbEndpointType)[keyof typeof UsbEndpointType];

/** The three kinds of control request, and where they are addressed. */
export const UsbRequestType = {
  STANDARD: "standard",
  CLASS: "class",
  VENDOR: "vendor"
} as const;

/** One of the values of `UsbRequestType`. */
export type UsbRequestType = (typeof UsbRequestType)[keyof typeof UsbRequestType];

/** Where a control request is addressed. */
export const UsbRecipient = {
  DEVICE: "device",
  INTERFACE: "interface",
  ENDPOINT: "endpoint",
  OTHER: "other"
} as const;

/** One of the values of `UsbRecipient`. */
export type UsbRecipient = (typeof UsbRecipient)[keyof typeof UsbRecipient];

/** The setup packet of a control transfer, as WebUSB has it. */
export interface UsbSetup {
  readonly requestType: UsbRequestType;
  readonly recipient: UsbRecipient;
  readonly request: number;
  readonly value: number;
  readonly index: number;
}

/** One endpoint of an interface. */
export interface UsbEndpointInfo {
  readonly endpointNumber: number;
  readonly direction: UsbDirection;
  readonly type: UsbEndpointType;
  readonly packetSize: number;
}

/** One alternate setting of an interface. */
export interface UsbAlternateInfo {
  readonly alternateSetting: number;
  readonly interfaceClass: number;
  readonly interfaceSubclass: number;
  readonly interfaceProtocol: number;
  readonly interfaceName?: string;
  readonly endpoints: readonly UsbEndpointInfo[];
}

/** One interface of a configuration. */
export interface UsbInterfaceInfo {
  readonly interfaceNumber: number;
  readonly alternates: readonly UsbAlternateInfo[];
}

/** One configuration of a device. */
export interface UsbConfigurationInfo {
  readonly configurationValue: number;
  readonly configurationName?: string;
  readonly interfaces: readonly UsbInterfaceInfo[];
}

/** What is known about a device without opening it. */
export interface UsbDeviceInfo {
  /** The device interface path: the key the device is listed by. */
  readonly id: string;
  readonly vendorId: number;
  readonly productId: number;
  readonly usbVersion: number;
  readonly deviceVersion: number;
  readonly deviceClass: number;
  readonly deviceSubclass: number;
  readonly deviceProtocol: number;
  readonly productName?: string;
  readonly serialNumber?: string;
}

/** The result of one transfer. */
export interface UsbTransferResult {
  readonly status: UsbTransferStatus;

  /** What an IN transfer read. */
  readonly data?: Uint8Array;

  /** What an OUT transfer wrote. */
  readonly bytesWritten?: number;
}

/** An open device. */
export interface UsbConnection {
  /** The configurations the open device reports. */
  readonly configurations: readonly UsbConfigurationInfo[];

  /** The configuration in use, or null. */
  readonly activeConfigurationValue: number | null;
  close(): void;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  releaseInterface(interfaceNumber: number): Promise<void>;
  selectAlternate(request: {
    interfaceNumber: number;
    alternateSetting: number;
  }): Promise<void>;
  controlTransfer(request: {
    direction: UsbDirection;
    setup: UsbSetup;
    length: number;
    data?: Uint8Array;
  }): Promise<UsbTransferResult>;
  transfer(request: {
    direction: UsbDirection;
    endpointNumber: number;
    length: number;
    data?: Uint8Array;
  }): Promise<UsbTransferResult>;
  clearHalt(request: {
    direction: UsbDirection;
    endpointNumber: number;
  }): Promise<void>;
  reset(): Promise<void>;
}

/** Everything the WebUSB classes need from the system; the tests give their own. */
export interface UsbBackend {
  list(): Promise<readonly UsbDeviceInfo[]>;
  open(id: string): Promise<UsbConnection>;

  /** Calls back whenever the list may have changed. */
  subscribe(onChange: () => void): () => void;
}

/** What a backend throws when the device or the system says no. */
export class UsbFailure extends Error {
  override readonly name = "UsbFailure";
  readonly isUnsupported: boolean;

  constructor({ message, isUnsupported = false }: {
    message: string;
    isUnsupported?: boolean;
  }) {
    super(message);
    this.isUnsupported = isUnsupported;
  }
}
