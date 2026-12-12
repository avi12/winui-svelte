import { PreviewFeature } from "winui-svelte-ide/previews/css-previews.ts";

/** `PreviewFeature.VALUE` is drawn by the VS Code editor itself; WebStorm has no such preview to switch. */
function omitEditorDrawn({ VALUE: _editorDrawn, ...features }: typeof PreviewFeature) {
  return features;
}

/** Every preview the user can turn off: the CSS and layout ones and the picture one. */
export const PreviewSwitch = {
  ...omitEditorDrawn(PreviewFeature),
  PICTURE: "picture"
} as const;
export type PreviewSwitch = (typeof PreviewSwitch)[keyof typeof PreviewSwitch];

/** What the settings page says about each preview. */
export const PREVIEW_DESCRIPTIONS = {
  [PreviewSwitch.GRADIENT]: {
    label: "Gradient bar",
    description: "A bar of the stops beside linear-gradient(), radial-gradient() and a LinearGradientBrush"
  },
  [PreviewSwitch.CONTRAST]: {
    label: "Contrast ratio",
    description: "The WCAG ratio and its AA or AAA verdict after a text color that sits with a background color"
  },
  [PreviewSwitch.EASING]: {
    label: "Easing curve",
    description: "The curve of an easing beside its value, and the timeline of a transition or animation"
  },
  [PreviewSwitch.BOX]: {
    label: "Box model and grid tracks",
    description: "The box model of padding, margin, border-width and border-radius, and grid tracks, in pixels"
  },
  [PreviewSwitch.DECLARATION]: {
    label: "What a declaration becomes",
    description: "The WinUI property a CSS declaration sets, or why it has no meaning"
  },
  [PreviewSwitch.MEDIA]: {
    label: "Media query answer",
    description: "Whether an @media condition holds in the assumed environment"
  },
  [PreviewSwitch.SHADOW]: {
    label: "Shadow depth and material",
    description: "The shadow depth ladder of -winui-elevation and box-shadow, and the material of a backdrop"
  },
  [PreviewSwitch.CURSOR]: {
    label: "Cursor shape",
    description: "A small drawing of the mouse cursor beside the keyword of a cursor declaration, larger in the popup"
  },
  [PreviewSwitch.PICTURE]: {
    label: "Picture previews",
    description:
      "The picture beside the path of an icon or image (a tray menu item, a thumbnail button, an Image source), larger in the popup"
  }
} as const satisfies Record<
  PreviewSwitch,
  {
    label: string;
    description: string;
  }
>;
