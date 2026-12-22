// What Learn does not say about a closed set: the page that documents it, and a sentence for each member
// whose binding carries none. The editors show these beside the member, so a value always has both.
import { nameToWords } from "intellij-svelte/language";


const LEARN = "https://learn.microsoft.com";
const API = `${LEARN}/windows/windows-app-sdk/api/winrt`;
const WIN32 = `${LEARN}/windows/win32`;
const WEBVIEW2 = `${LEARN}/microsoft-edge/webview2/reference/winrt/microsoft_web_webview2_core`;
const UWP = `${LEARN}/uwp/api`;

interface SetDocs {
  url: string;
  members: Readonly<Record<string, string>>;
}

const KEY_PREFIX = /^key/u;

// The sets with hundreds of members take their sentence from the member's own name
const DERIVED: Readonly<Record<string, {
   url: string;
   sentence: (member: { name: string; value: string | number }) => string 
}>> = {
  KeyCode: {
    url: `${WIN32}/inputdev/virtual-key-codes`,
    sentence: ({ name, value }) => `The ${nameToWords(name.replace(KEY_PREFIX, ""))} key, virtual key code ${value}.`
  },
  VirtualKey: {
    url: `${UWP}/windows.system.virtualkey`,
    sentence: ({ name, value }) => `The ${nameToWords(name)} key, virtual key code ${value}.`
  },
  UiaControlType: {
    url: `${WIN32}/winauto/uiauto-controltype-ids`,
    sentence: ({ name, value }) => `The ${nameToWords(name)} control type, UI Automation id ${value}.`
  },
  UiaPropertyId: {
    url: `${WIN32}/winauto/uiauto-automation-element-propids`,
    sentence: ({ name, value }) => `The ${nameToWords(name)} property of a UI Automation element, id ${value}.`
  }
};

const SETS: Readonly<Record<string, SetDocs>> = {
  BootstrapMode: {
    url: `${LEARN}/windows/apps/windows-app-sdk/deploy-unpackaged-apps`,
    members: {}
  },
  RuntimeSource: {
    url: `${LEARN}/windows/apps/windows-app-sdk/deploy-unpackaged-apps`,
    members: {}
  },
  IncrementalStatus: {
    url: `${API}/microsoft.ui.xaml.data.isupportincrementalloading`,
    members: {}
  },
  ProtectionScope: {
    url: `${WIN32}/api/dpapi/nf-dpapi-cryptprotectdata`,
    members: {}
  },
  AudioCategory: {
    url: `${UWP}/windows.media.render.audiorendercategory`,
    members: {}
  },
  ActivationKind: {
    url: `${API}/microsoft.windows.applifecycle.extendedactivationkind`,
    members: {
      launch: "The user started the app, from the Start menu or a shortcut.",
      file: "The app was opened to handle a file of a type it registered.",
      protocol: "The app was opened by a link of a protocol it registered.",
      startup: "Windows started the app at sign-in.",
      redirect: "A second copy was started and its activation is handed to the running one.",
      jumpList: "The user chose an item of the app's taskbar jump list.",
      alarm: "A scheduled alarm started the app."
    }
  },
  Backdrop: {
    url: `${API}/microsoft.ui.xaml.window.systembackdrop`,
    members: {
      acrylic: "A translucent frosted material that blurs what is behind the window.",
      acrylicBase: "The base acrylic material, for a window that sits on its own surface.",
      acrylicThin: "A thinner, lighter acrylic that shows more of what is behind.",
      mica: "An opaque material tinted by the desktop wallpaper, for the main window.",
      micaAlt: "Mica with a stronger tint, for a window that has a tabbed title bar.",
      none: "No system backdrop; the window paints its own background.",
      transparent: "A fully transparent window, so the desktop shows through."
    }
  },
  ColorKeyword: {
    url: `${API}/microsoft.ui.colors.transparent`,
    members: {
       TRANSPARENT: "The color with no opacity at all, written transparent." 
    }
  },
  ConnectedAnimationKind: {
    url: `${API}/microsoft.ui.xaml.media.animation.connectedanimationconfiguration`,
    members: {
      GRAVITY: "The element falls into place, as if pulled by gravity.",
      DIRECT: "The element glides straight to its place.",
      BASIC: "The default fade-and-move between the two elements."
    }
  },
  CookieSameSite: {
    url: `${WEBVIEW2}/corewebview2cookiesamesitekind`,
    members: {
      NONE: "The cookie is sent with every request, also from other sites.",
      LAX: "The cookie is sent on top-level navigations from other sites, not on embedded requests.",
      STRICT: "The cookie is sent only for requests that start on its own site."
    }
  },
  DayOfWeek: {
    url: `${UWP}/windows.globalization.dayofweek`,
    members: {
      Sunday: "The first day of the week, Sunday (0).",
      Monday: "Monday (1).",
      Tuesday: "Tuesday (2).",
      Wednesday: "Wednesday (3).",
      Thursday: "Thursday (4).",
      Friday: "Friday (5).",
      Saturday: "Saturday (6)."
    }
  },
  DialogButton: {
    url: `${API}/microsoft.ui.xaml.controls.contentdialogbutton`,
    members: {
      NONE: "No button is the default.",
      PRIMARY: "The primary button, the dialog's main action.",
      SECONDARY: "The secondary button, an alternative action.",
      CLOSE: "The close button, which dismisses the dialog."
    }
  },
  DialogResult: {
    url: `${API}/microsoft.ui.xaml.controls.contentdialogresult`,
    members: {
      NONE: "The dialog was dismissed without choosing a button.",
      PRIMARY: "The user chose the primary button.",
      SECONDARY: "The user chose the secondary button."
    }
  },
  DockDisplay: {
    url: `${API}/microsoft.ui.windowing.displayarea`,
    members: {
      active: "The display the user is working on, where the focused window is.",
      current: "The display the window is on now.",
      primary: "The display Windows treats as the main one."
    }
  },
  ExpressionKind: {
    url: `${API}/microsoft.ui.composition.expressionanimation`,
    members: {
      SCALAR: "The expression produces a single number.",
      VECTOR2: "The expression produces a pair of numbers, such as a size or an offset.",
      VECTOR3: "The expression produces three numbers, such as a 3D offset or scale."
    }
  },
  FocusKind: {
    url: `${API}/microsoft.ui.xaml.focusstate`,
    members: {
      programmatic: "Focus was moved by code.",
      keyboard: "Focus was moved with the keyboard, such as Tab.",
      pointer: "Focus was moved by clicking or touching the element."
    }
  },
  FontStretch: {
    url: `${UWP}/windows.ui.text.fontstretch`,
    members: {
      Undefined: "No width is specified, so the font's own is used.",
      UltraCondensed: "The narrowest letterforms, 50% of normal width.",
      ExtraCondensed: "Very narrow letterforms, 62.5% of normal width.",
      Condensed: "Narrow letterforms, 75% of normal width.",
      SemiCondensed: "Slightly narrow letterforms, 87.5% of normal width.",
      Normal: "The font's normal width.",
      SemiExpanded: "Slightly wide letterforms, 112.5% of normal width.",
      Expanded: "Wide letterforms, 125% of normal width.",
      ExtraExpanded: "Very wide letterforms, 150% of normal width.",
      UltraExpanded: "The widest letterforms, 200% of normal width."
    }
  },
  FontStyle: {
    url: `${UWP}/windows.ui.text.fontstyle`,
    members: {
      Normal: "Upright letterforms.",
      Oblique: "The upright letterforms slanted, without a designed italic.",
      Italic: "The font's designed italic letterforms."
    }
  },
  HotkeyModifier: {
    url: `${WIN32}/api/winuser/nf-winuser-registerhotkey`,
    members: {
      control: "The Ctrl key must be held.",
      alt: "The Alt key must be held.",
      shift: "The Shift key must be held.",
      windows: "The Windows key must be held."
    }
  },
  IconShowOptions: {
    url: `${API}/microsoft.ui.windowing.iconshowoptions`,
    members: {
      showIconAndSystemMenu: "The title bar shows the app icon and opens the system menu from it.",
      hideIconAndSystemMenu: "The title bar shows neither the app icon nor the system menu."
    }
  },
  ImageMimeType: {
    url: `${UWP}/windows.graphics.imaging.bitmapencoder`,
    members: {
      PNG: "PNG, lossless with transparency.",
      JPEG: "JPEG, lossy and small, without transparency.",
      WEBP: "WebP, lossy or lossless, small, with transparency.",
      GIF: "GIF, 256 colors, with simple animation.",
      BMP: "Bitmap, uncompressed.",
      TIFF: "TIFF, lossless, common in scanning and print."
    }
  },
  ImageOrientation: {
    url: `${UWP}/windows.graphics.imaging.bitmapflip`,
    members: {
      FROM_IMAGE: "The image is turned the way its own orientation data says.",
      NONE: "The image is used as stored, ignoring its orientation data.",
      FLIP_Y: "The image is flipped upside down."
    }
  },
  LivePriority: {
    url: `${API}/microsoft.ui.xaml.automation.peers.automationlivesetting`,
    members: {
      OFF: "Changes are not announced.",
      POLITE: "Changes are announced when the screen reader is idle.",
      ASSERTIVE: "Changes are announced at once, interrupting the screen reader."
    }
  },
  MenuItemKind: {
    url: `${API}/microsoft.ui.xaml.controls.menuflyoutitem`,
    members: {
      COMMAND: "An item that runs an action when chosen.",
      CHECK: "An item that toggles a check mark when chosen.",
      RADIO: "An item that is one choice of a group; choosing it unchecks the others.",
      SUBMENU: "An item that opens another menu.",
      SEPARATOR: "A line that groups the items around it.",
      HEADER: "A label that titles the items below it and cannot be chosen."
    }
  },
  MenuLevel: {
    url: `${API}/microsoft.ui.xaml.controls.menuflyout`,
    members: {
      SIMPLE: "Only items that run an action.",
      STANDARD: "Actions plus checks, radios and separators.",
      FULL: "Every kind of item, submenus and headers included."
    }
  },
  MoveDirection: {
    url: `${API}/microsoft.ui.xaml.controls.listviewbase`,
    members: {
      UP: "Toward the start of the list, one place.",
      DOWN: "Toward the end of the list, one place."
    }
  },
  NavigationCacheMode: {
    url: `${API}/microsoft.ui.xaml.navigation.navigationcachemode`,
    members: {
      DISABLED: "The page is created anew every time it is visited.",
      ENABLED: "The page is kept and reused, within the frame's cache size.",
      REQUIRED: "The page is always kept, whatever the cache size."
    }
  },
  NavigationMode: {
    url: `${API}/microsoft.ui.xaml.navigation.navigationmode`,
    members: {
      NEW: "A new page was opened.",
      BACK: "The user went back to the previous page.",
      FORWARD: "The user went forward again."
    }
  },
  PermissionKind: {
    url: `${WEBVIEW2}/corewebview2permissionkind`,
    members: {
      UNKNOWN: "A permission the browser has not classified.",
      MICROPHONE: "Recording audio from a microphone.",
      CAMERA: "Capturing video from a camera.",
      GEOLOCATION: "Reading the device's location.",
      NOTIFICATIONS: "Showing system notifications.",
      OTHER_SENSORS: "Reading motion and other device sensors.",
      CLIPBOARD_READ: "Reading what is on the clipboard.",
      MULTIPLE_AUTOMATIC_DOWNLOADS: "Starting several downloads without the user asking for each.",
      FILE_READ_WRITE: "Reading and writing a file or folder the user picked.",
      AUTOPLAY: "Playing media with sound before the user interacts.",
      LOCAL_FONTS: "Listing the fonts installed on the device.",
      MIDI_SYSTEM_EXCLUSIVE_MESSAGES: "Sending and receiving MIDI system-exclusive messages.",
      WINDOW_MANAGEMENT: "Reading the screens and placing windows on them."
    }
  },
  PermissionState: {
    url: `${WEBVIEW2}/corewebview2permissionstate`,
    members: {
      DEFAULT: "The browser asks the user, as it would by default.",
      ALLOW: "The permission is granted without asking.",
      DENY: "The permission is refused without asking."
    }
  },
  PickerLocation: {
    url: `${UWP}/windows.storage.pickers.pickerlocationid`,
    members: {
      documents: "The user's Documents library.",
      computer: "The This PC view with every drive.",
      desktop: "The user's desktop folder.",
      downloads: "The user's Downloads folder.",
      music: "The user's Music library.",
      pictures: "The user's Pictures library.",
      videos: "The user's Videos library."
    }
  },
  PipsPagerWrapMode: {
    url: `${API}/microsoft.ui.xaml.controls.pipspagerwrapmode`,
    members: {
      None: "The pager stops at the first and the last page.",
      Wrap: "Going past the last page continues at the first, and the reverse."
    }
  },
  ProcessFailureKind: {
    url: `${WEBVIEW2}/corewebview2processfailedkind`,
    members: {
      BROWSER_EXITED: "The browser process exited, so the whole web view is gone.",
      RENDER_EXITED: "A renderer process exited, so its pages are gone.",
      UNRESPONSIVE: "A process stopped responding.",
      OTHER: "Another process, such as a GPU or utility one, failed."
    }
  },
  RefreshVisualizerOrientation: {
    url: `${API}/microsoft.ui.xaml.controls.refreshvisualizerorientation`,
    members: {
      Auto: "The orientation follows the pull direction and the flow direction.",
      Normal: "The visualizer is shown upright.",
      Rotate90DegreesCounterclockwise: "The visualizer is turned a quarter turn counterclockwise.",
      Rotate270DegreesCounterclockwise: "The visualizer is turned three quarter turns counterclockwise."
    }
  },
  ResizeQuality: {
    url: `${WIN32}/api/d2d1_1/ne-d2d1_1-d2d1_interpolation_mode`,
    members: {
      PIXELATED: "Nearest neighbor: sharp, blocky pixels, for pixel art.",
      LOW: "Fast, coarse smoothing.",
      MEDIUM: "Balanced smoothing.",
      HIGH: "The best smoothing, and the slowest."
    }
  },
  RestartCondition: {
    url: `${WIN32}/api/winbase/nf-winbase-registerapplicationrestart`,
    members: {
      crash: "Restart the app after it crashes.",
      hang: "Restart the app after it stops responding.",
      update: "Restart the app after Windows applies an update to it.",
      reboot: "Restart the app after Windows reboots for an update."
    }
  },
  ScrollingScrollBarVisibility: {
    url: `${API}/microsoft.ui.xaml.controls.scrollingscrollbarvisibility`,
    members: {
      Auto: "The scroll bar shows only when the content overflows.",
      Visible: "The scroll bar always shows.",
      Hidden: "The scroll bar never shows, though the content can still scroll."
    }
  },
  ShellFailure: {
    url: `${WIN32}/api/shellapi/nf-shellapi-shellexecutew`,
    members: {
      INVALID: "The request was malformed.",
      NOT_FOUND: "The file or folder does not exist.",
      EXISTS: "The target already exists.",
      OWNED_BY_ANOTHER: "Another user or process holds the target.",
      ABORTED: "The operation was cancelled.",
      FAILED: "The operation failed for another reason."
    }
  },
  SizeToContent: {
    url: `${API}/microsoft.ui.windowing.appwindow.resize`,
    members: {
      none: "The window keeps the size it was given.",
      width: "The window's width follows its content.",
      height: "The window's height follows its content.",
      both: "The window's width and height follow its content."
    }
  },
  SizeUnit: {
    url: `${LEARN}/windows/win32/learnwin32/dpi-and-device-independent-pixels`,
    members: {
      dip: "Device-independent pixels, scaled with the display's DPI.",
      physical: "Physical screen pixels, the same on every display."
    }
  },
  TaskbarFlashUntil: {
    url: `${WIN32}/api/winuser/ns-winuser-flashwinfo`,
    members: {
      COUNT: "The taskbar button flashes a set number of times.",
      FOREGROUND: "The taskbar button flashes until the window comes to the front.",
      STOPPED: "The taskbar button flashes until it is stopped by code."
    }
  },
  TaskbarProgressState: {
    url: `${WIN32}/api/shobjidl_core/nf-shobjidl_core-itaskbarlist3-setprogressstate`,
    members: {
      NONE: "The taskbar button shows no progress.",
      INDETERMINATE: "The taskbar button shows progress with no known end, a moving green strip.",
      NORMAL: "The taskbar button shows a green bar filling with the progress.",
      ERROR: "The taskbar button shows a red bar, for a failed task.",
      PAUSED: "The taskbar button shows a yellow bar, for a paused task."
    }
  },
  TextDecorations: {
    url: `${UWP}/windows.ui.text.textdecorations`,
    members: {
      None: "No line drawn on the text.",
      Underline: "A line under the text.",
      Strikethrough: "A line through the middle of the text."
    }
  },
  TitleBarHeight: {
    url: `${API}/microsoft.ui.windowing.titlebarheightoption`,
    members: {
      standard: "The usual title bar height.",
      tall: "A taller title bar, which fits search boxes and other controls."
    }
  },
  TrayBalloonIcon: {
    url: `${WIN32}/api/shellapi/ns-shellapi-notifyicondataw`,
    members: {
      NONE: "The balloon shows no icon.",
      INFO: "The balloon shows the information icon.",
      WARNING: "The balloon shows the warning icon.",
      ERROR: "The balloon shows the error icon."
    }
  },
  TrayGesture: {
    url: `${WIN32}/api/shellapi/ns-shellapi-notifyicondataw`,
    members: {
      click: "A single click of the tray icon.",
      doubleClick: "A double click of the tray icon.",
      contextMenu: "A right click of the tray icon, which opens its menu.",
      middleClick: "A click of the tray icon with the middle button."
    }
  },
  UiaPatternName: {
    url: `${WIN32}/winauto/uiauto-controlpattern-ids`,
    members: {
      text: "The Text pattern, for reading the content and selection of a text element.",
      value: "The Value pattern, for reading and setting a single value."
    }
  },
  VirtualKeyModifiers: {
    url: `${UWP}/windows.system.virtualkeymodifiers`,
    members: {
      None: "No modifier key (0).",
      Control: "The Ctrl key (1).",
      Menu: "The Alt key (2), which Windows calls Menu.",
      Shift: "The Shift key (4).",
      Windows: "The Windows key (8)."
    }
  },
  WindowAnchor: {
    url: `${API}/microsoft.ui.windowing.appwindow`,
    members: {
      topLeft: "The window sits in the top left corner.",
      topRight: "The window sits in the top right corner.",
      bottomLeft: "The window sits in the bottom left corner.",
      bottomRight: "The window sits in the bottom right corner."
    }
  },
  WindowPresentation: {
    url: `${API}/microsoft.ui.windowing.appwindowpresenter`,
    members: {
      windowed: "An ordinary window with a title bar and borders.",
      fullScreen: "The window covers the whole screen.",
      compactOverlay: "A small window that stays above the others."
    }
  },
  WindowTheme: {
    url: `${API}/microsoft.ui.xaml.elementtheme`,
    members: {
      light: "The window uses the light theme.",
      dark: "The window uses the dark theme.",
      system: "The window follows the Windows app mode."
    }
  },
  XamlKind: {
    url: `${API}/microsoft.ui.xaml.markup.xamlreader`,
    members: {
      CONTROL_TEMPLATE: "A ControlTemplate, the visual structure of a control.",
      DATA_TEMPLATE: "A DataTemplate, how an item of data is shown.",
      ITEMS_PANEL_TEMPLATE: "An ItemsPanelTemplate, the panel that lays out the items.",
      STYLE: "A Style, a set of property values.",
      RESOURCE_DICTIONARY: "A ResourceDictionary, a collection of shared resources."
    }
  }
};

/** The Learn page that documents a closed set the package declares itself, or none for a WinRT enum. */
export function setPageOf(name: string) {
  return DERIVED[name]?.url ?? SETS[name]?.url;
}

/** The sentence for a member whose binding has none, or none when nothing authored covers it. */
export function memberSentenceOf({ set, member }: {
  set: string;
  member: {
     name: string;
     value: string | number 
  };
}) {
  return SETS[set]?.members[member.name] ?? DERIVED[set]?.sentence(member);
}
