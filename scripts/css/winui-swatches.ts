// The color a WinUI theme resource shows in the light and in the dark theme,
// read from generic.xaml's `Light` and `Default` (dark) dictionaries, for the
// editors' swatch beside `var(--card-background-fill-color-default)`.
// A color that follows the system accent is shown with Windows' default accent
// palette and marked so; a brush with an Opacity folds it into the alpha; an
// acrylic brush shows its fallback color; a gradient brush keeps its stops.

const THEME_DICTIONARY = /^ {8}<ResourceDictionary x:Key="(\w+)">/u;
const COLOR_ELEMENT = /<Color\s+x:Key="([^"]+)">([^<]+)<\/Color>/u;
const BRUSH_ELEMENT = /<(?:media:)?SolidColorBrush\s+x:Key="([^"]+)"\s+Color="([^"]+)"(?:[^>]*Opacity="(?<opacity>[\d.]+)")?/u;
const ACRYLIC_ELEMENT = /<AcrylicBrush\s+x:Key="([^"]+)"[^>]*?FallbackColor="([^"]+)"/u;
const GRADIENT_START = /<LinearGradientBrush\s+x:Key="([^"]+)"/u;
const GRADIENT_STOP = /<GradientStop\b[^>]*?Color="([^"]+)"/u;
const GRADIENT_END = /<\/LinearGradientBrush>/u;
const ALIAS_ELEMENT = /<StaticResource\s+x:Key="([^"]+)"\s+ResourceKey="([^"]+)"/u;
const REFERENCE = /^\{(?:Static|Theme)Resource\s+([^}]+)\}$/u;
const HEX_COLOR = /^#([\da-f]{6}|[\da-f]{8})$/iu;
const TRANSPARENT = "transparent";
const OPAQUE_ALPHA = "ff";
const ALPHA_DIGITS = 2;
const ALPHA_COLOR_DIGITS = 8;
const HEX_RADIX = 16;
const MAX_REFERENCE_DEPTH = 8;

// Windows' default accent (blue) palette: what an app shows until the user picks another accent
const DEFAULT_ACCENT = new Map([
  ["SystemAccentColor", "#0078d4"],
  ["SystemAccentColorLight1", "#429ce3"],
  ["SystemAccentColorLight2", "#76b9ed"],
  ["SystemAccentColorLight3", "#99ebff"],
  ["SystemAccentColorDark1", "#005a9e"],
  ["SystemAccentColorDark2", "#004275"],
  ["SystemAccentColorDark3", "#002642"]
]);

const SwatchTheme = {
  LIGHT: "light",
  DARK: "dark"
} as const;

type SwatchTheme = typeof SwatchTheme[keyof typeof SwatchTheme];

const themeOfDictionary = new Map<string, SwatchTheme>([
  ["Light", SwatchTheme.LIGHT],
  ["Default", SwatchTheme.DARK]
]);

interface Definition {
  value: string;
  opacity?: number;
  isAcrylic?: boolean;
  stops?: string[];
}

/** What a resource's swatch stands for beyond its two colors, when there is more to say. */
interface SwatchDetails {
  /** The resources followed from this one to the color, this one first (`AccentButtonBackground`, `AccentFillColorDefaultBrush`, `SystemAccentColor`). */
  chain: string[];
  /** The color follows the user's accent; the swatch shows Windows' default. */
  isAccent?: true;
  /** An acrylic brush, shown with its fallback color. */
  isAcrylic?: true;
  /** A gradient brush's stops, light then dark. */
  stops?: [string[], string[]];
}

// XAML writes #AARRGGBB; CSS writes #RRGGBBAA, and an opaque color needs no alpha.
function cssColorOf(xamlColor: string) {
  const isTransparent = xamlColor === "Transparent";
  if (isTransparent) {
    return TRANSPARENT;
  }

  const digits = HEX_COLOR.exec(xamlColor)?.[1]?.toLowerCase();
  const isHex = digits !== undefined;
  if (!isHex) {
    return undefined;
  }

  const hasAlpha = digits.length === ALPHA_COLOR_DIGITS;
  if (!hasAlpha) {
    return `#${digits}`;
  }

  const alpha = digits.slice(0, ALPHA_DIGITS);
  const color = digits.slice(ALPHA_DIGITS);
  return alpha === OPAQUE_ALPHA ? `#${color}` : `#${color}${alpha}`;
}

function withOpacity({ css, opacity }: { css: string; opacity: number | undefined }) {
  const isPlain = opacity === undefined || css === TRANSPARENT;
  if (isPlain) {
    return css;
  }

  const color = css.slice(1, 1 + ALPHA_COLOR_DIGITS - ALPHA_DIGITS);
  const alphaHex = css.length > 1 + ALPHA_COLOR_DIGITS - ALPHA_DIGITS ? css.slice(-ALPHA_DIGITS) : OPAQUE_ALPHA;
  const alpha = Math.round(Number.parseInt(alphaHex, HEX_RADIX) * opacity);
  const written = alpha.toString(HEX_RADIX).padStart(ALPHA_DIGITS, "0");
  return written === OPAQUE_ALPHA ? `#${color}` : `#${color}${written}`;
}

interface Walk {
  chain: string[];
  css?: string;
  stops?: string[];
  opacity: number;
  isAccent: boolean;
  isAcrylic: boolean;
}

// One resource of a walk: where it ends (a color, a gradient or nothing), or the resource it points at next
function stepOf({ definitions, name, found }: {
  definitions: ReadonlyMap<string, Definition>;
  name: string;
  found: Walk;
}) {
  const accent = DEFAULT_ACCENT.get(name);
  if (accent !== undefined) {
    return {
       end: {
       ...found,
       css: accent,
       isAccent: true 
    } 
    };
  }

  const definition = definitions.get(name);
  if (definition === undefined) {
    return { end: undefined };
  }

  const here = {
    ...found,
    opacity: found.opacity * (definition.opacity ?? 1),
    isAcrylic: found.isAcrylic || definition.isAcrylic === true
  };
  if (definition.stops !== undefined) {
    return {
       end: {
       ...here,
       stops: definition.stops 
    } 
    };
  }

  const next = REFERENCE.exec(definition.value)?.[1];
  if (next !== undefined) {
    return {
       next,
       found: here 
    };
  }

  const css = cssColorOf(definition.value);
  const end = css === undefined
    ? undefined
    : {
      ...here,
      css
    };
  return {
    end
  };
}

// Follows references from a resource to the color (or the gradient) it ends at, as a loop so a cycle simply stops
function walk({ definitions, name }: {
  definitions: ReadonlyMap<string, Definition>;
  name: string;
}) {
  let found: Walk = {
    chain: [],
    opacity: 1,
    isAccent: false,
    isAcrylic: false
  };
  let current = name;
  for (let depth = 0; depth <= MAX_REFERENCE_DEPTH; depth += 1) {
    if (found.chain.includes(current)) {
      return undefined;
    }

    const step = stepOf({
      definitions,
      name: current,
      found: {
         ...found,
         chain: [...found.chain, current] 
      }
    });
    if ("end" in step) {
      return step.end;
    }

    found = step.found;
    current = step.next;
  }

  return undefined;
}

// A gradient stop is a color or a reference to one; a stop that names another gradient has no single color
function stopColor({ definitions, written }: {
  definitions: ReadonlyMap<string, Definition>;
  written: string;
}) {
  const target = REFERENCE.exec(written)?.[1];
  if (target === undefined) {
    return cssColorOf(written);
  }

  const found = walk({
    definitions,
    name: target
  });
  return found?.css === undefined
    ? undefined
    : withOpacity({
      css: found.css,
      opacity: found.opacity
    });
}

function resolved({ definitions, name }: {
  definitions: ReadonlyMap<string, Definition>;
  name: string;
}) {
  const found = walk({
    definitions,
    name
  });
  if (found === undefined) {
    return undefined;
  }

  const stops = found.stops?.flatMap(written => stopColor({
    definitions,
    written
  }) ?? []);
  const css = stops === undefined
    ? found.css
    : stops[0];
  if (css === undefined) {
    return undefined;
  }

  const isPlain = stops === undefined && found.opacity === 1;
  return {
    css: isPlain || stops !== undefined ? css : withOpacity({
      css,
      opacity: found.opacity
    }),
    chain: found.chain,
    isAccent: found.isAccent,
    isAcrylic: found.isAcrylic,
    ...stops !== undefined && {
      stops
    }
  };
}

function definitionOf(line: string) {
  const color = COLOR_ELEMENT.exec(line);
  if (color?.[1] !== undefined && color[2] !== undefined) {
    return {
      key: color[1],
      definition: {
        value: color[2].trim()
      } satisfies Definition
    };
  }

  const brush = BRUSH_ELEMENT.exec(line);
  if (brush?.[1] !== undefined && brush[2] !== undefined) {
    const opacity = brush.groups?.["opacity"];
    return {
      key: brush[1],
      definition: {
        value: brush[2].trim(),
        ...opacity !== undefined && {
          opacity: Number(opacity)
        }
      } satisfies Definition
    };
  }

  const acrylic = ACRYLIC_ELEMENT.exec(line);
  if (acrylic?.[1] !== undefined && acrylic[2] !== undefined) {
    return {
      key: acrylic[1],
      definition: {
        value: acrylic[2].trim(),
        isAcrylic: true
      } satisfies Definition
    };
  }

  const alias = ALIAS_ELEMENT.exec(line);
  if (alias?.[1] !== undefined && alias[2] !== undefined) {
    return {
      key: alias[1],
      definition: {
        value: `{StaticResource ${alias[2]}}`
      } satisfies Definition
    };
  }

  return undefined;
}

// A gradient spans lines: its start opens it in the current dictionary, each stop joins it, its end closes it
function gradientAt({ line, current, gradient }: {
  line: string;
  current: Map<string, Definition> | undefined;
  gradient: Definition | undefined;
}) {
  const key = GRADIENT_START.exec(line)?.[1];
  const isStart = current !== undefined && key !== undefined;
  const open = isStart ? {
     value: "",
     stops: [] 
  } : gradient;
  if (isStart) {
    current?.set(key, open ?? { value: "" });
  }

  const stop = GRADIENT_STOP.exec(line)?.[1];
  if (stop !== undefined) {
    open?.stops?.push(stop);
  }

  return GRADIENT_END.test(line) ? undefined : open;
}

function definitionsByTheme(xaml: string) {
  const byTheme = new Map<SwatchTheme, Map<string, Definition>>([
    [SwatchTheme.LIGHT, new Map()],
    [SwatchTheme.DARK, new Map()]
  ]);
  let current: Map<string, Definition> | undefined;
  let gradient: Definition | undefined;
  for (const line of xaml.split("\n")) {
    const dictionary = THEME_DICTIONARY.exec(line)?.[1];
    if (dictionary !== undefined) {
      const theme = themeOfDictionary.get(dictionary);
      current = theme === undefined ? undefined : byTheme.get(theme);
    }

    gradient = gradientAt({
       line,
       current,
       gradient 
    });
    const found = current === undefined ? undefined : definitionOf(line);
    if (found !== undefined) {
      current?.set(found.key, found.definition);
    }
  }

  return byTheme;
}

function detailsOf({ light, dark }: { light: ReturnType<typeof resolved>; dark: ReturnType<typeof resolved> }) {
  const both = [light, dark].filter(found => found !== undefined);
  const [main] = [dark ?? light].filter(found => found !== undefined);
  const isAccent = both.some(found => found.isAccent);
  const isAcrylic = both.some(found => found.isAcrylic);
  const [lightStops, darkStops] = [light?.stops ?? dark?.stops, dark?.stops ?? light?.stops];
  const hasMore = (main?.chain.length ?? 0) > 1 || isAccent || isAcrylic || lightStops !== undefined;
  if (main === undefined || !hasMore) {
    return undefined;
  }

  const details: SwatchDetails = { chain: main.chain };
  Object.assign(
    details,
    isAccent ? { isAccent: true } : {},
    isAcrylic ? { isAcrylic: true } : {},
    lightStops === undefined ? {} : { stops: [lightStops, darkStops ?? lightStops] }
  );
  return details;
}

/**
 * The CSS color of every color, brush and alias of generic.xaml in the light and the dark theme, as
 * `[light, dark]` by resource key, with the details of how it was found as a third member when there is more than
 * the color; a theme where the color has no value is `null`, and a resource with neither is left out.
 */
export function themeSwatches(xaml: string) {
  const byTheme = definitionsByTheme(xaml);
  const lightDefinitions = byTheme.get(SwatchTheme.LIGHT) ?? new Map<string, Definition>();
  const darkDefinitions = byTheme.get(SwatchTheme.DARK) ?? new Map<string, Definition>();
  const swatches = new Map<string, [string | null, string | null] | [string | null, string | null, SwatchDetails]>();
  for (const name of new Set([...lightDefinitions.keys(), ...darkDefinitions.keys(), ...DEFAULT_ACCENT.keys()])) {
    const light = resolved({
      definitions: lightDefinitions,
      name
    });
    const dark = resolved({
      definitions: darkDefinitions,
      name
    });
    const isShown = light !== undefined || dark !== undefined;
    if (!isShown) {
      continue;
    }

    const pair: [string | null, string | null] = [light?.css ?? null, dark?.css ?? null];
    const details = detailsOf({
      light,
      dark
    });
    swatches.set(name, details === undefined ? pair : [...pair, details]);
  }

  return swatches;
}
