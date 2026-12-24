import type { FeatureAnswer, MediaDevices, MediaFeature, MediaInputs, MediaSize , MediaUnit} from "./feature-types.ts";
import { ColorGamut, FeatureKind, MediaPresentation } from "./feature-types.ts";

export { ColorGamut, type FeatureAnswer, type MediaChange, type MediaFeature, type MediaInputs, MediaPresentation, type MediaStore, MediaUnit, type WindowAnswers, WindowDisplayState } from "./feature-types.ts";

const NONE = "none";

const NO_PREFERENCE = "no-preference";

const REDUCE = "reduce";

const SCROLL = "scroll";

const SINGLE_SEGMENT = 1;

const COLOR_BITS = 8;

const HDR_SOURCE = "high when Windows shows the primary monitor in HDR (QueryDisplayConfig and DisplayConfigGetDeviceInfo with DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO), read again when the displays change; standard otherwise";

const DISPLAY_SOURCE = "the primary monitor (DisplayArea), in device pixels";

const VIEWPORT_SOURCE = "the window's client area in a stylesheet; in matchMedia the size the app supplies (the primary monitor otherwise)";

const SCALE_SOURCE = "the element's XamlRoot.RasterizationScale in a stylesheet; in matchMedia the scale the app supplies (1 otherwise)";

const RANGE_CONSTANT_UNIT = "number";

function ratioOf(size: MediaSize | null) {
  const isMeasurable = size !== null && size.height > 0;
  return isMeasurable ? size.width / size.height : null;
}

function orientationOf(size: MediaSize | null) {
  const isMeasurable = size !== null;
  if (!isMeasurable) {
    return null;
  }

  return size.height >= size.width ? "portrait" : "landscape";
}

function pointerOf(devices: MediaDevices) {
  const answers: string[] = [];
  if (devices.hasFinePointer) {
    answers.push("fine");
  }

  if (devices.hasCoarsePointer) {
    answers.push("coarse");
  }

  const isEmpty = answers.length === 0;
  return isEmpty ? [NONE] : answers;
}

function hoverOf(devices: MediaDevices) {
  return devices.canHover ? "hover" : NONE;
}

function keyword({ answer, source }: {
  answer: string;
  source: string;
}) {
  return {
    kind: FeatureKind.DISCRETE,
    read: () => answer,
    changes: [],
    source
  } satisfies MediaFeature;
}

function count({ answer, source }: {
  answer: number;
  source: string;
}) {
  return {
    kind: FeatureKind.RANGE,
    unit: RANGE_CONSTANT_UNIT,
    read: () => answer,
    changes: [],
    source
  } satisfies MediaFeature;
}

function setting({ read, falseKeyword, source }: {
  read(inputs: MediaInputs): string;
  falseKeyword: string;
  source: string;
}) {
  return {
    kind: FeatureKind.DISCRETE,
    falseKeyword,
    read,
    changes: ["settings"],
    source
  } satisfies MediaFeature;
}

function pointer({ read, source }: {
  read(devices: MediaDevices): FeatureAnswer;
  source: string;
}) {
  return {
    kind: FeatureKind.DISCRETE,
    falseKeyword: NONE,
    read: inputs => read(inputs.devices()),
    changes: ["devices"],
    source
  } satisfies MediaFeature;
}

function dynamicRange(source: string) {
  return {
    kind: FeatureKind.DISCRETE,
    order: ["standard", "high"],
    read: inputs => (inputs.isHdr() ? "high" : "standard"),
    changes: ["dynamicRange"],
    source
  } satisfies MediaFeature;
}

function viewportSize({ read, unit }: {
  read(size: MediaSize | null): number | null;
  unit: MediaUnit;
}) {
  return {
    kind: FeatureKind.RANGE,
    unit,
    read: inputs => read(inputs.viewport()),
    changes: ["viewport"],
    source: VIEWPORT_SOURCE
  } satisfies MediaFeature;
}

function displaySize({ read, unit }: {
  read(size: MediaSize | null): number | null;
  unit: MediaUnit;
}) {
  return {
    kind: FeatureKind.RANGE,
    unit,
    read: inputs => read(inputs.display()),
    changes: ["display"],
    source: DISPLAY_SOURCE
  } satisfies MediaFeature;
}

function scale(unit: MediaUnit) {
  return {
    kind: FeatureKind.RANGE,
    unit,
    read: inputs => inputs.scale(),
    changes: ["scale"],
    source: SCALE_SOURCE
  } satisfies MediaFeature;
}

const PRESENTER_SOURCE = "the presenter of the element's window in a stylesheet (AppWindow.Presenter)";

// What a window's presenter answers, read again as it changes.
function presented({ read, falseKeyword = "", supplied }: {
  read(inputs: MediaInputs): string;
  falseKeyword?: string;
  /** The answer in matchMedia unless the app supplies another. */
  supplied: string;
}) {
  return {
    kind: FeatureKind.DISCRETE,
    falseKeyword,
    read,
    changes: ["presentation"],
    source: `${PRESENTER_SOURCE}; in matchMedia what the app supplies (${supplied} otherwise)`
  } satisfies MediaFeature;
}

const DISPLAY_MODES: Readonly<Record<MediaPresentation, string>> = {
  [MediaPresentation.windowed]: "standalone",
  [MediaPresentation.fullScreen]: "fullscreen",
  [MediaPresentation.compactOverlay]: "picture-in-picture"
};

/**
 * The features by name. A range feature also answers `min-` and `max-` forms
 * and the comparison syntax; `-webkit-device-pixel-ratio` keeps its prefix.
 */
export const MEDIA_FEATURES: ReadonlyMap<string, MediaFeature> = new Map<string, MediaFeature>([
  ["width", viewportSize({
    read: size => size?.width ?? null,
    unit: "length"
  })],
  ["height", viewportSize({
    read: size => size?.height ?? null,
    unit: "length"
  })],
  ["aspect-ratio", viewportSize({
    read: ratioOf,
    unit: "ratio"
  })],
  ["orientation", {
    kind: FeatureKind.DISCRETE,
    read: inputs => orientationOf(inputs.viewport()),
    changes: ["viewport"],
    source: VIEWPORT_SOURCE
  }],
  ["device-width", displaySize({
    read: size => size?.width ?? null,
    unit: "length"
  })],
  ["device-height", displaySize({
    read: size => size?.height ?? null,
    unit: "length"
  })],
  ["device-aspect-ratio", displaySize({
    read: ratioOf,
    unit: "ratio"
  })],
  ["resolution", scale("resolution")],
  ["-webkit-device-pixel-ratio", scale("number")],
  // Another name for whether an element can be turned in space
  ["-webkit-transform-3d", count({
    answer: 1,
    source: "always 1: an element is turned in space by its PlaneProjection or its Visual"
  })],
  ["display-mode", presented({
    read: inputs => DISPLAY_MODES[inputs.presentation()],
    supplied: "standalone"
  })],
  ["display-state", presented({
    read: inputs => inputs.displayState(),
    supplied: "normal"
  })],
  ["resizable", presented({
    read: inputs => String(inputs.isResizable()),
    falseKeyword: "false",
    supplied: "true"
  })],
  ["color", count({
    answer: COLOR_BITS,
    source: "always 8 bits per channel: Windows composes in 8-bit sRGB or wider"
  })],
  ["color-index", count({
    answer: 0,
    source: "always 0: no display uses an indexed palette"
  })],
  ["monochrome", count({
    answer: 0,
    source: "always 0: the display is a color one"
  })],
  ["grid", count({
    answer: 0,
    source: "always 0: a window is a bitmap display, not a character grid"
  })],
  ["color-gamut", {
    kind: FeatureKind.DISCRETE,
    order: Object.values(ColorGamut),
    read: inputs => inputs.gamut(),
    changes: ["dynamicRange"],
    source: "the primary monitor's EDID primaries (DisplayMonitor.RedPrimary, GreenPrimary, BluePrimary): srgb, p3 when their triangle is 1.25 times sRGB's, rec2020 at 1.75 times; srgb until the monitor has been opened"
  }],
  ["dynamic-range", dynamicRange(HDR_SOURCE)],
  ["video-dynamic-range", dynamicRange(HDR_SOURCE)],
  ["hover", pointer({
    read: hoverOf,
    source: "read from Windows.Devices.Input (MouseCapabilities, TouchCapabilities, PointerDevice: a mouse, touchpad or pen can hover), read again when an input device comes or goes"
  })],
  ["any-hover", pointer({
    read: hoverOf,
    source: "read from Windows.Devices.Input (MouseCapabilities, TouchCapabilities, PointerDevice: a mouse, touchpad or pen can hover), read again when an input device comes or goes"
  })],
  ["pointer", pointer({
    read: devices => pointerOf(devices).slice(0, 1),
    source: "read from Windows.Devices.Input: fine for a mouse, touchpad or pen, coarse when touch is the only pointer"
  })],
  ["any-pointer", pointer({
    read: pointerOf,
    source: "read from Windows.Devices.Input: fine for a mouse, touchpad or pen, coarse when touch is the only pointer"
  })],
  ["scan", keyword({
    answer: "progressive",
    source: "always progressive: a flat panel does not interlace"
  })],
  ["update", keyword({
    answer: "fast",
    source: "always fast: a window repaints at the display's rate"
  })],
  ["overflow-block", keyword({
    answer: SCROLL,
    source: "always scroll: a window has no pages"
  })],
  ["overflow-inline", keyword({
    answer: SCROLL,
    source: "always scroll: a window has no pages"
  })],
  ["scripting", keyword({
    answer: "enabled",
    source: "always enabled: the app is the script"
  })],
  ["prefers-color-scheme", setting({
    read: inputs => (inputs.isDark() ? "dark" : "light"),
    falseKeyword: "",
    source: "the element's ActualTheme in a stylesheet; UISettings' foreground color in matchMedia (Windows' app mode)"
  })],
  ["prefers-contrast", setting({
    read: inputs => (inputs.isHighContrast() ? "more" : NO_PREFERENCE),
    falseKeyword: NO_PREFERENCE,
    source: "AccessibilitySettings.HighContrast (more while a contrast theme is on; less and custom never match)"
  })],
  ["prefers-reduced-motion", setting({
    read: inputs => (inputs.isAnimationEnabled() ? NO_PREFERENCE : REDUCE),
    falseKeyword: NO_PREFERENCE,
    source: "UISettings.AnimationsEnabled"
  })],
  ["prefers-reduced-transparency", setting({
    read: inputs => (inputs.isTransparencyEnabled() ? NO_PREFERENCE : REDUCE),
    falseKeyword: NO_PREFERENCE,
    source: "UISettings.AdvancedEffectsEnabled (Transparency effects)"
  })],
  ["forced-colors", setting({
    read: inputs => (inputs.isHighContrast() ? "active" : NONE),
    falseKeyword: NONE,
    source: "AccessibilitySettings.HighContrast"
  })],
  ["prefers-reduced-data", {
    kind: FeatureKind.DISCRETE,
    falseKeyword: NO_PREFERENCE,
    read: inputs => (inputs.isMetered() ? REDUCE : NO_PREFERENCE),
    changes: ["connection"],
    source: "reduce on a metered connection (NetworkInformation.GetInternetConnectionProfile().GetConnectionCost(): a Fixed or Variable cost), read again on NetworkStatusChanged"
  }],
  ["inverted-colors", keyword({
    answer: NONE,
    source: "always none: Windows has no color inversion that apps are told of"
  })],
  ["light-level", keyword({
    answer: "normal",
    source: "always normal: no ambient light sensor is read"
  })],
  ["nav-controls", keyword({
    answer: "back",
    source: "always back: a window offers its own navigation"
  })],
  ["horizontal-viewport-segments", count({
    answer: SINGLE_SEGMENT,
    source: "always 1: a window is one segment"
  })],
  ["vertical-viewport-segments", count({
    answer: SINGLE_SEGMENT,
    source: "always 1: a window is one segment"
  })],
  ["device-posture", keyword({
    answer: "continuous",
    source: "always continuous: no fold is reported"
  })]
]);
