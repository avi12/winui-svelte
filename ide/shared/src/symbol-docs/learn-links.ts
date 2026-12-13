import { winuiStyleOf } from "winui-svelte-ide/resources/resource-table.ts";
import { WINUI_DOCS_LABEL } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";

const LEARN = "https://learn.microsoft.com/windows";
const API = `${LEARN}/windows-app-sdk/api/winrt`;
// The Windows.* types live in the UWP reference, which has no Windows App SDK version
const UWP_API = "https://learn.microsoft.com/uwp/api";
const WINDOWS_NAMESPACE = "windows.";

/** The Microsoft Learn design pages the docs link to, one home for each URL. */
export const LEARN_PAGES = {
  TYPOGRAPHY: `${LEARN}/apps/design/signature-experiences/typography`,
  GLYPHS: `${LEARN}/apps/design/style/segoe-fluent-icons-font`,
  MDL2_GLYPHS: `${LEARN}/apps/design/style/segoe-ui-symbol-font`
} as const;

// What each link says, derived where its URL is made, so no symbol hand-writes one and two links never read alike
const LABELS = new Map<string, string>([
  [LEARN_PAGES.TYPOGRAPHY, "WinUI typography"],
  [LEARN_PAGES.GLYPHS, "Segoe Fluent icons"],
  [LEARN_PAGES.MDL2_GLYPHS, "Segoe MDL2 Assets icons"]
]);

/** The text of the link to a Learn page: the type and member it documents (`Style.BasedOn`), else the generic one. */
export function learnLabel(url: string) {
  return LABELS.get(url) ?? WINUI_DOCS_LABEL;
}

/**
 * The Learn page of a WinRT API: a type (`Microsoft.UI.Xaml.Style`) or one of its members, in the Windows App SDK
 * reference, or in the UWP reference for a `Windows.*` type; in the short form every link takes (no locale, no version).
 *
 * @example
 * learnApiUrl({ type: "Microsoft.UI.Xaml.Style", member: "BasedOn" });
 * @param api - The full type name, and the member when the page is a member's.
 * @returns The page URL, in the lowercase form Learn serves.
 */
export function learnApiUrl({ type, member }: { type: string; member?: string | undefined }) {
  const path = (member === undefined ? type : `${type}.${member}`).toLowerCase();
  const url = path.startsWith(WINDOWS_NAMESPACE) ? `${UWP_API}/${path}` : `${API}/${path}`;
  LABELS.set(url, `${type.split(".").at(-1)}${member === undefined ? "" : `.${member}`}`);
  return url;
}

// Only Microsoft's own documentation is linked: Learn, and the Win2D reference Microsoft hosts for its canvas controls
const MICROSOFT_DOCS = /^https:\/\/(?:learn\.microsoft\.com\/|microsoft\.github\.io\/Win2D\/)/u;

// Pages the audit found gone (404), whose links the generated web-types still name
const GONE_PAGES: ReadonlySet<string> = new Set([
  "https://microsoft.github.io/Win2D/WinUI3/html/P_Microsoft_Graphics_Canvas_UI_Xaml_CanvasAnimatedControl_SyncInterval.htm"
]);

/** The system fonts the typography page names, from the audit: any other font has no page to link. */
export const TYPOGRAPHY_FONTS: ReadonlySet<string> = new Set([
  "Arial", "Bahnschrift", "Calibri", "Cambria", "Consolas", "CourierNew", "Ebrima", "Georgia", "MalgunGothic",
  "MicrosoftYaHeiUI", "NirmalaUI", "SegoeFluentIcons", "SegoeUI", "SegoeUIEmoji", "SegoeUISymbol", "SegoeUIVariable",
  "TimesNewRoman", "YuGothicUI"
]);

/** The page when it belongs to Microsoft's documentation and still exists, otherwise undefined. */
export function learnUrl(url: string | undefined) {
  return url !== undefined && MICROSOFT_DOCS.test(url) && !GONE_PAGES.has(url) ? url : undefined;
}

/** The link fields of a symbol doc for a page: none unless it is a page of Microsoft's documentation. */
export function learnLink(url: string | undefined) {
  const page = learnUrl(url);
  return page === undefined
    ? {}
    : {
        url: page,
        label: learnLabel(page)
      };
}

/** The members of `InputSystemCursorShape`, from its Learn page (which has no anchor per member): a cursor shape outside it, such as the drag cursors, has no page there. */
export const INPUT_SYSTEM_CURSOR_SHAPES: ReadonlySet<string> = new Set([
  "Arrow", "Cross", "Hand", "Help", "IBeam", "SizeAll", "SizeNortheastSouthwest", "SizeNorthSouth",
  "SizeNorthwestSoutheast", "SizeWestEast", "UniversalNo", "UpArrow", "Wait", "Pin", "Person", "AppStarting"
]);

const THEME_SHADOW = "Microsoft.UI.Xaml.Media.ThemeShadow";
// The WinUI type or member each CSS property maps to; a property missing here has no verified page and no link
const CSS_PROPERTY_PAGES: Readonly<Record<string, string>> = {
  "-winui-based-on": learnApiUrl({
     type: "Microsoft.UI.Xaml.Style",
     member: "BasedOn" 
  }),
  "-winui-elevation": learnApiUrl({ type: THEME_SHADOW }),
  "-winui-shadow": learnApiUrl({ type: THEME_SHADOW }),
  "-winui-shadow-receiver": learnApiUrl({
     type: THEME_SHADOW,
     member: "Receivers" 
  }),
  "-winui-shadow-cast-on": learnApiUrl({
     type: THEME_SHADOW,
     member: "Receivers" 
  }),
  cursor: learnApiUrl({ type: "Microsoft.UI.Input.InputSystemCursorShape" })
};

/** The Learn link of a CSS property, or none. */
export function cssPropertyLink(name: string) {
  return learnLink(CSS_PROPERTY_PAGES[name]);
}

// The type ramp's names, which the typography page documents; every other text style is a TextBlock style
const TYPE_RAMP_STYLE = /^(?:Caption|Body|BodyStrong|BodyLarge|BodyLargeStrong|Subtitle|Title|TitleLarge|Display)(?:Rich)?TextBlockStyle$/u;
const STYLE_SUFFIX = "Style";
// The base classes a style can target, which the component docs do not list
const PRIMITIVE_PAGES = new Map([
  ["ButtonBase", learnApiUrl({ type: "Microsoft.UI.Xaml.Controls.Primitives.ButtonBase" })],
  ["ContentControl", learnApiUrl({ type: "Microsoft.UI.Xaml.Controls.ContentControl" })],
  ["ContentPresenter", learnApiUrl({ type: "Microsoft.UI.Xaml.Controls.ContentPresenter" })],
  ["Shape", learnApiUrl({ type: "Microsoft.UI.Xaml.Shapes.Shape" })],
  ["Rectangle", learnApiUrl({ type: "Microsoft.UI.Xaml.Shapes.Rectangle" })],
  ["DatePickerFlyoutPresenter", learnApiUrl({ type: "Microsoft.UI.Xaml.Controls.DatePickerFlyoutPresenter" })],
  ["PivotHeaderItem", learnApiUrl({ type: "Microsoft.UI.Xaml.Controls.Pivot" })],
  ["InkToolbarStrokeWidthSlider", learnApiUrl({ type: "Microsoft.UI.Xaml.Controls.InkToolbar" })]
]);

/**
 * The Learn link of a WinUI style key such as `BodyTextBlockStyle`: the typography page for a type ramp style,
 * otherwise the page of the control the style targets (`AccentButtonStyle` styles a Button), found through
 * `controlUrl`, the component docs' own links, and for a target with no page there the page of a control the key ends with.
 *
 * @example
 * styleKeyLink({ key: "BodyTextBlockStyle", controlUrl: () => undefined });
 * @param options - The key and the lookup from a control's name to its Learn page.
 * @returns `{ url, label }`, or `{}` when no control matches.
 */
export function styleKeyLink({ key, controlUrl }: { key: string; controlUrl: (control: string) => string | undefined }) {
  if (TYPE_RAMP_STYLE.test(key)) {
    return learnLink(LEARN_PAGES.TYPOGRAPHY);
  }

  const target = winuiStyleOf(key)?.target;
  const targetUrl = target === undefined ? undefined : controlUrl(target) ?? PRIMITIVE_PAGES.get(target);
  const page = learnUrl(targetUrl);
  if (page !== undefined) {
    return {
      url: page,
      label: target ?? WINUI_DOCS_LABEL
    };
  }

  const stem = key.endsWith(STYLE_SUFFIX) ? key.slice(0, -STYLE_SUFFIX.length) : key;
  for (let start = 0; start < stem.length; start += 1) {
    const url = controlUrl(stem.slice(start));
    if (url !== undefined) {
      return learnLink(url);
    }
  }

  return {};
}
