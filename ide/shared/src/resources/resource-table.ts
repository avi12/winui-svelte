import raw from "../../../webstorm/src/main/resources/winui-ide-data.json" with { type: "json" };
import { z } from "zod";

const resourceSchema = z.object({
  name: z.string(),
  property: z.string(),
  kind: z.string(),
  description: z.string(),
  value: z.string().optional(),
  light: z.string().optional(),
  dark: z.string().optional(),
  chain: z.array(z.string()).optional(),
  isAccent: z.literal(true).optional(),
  isAcrylic: z.literal(true).optional(),
  stops: z.tuple([z.array(z.string()), z.array(z.string())]).optional(),
  docs: z.array(
          z.object({
    label: z.string(),
    url: z.string()
  })
        ).optional()
});
const styleSchema = z.object({
  name: z.string(),
  target: z.string(),
  basedOn: z.string().optional(),
  background: z.string().optional(),
  foreground: z.string().optional(),
  border: z.string().optional(),
  cornerRadius: z.number().optional(),
  fontSize: z.number().optional(),
  fontWeight: z.string().optional()
});
const tableSchema = z.object({
  resources: z.array(resourceSchema),
  styles: z.array(styleSchema)
});
const table = tableSchema.parse(raw);
const byName = new Map(table.resources.map(resource => [resource.name, resource]));
const styleByName = new Map(table.styles.map(style => [style.name, style]));
const byProperty = new Map(table.resources.map(resource => [resource.property, resource]));

/**
 * Every WinUI resource a `var(--name)` can name, with the color it shows in the light and the dark theme where it
 * has one.
 */
export function winuiResources() {
  return table.resources;
}

/**
 * The resource a custom property such as `--card-background-fill-color-default` names, or undefined for a property
 * of the app's own.
 */
export function resourceOfProperty(property: string) {
  return byProperty.get(property);
}

/** The resource of a WinUI name such as `ControlCornerRadius`, or undefined for a name WinUI does not define. */
export function resourceNamed(name: string) {
  return byName.get(name);
}

/** Every WinUI style key, with the control it styles and how it looks. */
export function winuiStyles() {
  return table.styles;
}

/** The style a key such as `AccentButtonStyle` names, or undefined for a key WinUI does not define. */
export function winuiStyleOf(name: string) {
  return styleByName.get(name);
}

/** The CSS syntax a resource of each kind stands for; a kind not named here has none a property could check. */
const SYNTAX_BY_KIND = new Map([
  ["Brush", "<color>"],
  ["Color", "<color>"],
  ["CornerRadius", "<length>{1,4}"],
  ["Thickness", "<length>{1,4}"],
  ["Double", "<number> | <length>"],
  ["FontFamily", "<family-name>"],
  ["FontWeight", "<font-weight-absolute>"]
]);
const MAX_ALIAS_HOPS = 8;

// The kind of the value a resource stands for: an alias followed through its chain to the first resource that is not one
function resolvedKindOf(resource: { kind: string; chain?: readonly string[] | undefined; light?: string | undefined }) {
  const hops = (resource.chain ?? []).slice(1, MAX_ALIAS_HOPS);
  const target = hops.map(name => byName.get(name)?.kind).find(kind => kind !== undefined && kind !== "Alias");
  // An alias whose chain ends in a system color (Transparent) still shows a color
  const shown = resource.light === undefined ? undefined : "Color";
  return resource.kind === "Alias" ? target ?? shown : resource.kind;
}

/** The CSS syntax a resource's `var(--name)` declares, as `@property` would (`<color>`, `<length>{1,4}`), or undefined. */
export function resourceSyntaxOf(resource: { kind: string; chain?: readonly string[] | undefined; light?: string | undefined }) {
  const kind = resolvedKindOf(resource);
  return kind === undefined ? undefined : SYNTAX_BY_KIND.get(kind);
}
