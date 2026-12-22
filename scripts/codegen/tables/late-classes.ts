import { COMPONENT_WINMD, DEVICES_WINMD } from "#scripts/codegen/tables/winmds.ts";

/**
 * Classes of the Windows App SDK that the helpers of winui-svelte/win2d need
 * and the components do not, and the Windows classes of winui-svelte/devices
 * (Bluetooth, radios, power, input, network, audio, gamepads, sensors), of
 * winui-svelte/web-apis (geolocation, media capture, speech, USB, HID, serial,
 * credentials, wake lock, sockets, files) and of the as-is examples: scripts/bindings/after-winapp.ts makes their
 * bindings after winapp's run, so a full `bun run bindings` (about twelve
 * minutes) is not needed to add one.
 */
export const lateClasses = [
  // Its name is also the Windows App SDK's, which winapp's run cannot hold twice
  {
    winmd: "Windows.Foundation.UniversalApiContract.winmd",
    namespace: "Windows.ApplicationModel.Background",
    classes: ["BackgroundTaskBuilder"]
  },
  {
    winmd: "Microsoft.UI.winmd",
    namespace: "Microsoft.UI.Composition",
    classes: ["CompositionEffectSourceParameter"]
  },
  {
    winmd: "Windows.Foundation.UniversalApiContract.winmd",
    namespace: "Windows.ApplicationModel.DataTransfer",
    classes: ["Clipboard", "DataTransferManager"]
  },
  {
    winmd: "Windows.Foundation.UniversalApiContract.winmd",
    namespace: "Windows.System",
    classes: ["Launcher"]
  },
  {
    winmd: "Windows.Foundation.UniversalApiContract.winmd",
    namespace: "Windows.Services.Store",
    classes: ["StoreContext", "StoreAppLicense", "StorePackageUpdate", "StorePackageUpdateResult", "StorePackageUpdateState", "StorePackageUpdateStatus"]
  },
  {
    winmd: "Windows.Foundation.UniversalApiContract.winmd",
    namespace: "Windows.ApplicationModel",
    classes: ["Package", "PackageCatalog", "PackageUpdatingEventArgs", "PackageStagingEventArgs", "PackageInstallingEventArgs", "StartupTask", "StartupTaskState"]
  },
  {
    winmd: "Windows.Foundation.UniversalApiContract.winmd",
    namespace: "Windows.Storage.Streams",
    classes: ["DataReader"]
  },
  {
    winmd: "Microsoft.UI.winmd",
    namespace: "Microsoft.UI.Input",
    classes: ["InputSystemCursor", "InputDesktopResourceCursor", "InputKeyboardSource"]
  },
  {
    winmd: COMPONENT_WINMD,
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    classes: [
      "BasicConnectedAnimationConfiguration",
      "DirectConnectedAnimationConfiguration",
      "GravityConnectedAnimationConfiguration"
    ]
  },
  {
    winmd: COMPONENT_WINMD,
    namespace: "Microsoft.UI.Xaml.Media.Imaging",
    classes: ["WriteableBitmap"]
  },
  {
    winmd: COMPONENT_WINMD,
    namespace: "Microsoft.UI.Xaml.Automation.Peers",
    classes: ["AutomationPeer", "FrameworkElementAutomationPeer"]
  },
  {
    winmd: COMPONENT_WINMD,
    namespace: "Microsoft.UI.Xaml.Hosting",
    classes: ["ElementCompositionPreview", "DesktopWindowXamlSource"]
  },
  {
    winmd: COMPONENT_WINMD,
    namespace: "Microsoft.UI.Xaml.Input",
    classes: ["FocusManager", "FindNextElementOptions"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Foundation",
    classes: ["IPropertyValue"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Enumeration",
    classes: ["DeviceAccessInformation", "DeviceAccessStatus"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Input",
    classes: ["MouseCapabilities", "KeyboardCapabilities", "TouchCapabilities"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Radios",
    classes: ["Radio"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Bluetooth",
    classes: ["BluetoothAdapter", "BluetoothDevice", "BluetoothLEDevice", "BluetoothUuidHelper"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Bluetooth.Advertisement",
    classes: ["BluetoothLEAdvertisementWatcher", "BluetoothLEAdvertisementReceivedEventArgs", "BluetoothLEAdvertisement", "BluetoothLEAdvertisementDataSection", "BluetoothLEManufacturerData"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Bluetooth.GenericAttributeProfile",
    classes: ["GattDeviceService", "GattCharacteristic", "GattDeviceServicesResult", "GattCharacteristicsResult", "GattReadResult", "GattWriteResult", "GattValueChangedEventArgs", "GattCharacteristicUuids", "GattServiceUuids"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Power",
    classes: ["Battery", "BatteryReport"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.System.Power",
    classes: ["PowerManager"]
  },
  {
    winmd: "Microsoft.Windows.System.Power.winmd",
    namespace: "Microsoft.Windows.System.Power",
    classes: ["PowerManager"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.UI.Notifications",
    classes: ["ScheduledToastNotification", "ToastNotificationManager"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Data.Xml.Dom",
    classes: ["XmlDocument"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Display",
    classes: ["DisplayMonitor"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Sensors",
    classes: ["Accelerometer", "LightSensor", "Inclinometer"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Networking.Connectivity",
    classes: ["NetworkInformation"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Media.Devices",
    classes: ["MediaDevice"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Gaming.Input",
    classes: ["Gamepad"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Storage.Streams",
    classes: ["DataReader"]
  },
  {
    winmd: COMPONENT_WINMD,
    namespace: "Microsoft.UI.Xaml.Media",
    classes: ["CompositionTarget"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Geolocation",
    classes: ["Geolocator", "Geoposition", "Geocoordinate", "GeolocationAccessStatus", "PositionAccuracy", "PositionStatus", "CivicAddress"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Sensors",
    classes: ["Gyrometer", "Magnetometer", "OrientationSensor", "Compass", "Barometer", "Altimeter", "ProximitySensor"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Haptics",
    classes: ["VibrationDevice", "VibrationAccessStatus"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Graphics.Display",
    classes: ["DisplayInformation"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Storage",
    classes: ["FileIO", "PathIO", "ApplicationData", "ApplicationDataContainer", "KnownFolders", "DownloadsFolder", "StorageLibrary", "UserDataPaths"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Storage.AccessCache",
    classes: ["StorageApplicationPermissions"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Foundation.Collections",
    classes: ["PropertySet"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.ApplicationModel.Contacts",
    classes: ["ContactPicker"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Networking.Sockets",
    classes: ["StreamSocket", "DatagramSocket", "MessageWebSocket", "StreamWebSocket", "StreamSocketListener"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Networking.BackgroundTransfer",
    classes: ["BackgroundDownloader", "BackgroundUploader"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Security.Credentials",
    classes: ["PasswordVault", "KeyCredentialManager"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Security.Credentials.UI",
    classes: ["UserConsentVerifier"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Security.Cryptography.Core",
    classes: ["CryptographicEngine", "SymmetricKeyAlgorithmProvider", "HashAlgorithmProvider"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Security.Cryptography.DataProtection",
    classes: ["DataProtectionProvider"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.System",
    classes: ["MemoryManager"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.System.Display",
    classes: ["DisplayRequest"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.System.UserProfile",
    classes: ["UserInformation", "GlobalizationPreferences"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.System.Profile",
    classes: ["AnalyticsInfo"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Globalization",
    classes: ["ApplicationLanguages", "Calendar", "GeographicRegion"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Globalization.NumberFormatting",
    classes: ["CurrencyFormatter", "DecimalFormatter"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Globalization.DateTimeFormatting",
    classes: ["DateTimeFormatter"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Graphics.Imaging",
    classes: ["BitmapDecoder", "BitmapEncoder", "BitmapTransform"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Graphics.Capture",
    classes: [
      "GraphicsCapturePicker",
      "GraphicsCaptureSession",
      "GraphicsCaptureItem",
      "Direct3D11CaptureFramePool",
      "GraphicsCaptureAccess"
    ]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Media",
    classes: ["VideoFrame", "AudioFrame"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Media.Capture",
    classes: ["MediaCapture", "MediaCaptureInitializationSettings"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Media.Capture.Frames",
    classes: ["MediaFrameReader"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Media.MediaProperties",
    classes: ["MediaEncodingProfile", "ImageEncodingProperties"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Media.SpeechSynthesis",
    classes: ["SpeechSynthesizer", "VoiceInformation", "SpeechSynthesisStream"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Media.SpeechRecognition",
    classes: ["SpeechRecognizer", "SpeechRecognitionResult", "SpeechRecognitionTopicConstraint", "SpeechRecognitionListConstraint", "SpeechContinuousRecognitionSession"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Media.Ocr",
    classes: ["OcrEngine"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Media.Transcoding",
    classes: ["MediaTranscoder"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Media.Audio",
    classes: ["AudioGraph", "AudioGraphSettings"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Enumeration",
    classes: ["DevicePicker"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.Usb",
    classes: ["UsbDevice", "UsbInterface", "UsbBulkInPipe", "UsbBulkOutPipe", "UsbInterruptInPipe", "UsbSetupPacket", "UsbDeviceClasses", "UsbControlRequestType"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.HumanInterfaceDevice",
    classes: ["HidDevice", "HidInputReport", "HidOutputReport", "HidFeatureReport"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Devices.SerialCommunication",
    classes: ["SerialDevice"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Gaming.Input",
    classes: ["RawGameController"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.UI.ViewManagement",
    classes: ["InputPane"]
  },
  {
    winmd: DEVICES_WINMD,
    namespace: "Windows.Foundation.Metadata",
    classes: ["ApiInformation"]
  }
];
