import type { UnsupportedArea } from "./area.ts";

/** Text, fonts, lists and generated content. */
export const TEXT_REASONS: UnsupportedArea = {
  properties: [
    {
      names: ["content"],
      reason: "WinUI has no generated content"
    },
    {
      names: ["list-style"],
      reason: "WinUI has no lists to mark"
    },
    {
      names: ["text-indent"],
      reason: "WinUI has no text indent"
    },
    {
      names: ["caret-color"],
      reason: "the caret follows Foreground"
    },
    {
      names: ["text-box-trim"],
      reason: "WinUI cannot trim the line box"
    },
    {
      names: ["font-variation-settings"],
      reason: "WinUI has no API for a variable font's axes; name a named instance in font-family (\"Segoe UI Variable Display\"), set the weight with font-weight and the width with font-stretch, and WinUI applies the optical size from the font size"
    },
    {
      names: ["accent-color"],
      reason: "WinUI's accent color is the system's; override its resources instead (--accent-fill-color-default)"
    },
    {
      names: ["forced-color-adjust"],
      reason: "WinUI's high contrast theme recolors controls through theme resources, which an element cannot opt out of; set its colors in an @media (forced-colors: active) rule with a system color (Canvas, CanvasText, ButtonFace...) or var(--system-color-...-color)"
    }
  ],
  values: []
};
