/** What a screen reader says a control is; the values are `AutomationControlType`'s member names. */
export const AutomationRole = {
  BUTTON: "Button",
  CHECK_BOX: "CheckBox",
  CUSTOM: "Custom",
  EDIT: "Edit",
  GROUP: "Group",
  HYPERLINK: "Hyperlink",
  IMAGE: "Image",
  LIST_ITEM: "ListItem",
  MENU_ITEM: "MenuItem",
  PROGRESS_BAR: "ProgressBar",
  RADIO_BUTTON: "RadioButton",
  SLIDER: "Slider",
  STATUS_BAR: "StatusBar",
  TAB_ITEM: "TabItem",
  TEXT: "Text"
} as const;

/** One role. */
export type AutomationRole = typeof AutomationRole[keyof typeof AutomationRole];
