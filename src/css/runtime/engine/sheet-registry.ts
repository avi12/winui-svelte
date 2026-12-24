import type { Keyframes, StyleSheetData } from "#src/css/translate/types.js";
import type { ElementStyle } from "./element-style.ts";
import type { CssNative } from "./runtime-types.ts";
import type { RankedRule } from "#src/css/translate/engine/cascade.js";
import { layeredRules } from "./providers.ts";
import { builtStyles, extraGroups, stylesByXaml } from "./style-cache.ts";
import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { RESOURCES_TARGET, XAML_SEPARATOR } from "#src/css/translate/engine/property-kit.js";
import { reportUiError } from "#src/runtime/ui-errors.js";

const RANK_STRIDE = 100_000;

const ID_SEPARATOR = "#";

interface RegisteredSheet {
  sheet: StyleSheetData;
  /** Keeps its place in the cascade when a hot reload replaces it. */
  sequence: number;
  /** Counts the times the sheet was registered, to tell its rules from the ones it replaced. */
  version: number;
}

const sheets = new Map<string, RegisteredSheet>();

export const elements = new Set<ElementStyle>();

/** What else follows the sheets: a Style prop built from class names, rebuilt when its rules change. */
export const followers = new Set<{ refresh(): void }>();

const warned = new Set<string>();

// The `@keyframes` of every sheet, by name (a later sheet's replaces an earlier one's).
export let keyframesByName = new Map<string, Keyframes>();

let keyframesSignature = "";

export let keyframesVersion = 0;

export let native: CssNative | null = null;

export let rules: RankedRule[] = [];

let nextSequence = 0;

/** Warns about a message the first time only. */
export function warnOnce(message: string) {
  if (!warned.has(message)) {
    warned.add(message);
    process.stderr.write(`winui-svelte css: ${message}\n`);
  }
}

// The id of the sheet a rule's id names.
/** The identifier of the sheet a class is scoped to. */
export function sheetIdOf(id: string) {
  return id.slice(0, id.lastIndexOf(ID_SEPARATOR));
}

/** A rule's id with its sheet's version, to tell it from the same rule of a sheet a hot reload replaced. */
export function versionedId(id: string) {
  return `${id}@${sheets.get(sheetIdOf(id))?.version ?? 0}`;
}

function rebuildRules() {
  const registered = [...sheets.values()];
  const layered = layeredRules?.(registered.map(({ sheet }) => sheet));
  rules = registered.flatMap(({ sheet, sequence }, i) => (layered?.[i] ?? sheet.rules).map(rule => ({
    rule,
    id: `${sheet.id}${ID_SEPARATOR}${rule.order}`,
    rank: sequence * RANK_STRIDE + rule.order
  })));
  builtStyles.clear();
  const declared = [...sheets.values()].flatMap(({ sheet }) => sheet.keyframes);
  keyframesByName = new Map(declared.map(keyframes => [keyframes.name, keyframes] as const));
  const signature = JSON.stringify([...keyframesByName.values()]);
  const isChanged = signature !== keyframesSignature;
  if (isChanged) {
    keyframesSignature = signature;
    keyframesVersion++;
  }
}

function mergeResources(registered: RegisteredSheet) {
  const xaml = registered.sheet.resourcesXaml;
  const currentNative = native;
  const canMerge = currentNative !== null && xaml !== null;
  if (!canMerge) {
    return;
  }

  currentNative.mergeIntoApplication(currentNative.loadDictionary(xaml));
}

function refreshAll() {
  for (const element of [...elements, ...followers]) {
    // A sheet that changed with its component (a tag swapped for another) reaches the old element
    // first, which may not take it, and an edited sheet may hold a rule an element cannot take.
    // Report it, keep the style the element had, and carry on to the others and to the swap, which
    // an exception here would abort and leave wedged. Thrown again (in a microtask, say), it would
    // be uncaught, and end the window's thread: the window would vanish while the dev server ran on.
    try {
      element.refresh();
    } catch (error) {
      reportUiError({
        error,
        origin: "restyling an element for a changed stylesheet"
      });
    }
  }
}

// A group is known by all it handles: one that only applies a write has no
// property of its own, and two groups may read the same property.
function groupKey({ members, writes = {} }: PropertyGroup) {
  return [...members, ...Object.keys(writes)].join(" ");
}

/**
 * Opts into property groups the built-in ones leave out (a gradient
 * background, a transform, an outline: each costs a parser): a sheet that needs
 * one registers it before the sheet. The same group again changes nothing.
 */
export function registerPropertyGroups(groups: readonly PropertyGroup[]) {
  for (const group of groups) {
    extraGroups.set(groupKey(group), group);
  }
}

// The rules' custom properties are resources of the element, merged for the
// lowest priority first: the last dictionary merged wins a key.
/** The writes a sheet's resources ask for. */
export function resourceWrites(matched: readonly RankedRule[]) {
  const xamls = matched.flatMap(({ rule }) => rule.resourcesXaml ?? []);
  return xamls.length === 0 ? [] : [{
    target: RESOURCES_TARGET,
    value: xamls.join(XAML_SEPARATOR)
  }];
}

// What a group beyond the built-in ones registered to apply a write.
/** The handler that carries out a write. */
export function writeHandler(target: string) {
  return [...extraGroups.values()].map(group => group.writes?.[target]).find(handler => handler !== undefined);
}

/**
 * Registers a translated stylesheet. The same id replaces the sheet (hot
 * reload): its custom properties are merged again after the old ones, so
 * they win, and every live element re-applies.
 */
export function registerStyleSheet(sheet: StyleSheetData) {
  const previous = sheets.get(sheet.id);
  const registered: RegisteredSheet = {
    sheet,
    sequence: previous?.sequence ?? nextSequence++,
    version: (previous?.version ?? 0) + 1
  };
  sheets.set(sheet.id, registered);
  rebuildRules();
  mergeResources(registered);
  refreshAll();
}

/** The ids of the stylesheets registered now. */
export function styleSheetIds() {
  return [...sheets.keys()];
}

/** Removes a stylesheet, and every live element re-applies. */
export function unregisterStyleSheet(id: string) {
  sheets.delete(id);
  rebuildRules();
  refreshAll();
}

/**
 * Connects the runtime to WinUI. Called once, after Application.create has
 * installed WinUI's own resources: sheets registered before it (component
 * modules load first) are merged now.
 */
export function installCssRuntime(implementation: CssNative) {
  native = implementation;
  for (const registered of sheets.values()) {
    mergeResources(registered);
  }

  builtStyles.clear();
  stylesByXaml.clear();
  refreshAll();
}
