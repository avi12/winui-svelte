import { learnApiUrl } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { ValueKind } from "winui-svelte-ide/previews/value-kinds/value-kind-table.ts";

// The Learn page of the type each kind of value is, one home for the table the hover pictures link through
const TYPES = new Map<ValueKind, {
   label: string;
   url: string 
}>([
  [ValueKind.COLOR, {
     label: "Color",
     url: "https://learn.microsoft.com/uwp/api/windows.ui.color" 
  }],
  [ValueKind.BRUSH, {
     label: "Brush",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.Media.Brush" }) 
  }],
  [ValueKind.THICKNESS, {
     label: "Thickness",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.Thickness" }) 
  }],
  [ValueKind.CORNER_RADIUS, {
     label: "CornerRadius",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.CornerRadius" }) 
  }],
  [ValueKind.FONT_FAMILY, {
     label: "FontFamily",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.Media.FontFamily" }) 
  }],
  [ValueKind.FONT_WEIGHT, {
     label: "FontWeight",
     url: "https://learn.microsoft.com/uwp/api/windows.ui.text.fontweight" 
  }],
  [ValueKind.FONT_STYLE, {
     label: "FontStyle",
     url: "https://learn.microsoft.com/uwp/api/windows.ui.text.fontstyle" 
  }],
  [ValueKind.HORIZONTAL_ALIGNMENT, {
     label: "HorizontalAlignment",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.HorizontalAlignment" }) 
  }],
  [ValueKind.VERTICAL_ALIGNMENT, {
     label: "VerticalAlignment",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.VerticalAlignment" }) 
  }],
  [ValueKind.ORIENTATION, {
     label: "Orientation",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.Controls.Orientation" }) 
  }],
  [ValueKind.TEXT_ALIGNMENT, {
     label: "TextAlignment",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.TextAlignment" }) 
  }],
  [ValueKind.STRETCH, {
     label: "Stretch",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.Media.Stretch" }) 
  }],
  [ValueKind.PEN_CAP, {
     label: "PenLineCap",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.Media.PenLineCap" }) 
  }],
  [ValueKind.PEN_JOIN, {
     label: "PenLineJoin",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.Media.PenLineJoin" }) 
  }],
  [ValueKind.IMAGE, {
     label: "ImageSource",
     url: learnApiUrl({ type: "Microsoft.UI.Xaml.Media.ImageSource" }) 
  }]
]);

/** The Learn page of the type of a value of this kind, or none when the kind is a plain string or has no page. */
export function valueKindDoc(kind: ValueKind) {
  return TYPES.get(kind);
}
