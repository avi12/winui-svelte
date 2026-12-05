/** The kinds of manifest extension an application can declare. */
export const ExtensionKind = {
  PROTOCOL: "protocol",
  FILE_TYPE: "file-type",
  SHARE_TARGET: "share-target",
  COM_SERVER: "com-server",
  EXPLORER_COMMAND: "explorer-command",
  BACKGROUND_TASK: "background-task",
  WIDGET_PROVIDER: "widget-provider",
  PREVIEW_HANDLER: "preview-handler",
  THUMBNAIL_HANDLER: "thumbnail-handler"
} as const;
/** One of `ExtensionKind`. */
export type ExtensionKind = (typeof ExtensionKind)[keyof typeof ExtensionKind];

/** The sizes a widget can be pinned at, as the manifest names them. */
export const WidgetSize = {
  SMALL: "small",
  MEDIUM: "medium",
  LARGE: "large"
} as const;
/** One of `WidgetSize`. */
export type WidgetSize = (typeof WidgetSize)[keyof typeof WidgetSize];
