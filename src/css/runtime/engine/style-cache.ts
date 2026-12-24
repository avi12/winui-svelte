import { DerivedMap } from "#src/runtime/derived-map.js";
import type { BuiltStyle, LoadedStyle } from "./style-build.ts";
import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";

export const builtStyles = new DerivedMap<string, BuiltStyle>();

export const stylesByXaml = new DerivedMap<string, LoadedStyle>();

// The groups beyond the built-in ones that sheets have opted into, by member.
export const extraGroups = new Map<string, PropertyGroup>();
