import { translation } from "#src/css/translate/animation/motion-properties.js";
import { OUTPUT_CONTENT, OUTPUT_SETTER, setter } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { SHADOW_CAST_ON, SHADOW_MODE, ShadowMode } from "#src/css/translate/shape/shadow/shadow-mode.js";
import { parseShadowLayer } from "#src/css/parse/paint/box-shadow.js";
import { Reader } from "#src/css/parse/syntax/reader.js";
import { splitCommas } from "#src/css/parse/math/values.js";

const ELEVATION = "-winui-elevation";
const BOX_SHADOW = "box-shadow";
const NONE = "none";

/**
 * The elements that draw a shadow of their own unless IsDefaultShadowEnabled
 * is off (a flyout's and a menu's presenter), which `box-shadow: none` turns
 * off. The metadata test keeps it the list of the types that have the property.
 */
export const DEFAULT_SHADOW_OWNERS: ReadonlySet<string> = new Set(["flyout-presenter", "menu-flyout-presenter"]);

// The Z of Translation is a ThemeShadow's depth; the X and Y are what `translate`
// says, read again without reporting (the translate group has reported already).
function translationWithDepth({ input, depth }: {
  input: GroupInput;
  depth: number;
}) {
  const declaration = input.computed.get("translate");
  const silent = {
    ...input.options,
    report() {}
  };
  const lengths = declaration === undefined ? [] : translation(new Reader(declaration, silent));
  const [first] = lengths;
  const [x = "0", y = "0"] = first?.kind === OUTPUT_SETTER ? first.value.split(",") : [];
  return setter({
    property: "Translation",
    value: `${x},${y},${depth}`
  });
}

// A ThemeShadow of this depth: the Shadow, and the Z of the Translation.
function themeShadow({ input, reader, depth }: {
  input: GroupInput;
  reader: Reader;
  depth: number;
}) {
  const hasReceivers = input.computed.has(SHADOW_CAST_ON);
  if (!hasReceivers) {
    reader.warn(`${reader.declaration.property}: a ThemeShadow draws with no receivers on Windows 11 and later; earlier, it draws only on elements named in its Receivers, which a Style cannot set (-winui-shadow-cast-on names a group of them)`);
  }

  return [
    {
      kind: OUTPUT_CONTENT,
      property: "Shadow",
      xaml: "<ThemeShadow/>"
    } as const,
    translationWithDepth({
      input,
      depth
    })
  ];
}

/**
 * `-winui-elevation`: a length in px, the depth of a ThemeShadow. It sets the
 * element's Shadow to a ThemeShadow and the Z of its Translation to the depth
 * (WinUI draws the shadow from how far the element is lifted: 16 for a card, 32
 * for a flyout). WinUI's shadow has no blur, offset, spread or color to set.
 * Windows 11 casts the shadow with no more; before it (or with an app that
 * targets an older Windows SDK) a ThemeShadow draws only on the elements in its
 * Receivers, which a Style cannot name.
 */
function elevation(input: GroupInput) {
  const reader = input.reading(ELEVATION);
  const word = reader.single();
  const depth = word === null ? null : reader.pixels(word);
  const isDepthMissing = depth === null;
  if (isDepthMissing) {
    return [];
  }

  return themeShadow({
    input,
    reader,
    depth
  });
}

/**
 * `box-shadow`: the first shadow of the list becomes a ThemeShadow whose depth
 * is its blur radius (or its larger offset when it has no blur); `none` on a
 * flyout's or a menu's presenter turns off the shadow it draws by default
 * (IsDefaultShadowEnabled). WinUI's shadow
 * takes no offset, spread or color, which a warning says; an `inset` one is
 * drawn by the shadow group. `-winui-elevation` wins where both are written. With
 * `-winui-shadow: composition` the shadow group draws it instead, and this
 * group lowers nothing.
 */
function boxShadow(input: GroupInput) {
  const reader = input.reading(BOX_SHADOW);
  const isComposition = input.computed.get(SHADOW_MODE)?.value.trim().toLowerCase() === ShadowMode.COMPOSITION;
  // An inset shadow is the shadow group's, which draws it with Composition
  const outer = splitCommas(reader.declaration.value).filter(layer => parseShadowLayer(layer)?.isInset !== true);
  const [first = NONE] = outer;
  const isNone = first.trim().toLowerCase() === NONE;
  const isOwnShadowOff = isNone && DEFAULT_SHADOW_OWNERS.has(input.options.elementType ?? "");
  if (isOwnShadowOff) {
    return [
      setter({
        property: "IsDefaultShadowEnabled",
        value: "False"
      })
    ];
  }

  const isLoweredElsewhere = isComposition || isNone;
  if (isLoweredElsewhere) {
    return [];
  }

  const shadow = parseShadowLayer(first);
  const isShadowMissing = shadow === null;
  if (isShadowMissing) {
    reader.expected("offset-x offset-y [blur [spread]] [color]");
    return [];
  }

  const depth = shadow.blur > 0 ? shadow.blur : Math.max(Math.abs(shadow.x), Math.abs(shadow.y));
  const hasMore = outer.length > 1;
  if (hasMore) {
    reader.warn(`${BOX_SHADOW}: only the first shadow is used (an element has one Shadow)`);
  }

  return themeShadow({
    input,
    reader,
    depth
  });
}

/**
 * The property groups of `-winui-elevation` and `box-shadow`. Apart from
 * the built-in groups, as the gradients are: a sheet that uses one registers
 * them (`registerPropertyGroups`), so a window with none carries no parser.
 */
export function surfaceGroups() {
  return [
    {
      members: [BOX_SHADOW],
      lower: boxShadow
    },
    {
      members: [ELEVATION],
      lower: elevation
    }
  ] satisfies PropertyGroup[];
}

/** The members the surface groups are lowered from. */
export const SURFACE_MEMBERS = [ELEVATION, BOX_SHADOW];
