import type { TypeName } from "#scripts/codegen/metadata/winmd.ts";

// What the runtime conversions build or read, which the bindings must hold
// whether or not a property names them.
export const supportClasses: TypeName[] = [
  {
    namespace: "Microsoft.UI.Xaml",
    name: "VisualStateManager"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "PropertyPath"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "TargetPropertyPath"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "Application"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "ColumnDefinition"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "RowDefinition"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "Brush"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "ImageSource"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "SolidColorBrush"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "FontFamily"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Imaging",
    name: "BitmapImage"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "PointCollection"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "DoubleCollection"
  },
  {
    namespace: "Microsoft.UI.Xaml.Input",
    name: "InputScope"
  },
  {
    namespace: "Microsoft.UI.Xaml.Input",
    name: "InputScopeName"
  },
  {
    namespace: "Windows.Foundation",
    name: "PropertyValue"
  },
  {
    namespace: "Windows.Foundation",
    name: "Uri"
  },
  // The list components (src/components/hand-written/): the item template they
  // parse, the containers they fill and reset, and the keys they read.
  {
    namespace: "Microsoft.UI.Xaml",
    name: "DataTemplate"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "DependencyObject"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "VisualStateManager"
  },
  {
    namespace: "Microsoft.UI.Xaml.Markup",
    name: "XamlReader"
  },
  // What XAML text and a record of resources are loaded as (src/components/xaml/xaml.ts).
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "ControlTemplate"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "ItemsPanelTemplate"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "ResourceDictionary"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "Style"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "VisualTreeHelper"
  },
  {
    namespace: "Microsoft.UI.Xaml.Input",
    name: "KeyRoutedEventArgs"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "ContainerContentChangingEventArgs"
  }
];

// What the package itself reaches besides its components, from src/winui.ts
// (the package's one import site of the bindings; a test keeps the two in
// step): an app generates bindings for these as well.
export const coreClasses: TypeName[] = [
  {
    namespace: "Windows.UI.Composition",
    name: "Compositor"
  },
  {
    namespace: "Windows.UI.Composition",
    name: "CompositionColorBrush"
  },
  {
    namespace: "Windows.UI.ViewManagement",
    name: "AccessibilitySettings"
  },
  {
    namespace: "Microsoft.UI.Dispatching",
    name: "DispatcherQueue"
  },
  {
    namespace: "Microsoft.UI.Dispatching",
    name: "DispatcherQueueTimer"
  },
  {
    namespace: "Microsoft.UI.Windowing",
    name: "AppWindow"
  },
  {
    namespace: "Microsoft.UI.Windowing",
    name: "DisplayArea"
  },
  {
    namespace: "Microsoft.UI.Windowing",
    name: "OverlappedPresenter"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "ResourceDictionary"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "Style"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "Window"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "RowDefinition"
  },
  // The renderer shows the text between a text block's inline elements as
  // Runs.
  {
    namespace: "Microsoft.UI.Xaml.Documents",
    name: "Run"
  },
  {
    namespace: "Microsoft.UI.Xaml.Markup",
    name: "XamlReader"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "DesktopAcrylicBackdrop"
  },
  // MicaBackdrop is one class for both Mica and Mica Alt (its Kind property
  // says which).
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "MicaBackdrop"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "SystemBackdrop"
  }
];

// Classes the next features reach, which the bindings hold but nothing in
// src/ imports yet: the window's presenters, the system backdrop controllers,
// the save picker, app notifications, the app instance, connected animations
// and the in-memory streams a media source plays.
export const featureClasses: TypeName[] = [
  {
    namespace: "Windows.ApplicationModel.Background",
    name: "SystemTrigger"
  },
  {
    namespace: "Windows.ApplicationModel.Background",
    name: "SystemCondition"
  },
  {
    namespace: "Windows.ApplicationModel.Background",
    name: "PushNotificationTrigger"
  },
  {
    namespace: "Windows.ApplicationModel.Background",
    name: "ToastNotificationActionTrigger"
  },
  {
    namespace: "Windows.ApplicationModel.Background",
    name: "ToastNotificationHistoryChangedTrigger"
  },
  {
    namespace: "Windows.ApplicationModel.Background",
    name: "TimeTrigger"
  },
  {
    namespace: "Microsoft.UI.Windowing",
    name: "FullScreenPresenter"
  },
  {
    namespace: "Microsoft.UI.Windowing",
    name: "CompactOverlayPresenter"
  },
  {
    namespace: "Microsoft.UI.Composition.SystemBackdrops",
    name: "DesktopAcrylicController"
  },
  {
    namespace: "Microsoft.UI.Composition.SystemBackdrops",
    name: "MicaController"
  },
  {
    namespace: "Microsoft.UI.Composition.SystemBackdrops",
    name: "SystemBackdropConfiguration"
  },
  {
    namespace: "Microsoft.Windows.Storage.Pickers",
    name: "FileSavePicker"
  },
  {
    namespace: "Microsoft.Windows.AppNotifications",
    name: "AppNotificationManager"
  },
  {
    namespace: "Microsoft.Windows.AppNotifications",
    name: "AppNotification"
  },
  {
    namespace: "Microsoft.Windows.AppNotifications.Builder",
    name: "AppNotificationBuilder"
  },
  {
    namespace: "Microsoft.Windows.AppNotifications.Builder",
    name: "AppNotificationButton"
  },
  {
    namespace: "Microsoft.Windows.AppNotifications.Builder",
    name: "AppNotificationComboBox"
  },
  {
    namespace: "Microsoft.Windows.AppNotifications.Builder",
    name: "AppNotificationProgressBar"
  },
  {
    namespace: "Microsoft.Windows.AppNotifications.Builder",
    name: "AppNotificationTextProperties"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    name: "ConnectedAnimationService"
  },
  {
    namespace: "Windows.Storage.Streams",
    name: "InMemoryRandomAccessStream"
  },
  {
    namespace: "Windows.Storage.Streams",
    name: "DataWriter"
  },
  {
    namespace: "Windows.Media.Core",
    name: "MediaSource"
  },
  {
    namespace: "Windows.ApplicationModel.DataTransfer",
    name: "Clipboard"
  },
  {
    namespace: "Windows.ApplicationModel.DataTransfer",
    name: "DataPackage"
  },
  {
    namespace: "Windows.ApplicationModel.DataTransfer",
    name: "DataTransferManager"
  },
  {
    namespace: "Windows.System",
    name: "Launcher"
  },
  {
    namespace: "Windows.Storage",
    name: "StorageFile"
  },
  {
    namespace: "Windows.Storage",
    name: "StorageFolder"
  },
  {
    namespace: "Windows.Storage.Streams",
    name: "RandomAccessStreamReference"
  },
  {
    namespace: "Windows.Storage.Streams",
    name: "DataReader"
  }
];
