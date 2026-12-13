// The value of each typed WinUI theme resource (a size, a radius, a thickness, a weight, a family, a string, a
// boolean), read from generic.xaml and written the way CSS writes it, for the editors to show beside the name.

const TYPED = /<(?<tag>x:Double|Thickness|CornerRadius|FontWeight|FontFamily|x:String|x:Boolean|GridLength)\s+x:Key="(?<key>[^"]+)">(?<value>[^<]*)<\/[\w:]+>/gu;
const PIXEL_NAME = /(?:FontSize|Width|Height|Size|Spacing|Offset|Gap|Radius)$/u;
const FONT_WEIGHTS = new Map([
  ["Thin", 100],
  ["ExtraLight", 200],
  ["Light", 300],
  ["SemiLight", 350],
  ["Normal", 400],
  ["Medium", 500],
  ["SemiBold", 600],
  ["Bold", 700],
  ["ExtraBold", 800],
  ["Black", 900]
]);
const EDGES_OF_TWO = 2;
const EDGES_OF_FOUR = 4;

function edgesOf({ value, isXamlThickness }: {
  value: string;
  isXamlThickness: boolean;
}) {
  const parts = value.split(",").map(part => part.trim());
  const isUniform = parts.every(part => part === parts[0]);
  if (isUniform) {
    return `${parts[0]}px`;
  }

  const [first = "0", second = "0", third = "0", fourth = "0"] = parts;
  const isPair = parts.length === EDGES_OF_TWO;
  if (isPair) {
    return `${second}px ${first}px`;
  }

  const isFour = parts.length === EDGES_OF_FOUR;
  if (!isFour) {
    return value;
  }

  // XAML writes a thickness left, top, right, bottom and CSS top, right, bottom, left; a corner radius is the same in both
  return isXamlThickness ? `${second}px ${third}px ${fourth}px ${first}px` : `${first}px ${second}px ${third}px ${fourth}px`;
}

function writtenValue({ tag, key, value }: {
  tag: string;
  key: string;
  value: string;
}) {
  switch (tag) {
    case "Thickness":
      return edgesOf({
        value,
        isXamlThickness: true
      });
    case "CornerRadius":
      return edgesOf({
        value,
        isXamlThickness: false
      });
    case "FontWeight": {
      const weight = FONT_WEIGHTS.get(value);
      return weight === undefined ? value : `${value} (${weight})`;
    }

    case "x:Double":
    case "GridLength": {
      const isPixels = PIXEL_NAME.test(key) && !Number.isNaN(Number(value));
      return isPixels ? `${value}px` : value;
    }
    default:
      return value;
  }
}

/** The CSS-written value of every typed resource of the XAML, by name; the first definition of a name wins. */
export function typedValuesOf(xaml: string) {
  const values = new Map<string, string>();
  for (const match of xaml.matchAll(TYPED)) {
    const { tag, key, value } = match.groups ?? {};
    const isUnseen = tag !== undefined && key !== undefined && value !== undefined && !values.has(key);
    if (isUnseen) {
      values.set(
        key, writtenValue({
        tag,
        key,
        value: value.trim()
      })
      );
    }
  }

  return values;
}
