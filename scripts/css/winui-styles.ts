// The look of each WinUI style key, read from generic.xaml's `<Style>` elements: the target control, the style it is
// based on and the setters that decide how it looks (fill, text color, border, corner radius, font size and weight),
// each style carrying what it inherits. The editors draw a style's icon and describe it from this.

const STYLE_START = /^(?<indent> *)<Style\s+x:Key="(?<key>[^"]+)"(?<attributes>[^>]*)>/u;
const TARGET_TYPE = /TargetType="(?<value>[^"]+)"/u;
const BASED_ON = /BasedOn="\{StaticResource (?<value>[^}]+)\}"/u;
const SETTER = /<Setter\s+Property="(?<property>\w+)"\s+Value="(?<value>[^"]+)"\s*\/>/u;
const REFERENCE = /^\{(?:Static|Theme)Resource\s+(?<name>[^}]+)\}$/u;
const NUMBER_RESOURCE = /<x:Double\s+x:Key="(?<key>[^"]+)">(?<value>[^<]+)<\/x:Double>/gu;
const RADIUS_RESOURCE = /<CornerRadius\s+x:Key="(?<key>[^"]+)">(?<value>[^<]+)<\/CornerRadius>/gu;
const MAX_CHAIN = 8;
const XML_PREFIX = /^\w+:/u;

/** What a style sets that shows in its icon: brush resource names, a radius and font size in pixels, a weight name. */
interface StyleLook {
  background?: string;
  foreground?: string;
  border?: string;
  cornerRadius?: number;
  fontSize?: number;
  fontWeight?: string;
}

/** One style key of generic.xaml with the control it styles, the style it is based on, and its look including what it inherits. */
interface StyleEntry extends StyleLook {
  name: string;
  target: string;
  basedOn?: string;
}

function numbersOf({ xaml, pattern }: {
  xaml: string;
  pattern: RegExp;
}) {
  const numbers = new Map<string, number>();
  for (const match of xaml.matchAll(pattern)) {
    const key = match.groups?.["key"];
    const first = Number.parseFloat(match.groups?.["value"] ?? "");
    const isUnseen = key !== undefined && !numbers.has(key) && !Number.isNaN(first);
    if (isUnseen) {
      numbers.set(key, first);
    }
  }
  return numbers;
}

function referenceOf(value: string) {
  return REFERENCE.exec(value)?.groups?.["name"] ?? value;
}

function ownLook({ settings, doubles, radii }: {
  settings: ReadonlyMap<string, string>;
  doubles: ReadonlyMap<string, number>;
  radii: ReadonlyMap<string, number>;
}) {
  const look: StyleLook = {};
  const background = settings.get("Background");
  const foreground = settings.get("Foreground");
  const border = settings.get("BorderBrush");
  if (background !== undefined) {
    look.background = referenceOf(background);
  }

  if (foreground !== undefined) {
    look.foreground = referenceOf(foreground);
  }

  if (border !== undefined) {
    look.border = referenceOf(border);
  }

  const radius = settings.get("CornerRadius");
  const size = settings.get("FontSize");
  const weight = settings.get("FontWeight");
  const radiusValue = radius === undefined ? undefined : radii.get(referenceOf(radius)) ?? Number.parseFloat(radius);
  const sizeValue = size === undefined ? undefined : doubles.get(referenceOf(size)) ?? Number.parseFloat(size);
  if (radiusValue !== undefined && !Number.isNaN(radiusValue)) {
    look.cornerRadius = radiusValue;
  }

  if (sizeValue !== undefined && !Number.isNaN(sizeValue)) {
    look.fontSize = sizeValue;
  }

  if (weight !== undefined) {
    look.fontWeight = referenceOf(weight);
  }

  return look;
}

function settingsAfter({ lines, iStart, end }: {
  lines: readonly string[];
  iStart: number;
  end: string;
}) {
  const settings = new Map<string, string>();
  for (let iBody = iStart + 1; iBody < lines.length && !(lines[iBody] ?? "").startsWith(end); iBody += 1) {
    const setter = SETTER.exec(lines[iBody] ?? "")?.groups;
    const property = setter?.["property"];
    const value = setter?.["value"];
    const isFirst = property !== undefined && value !== undefined && !settings.has(property);
    if (isFirst) {
      settings.set(property, value);
    }
  }
  return settings;
}

interface OwnStyle {
  target: string;
  basedOn: string | undefined;
  look: StyleLook;
}

// The look of a style over the looks of the styles it is based on, the nearest winning
function inheritedLook({ style, own }: {
  style: OwnStyle;
  own: ReadonlyMap<string, OwnStyle>;
}) {
  const looks: StyleLook[] = [];
  let current: OwnStyle | undefined = style;
  for (let iLevel = 0; current !== undefined && iLevel < MAX_CHAIN; iLevel += 1) {
    looks.unshift(current.look);
    current = current.basedOn === undefined ? undefined : own.get(current.basedOn);
  }

  return Object.assign({}, ...looks);
}

/** Every style key of the XAML, by name, with its own setters over those of the styles it is based on. */
export function stylesOf(xaml: string) {
  const doubles = numbersOf({
    xaml,
    pattern: NUMBER_RESOURCE
  });
  const radii = numbersOf({
    xaml,
    pattern: RADIUS_RESOURCE
  });
  const own = new Map<string, OwnStyle>();
  const lines = xaml.split("\n");
  for (let iLine = 0; iLine < lines.length; iLine += 1) {
    const start = STYLE_START.exec(lines[iLine] ?? "");
    const key = start?.groups?.["key"];
    const attributes = start?.groups?.["attributes"] ?? "";
    const target = TARGET_TYPE.exec(attributes)?.groups?.["value"]?.replace(XML_PREFIX, "");
    const isNewStyle = start !== null && key !== undefined && target !== undefined && !own.has(key);
    if (isNewStyle) {
      own.set(key, {
        target,
        basedOn: BASED_ON.exec(attributes)?.groups?.["value"],
        look: ownLook({
          settings: settingsAfter({
            lines,
            iStart: iLine,
            end: `${start.groups?.["indent"] ?? ""}</Style>`
          }),
          doubles,
          radii
        })
      });
    }
  }

  return [...own].map(([name, style]) => ({
    name,
    target: style.target,
    ...style.basedOn !== undefined && {
      basedOn: style.basedOn
    },
    ...inheritedLook({
      style,
      own
    })
  } satisfies StyleEntry));
}
