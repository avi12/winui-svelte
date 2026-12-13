import { LEARN_PAGES, learnApiUrl } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { SpotKind } from "winui-svelte-ide/previews/spots/spot-types.ts";
import { ValueKind } from "winui-svelte-ide/previews/value-kinds/value-kind-table.ts";

const COLOR_DOC = {
  label: "Color",
  url: learnApiUrl({ type: "Windows.UI.Color" })
};
const FONT_FAMILY_DOC = {
  label: "FontFamily",
  url: learnApiUrl({ type: "Microsoft.UI.Xaml.Media.FontFamily" })
};

// The Learn page of the type each kind of value is, one home for the table the hover pictures link through
const TYPES = new Map<ValueKind, {
   label: string;
   url: string 
}>([
  [ValueKind.COLOR, COLOR_DOC],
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
  [ValueKind.FONT_FAMILY, FONT_FAMILY_DOC],
  [ValueKind.FONT_WEIGHT, {
     label: "FontWeight",
     url: learnApiUrl({ type: "Windows.UI.Text.FontWeight" }) 
  }],
  [ValueKind.FONT_STYLE, {
     label: "FontStyle",
     url: learnApiUrl({ type: "Windows.UI.Text.FontStyle" }) 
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

const SPOT_KINDS = new Map<SpotKind, {
  label: string;
  url: string;
}>([
  [SpotKind.GLYPH, {
    label: "Segoe Fluent Icons",
    url: LEARN_PAGES.GLYPHS
  }],
  [SpotKind.COLOR, COLOR_DOC],
  [SpotKind.FONT, FONT_FAMILY_DOC]
]);

/** The Learn page of the type of a value of this kind, or none when the kind is a plain string or has no page. */
export function valueKindDoc(kind: ValueKind) {
  return TYPES.get(kind);
}

/** The Learn page of what a glyph, color or font family value is, for the popup of a value of that kind. */
export function spotKindDoc(kind: SpotKind) {
  return SPOT_KINDS.get(kind);
}
