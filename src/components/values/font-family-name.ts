/**
 * The font families that ship with Windows, by name: `SystemFont.SegoeUI` is `"Segoe UI"`. A font family is written
 * as one of these, or as any other name.
 */
export const SystemFont = {
  Arial: "Arial",
  Bahnschrift: "Bahnschrift",
  Calibri: "Calibri",
  Cambria: "Cambria",
  CascadiaCode: "Cascadia Code",
  CascadiaMono: "Cascadia Mono",
  ComicSansMS: "Comic Sans MS",
  Consolas: "Consolas",
  CourierNew: "Courier New",
  Ebrima: "Ebrima",
  FranklinGothicMedium: "Franklin Gothic Medium",
  Gabriola: "Gabriola",
  Georgia: "Georgia",
  Impact: "Impact",
  LucidaConsole: "Lucida Console",
  MalgunGothic: "Malgun Gothic",
  MicrosoftYaHeiUI: "Microsoft YaHei UI",
  NirmalaUI: "Nirmala UI",
  PalatinoLinotype: "Palatino Linotype",
  SegoeFluentIcons: "Segoe Fluent Icons",
  SegoeMDL2Assets: "Segoe MDL2 Assets",
  SegoePrint: "Segoe Print",
  SegoeScript: "Segoe Script",
  SegoeUI: "Segoe UI",
  SegoeUIEmoji: "Segoe UI Emoji",
  SegoeUISymbol: "Segoe UI Symbol",
  SegoeUIVariable: "Segoe UI Variable",
  Sitka: "Sitka",
  Tahoma: "Tahoma",
  TimesNewRoman: "Times New Roman",
  TrebuchetMS: "Trebuchet MS",
  Verdana: "Verdana",
  YuGothicUI: "Yu Gothic UI"
} as const;

/**
 * The font families that ship with Windows, offered when a font family is written.
 */
export const FONT_FAMILY_NAMES = Object.values(SystemFont);

/**
 * A font family that ships with Windows, offered when a font family is written.
 */
export type FontFamilyName = typeof FONT_FAMILY_NAMES[number];
