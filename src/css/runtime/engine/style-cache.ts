import type { BuiltStyle } from "./style-build.ts";
import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";

export const builtStyles = new Map<string, BuiltStyle>();

export const stylesByXaml = new Map<string, object>();

// The groups beyond the built-in ones that sheets have opted into, by member.
export const extraGroups = new Map<string, PropertyGroup>();
