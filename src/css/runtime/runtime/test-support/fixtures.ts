import { fakeInputs } from "#src/css/media/fake-inputs.js";
import type { MediaChange, MediaInputs, MediaStore } from "#src/css/media/features.js";
import { type CssNative, styledElement } from "#src/css/runtime/runtime.js";
import { hasStyle } from "#src/css/runtime/sheets/resources.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { translateStyleSheet } from "#src/css/translate/translate.js";
import { read } from "#src/renderer/host/values/reflect.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import assert from "node:assert/strict";

export const environment: {
  inputs: Partial<MediaInputs>;
  callbacks: Set<() => void>;
  changes: ReadonlySet<MediaChange>[];
} = {
  inputs: {},
  callbacks: new Set(),
  changes: []
};

export const fakeStore: MediaStore = {
  get inputs() {
    return fakeInputs(environment.inputs);
  },
  subscribe({ changes, callback }) {
    environment.changes.push(changes);
    environment.callbacks.add(callback);
    return () => environment.callbacks.delete(callback);
  }
};

const resources = loadWinuiCatalogue();

interface FakeControl {
  style: string | null;
  styleChanges: number;
  columns: string | null;
  assigned: Record<string, unknown>;
  composed: Record<string, string>;
  resources: string[];
  handlers: Map<string, () => void>;
  properties: Record<string, NativeValue>;
  animations: string[];
  // What ends each storyboard, as WinUI's Completed would, in the order they began
  completions: (() => void)[];
  // The sizes held as the control's own value
  held: Record<string, number>;
  // The local values the style attribute wrote, by WinUI property
  locals: Record<string, string>;
  localWrites: number;
  brushes: string[];
  states: Partial<Record<string, string>>;
}

export function control(properties: Record<string, NativeValue> = {}) {
  const states: FakeControl["states"] = {};
  return {
    style: null,
    styleChanges: 0,
    columns: null,
    assigned: {},
    composed: {},
    resources: [],
    handlers: new Map(),
    properties,
    animations: [],
    completions: [],
    held: {},
    locals: {},
    localWrites: 0,
    brushes: [],
    states
  };
}

function isFakeControl(value: object): value is FakeControl {
  return "handlers" in value;
}

export function fake(target: object) {
  if (!isFakeControl(target)) {
    throw new TypeError("not a fake control");
  }

  return target;
}

export function styledFakeElement({ control, elementType, refreshText = () => undefined }: {
  control: object;
  elementType: string;
  refreshText?: () => void;
}) {
  return styledElement({
    control,
    elementType,
    refreshText
  });
}

// WinUI refuses a Style whose property the element's type lacks; a Setter with this value does it here.
const REFUSED_PROPERTY = "Value=\"0.123\"";

// A Setter of Opacity with this value is one the element's type lacks, as
// TextWrapping is on a FontIcon.
const MISSING_OPACITY = "<Setter Property=\"Opacity\" Value=\"0.456\"/>";

export const mergedResources: string[] = [];

export const fakeNative: CssNative = {
  loadDictionary(xaml) {
    const isRefused = xaml.includes(REFUSED_PROPERTY);
    if (isRefused) {
      throw new Error("The property 'FontSize' was not found in type 'PathIcon'");
    }

    const isMissing = xaml.includes(MISSING_OPACITY);
    if (isMissing) {
      throw new Error("0x802B000A: The property 'Opacity' was not found in type 'Microsoft.UI.Xaml.Controls.FontIcon'");
    }

    return { xaml };
  },
  mergeIntoApplication(dictionary) {
    mergedResources.push(String(read(dictionary, "xaml")));
  },
  mergeIntoControl(target, dictionary) {
    const { resources } = fake(target);
    const xaml = String(read(dictionary, "xaml"));
    resources.push(xaml);
    return () => resources.splice(resources.indexOf(xaml), 1);
  },
  lookupStyle: dictionary => dictionary,
  hasApplicationResource: key => hasStyle({
    catalogue: resources,
    key
  }),
  setStyle({ control, style }) {
    const fakeControl = fake(control);
    fakeControl.style = style === null ? null : String(read(style, "xaml"));
    fakeControl.styleChanges++;
  },
  setLocal({ control, property, value }) {
    const fakeControl = fake(control);
    fakeControl.locals[property] = value;
    fakeControl.localWrites++;
    return () => delete fakeControl.locals[property];
  },
  viewportOf(target) {
    const { width, height } = fake(target).properties;
    const isSized = typeof width === "number" && typeof height === "number";
    return isSized ? {
      width,
      height
    } : null;
  },
  watchViewport(target, handler) {
    const fakeControl = fake(target);
    fakeControl.handlers.set("viewport", handler);
    return () => fakeControl.handlers.delete("viewport");
  },
  setGridDefinitions(target, kind, lengths) {
    fake(target).columns = `${kind}:${lengths}`;
  },
  setComposition({ control, property, value }) {
    fake(control).composed[property] = value;
    return () => delete fake(control).composed[property];
  },
  setTransition({ control, property, xaml }) {
    fake(control).composed[property] = xaml;
    return () => delete fake(control).composed[property];
  },
  assign(target, values) {
    Object.assign(fake(target).assigned, values);
  },
  subscribe(target, event, handler) {
    const fakeControl = fake(target);
    fakeControl.handlers.set(event, handler);
    return () => fakeControl.handlers.delete(event);
  },
  read: ({ control, property }) => fake(control).properties[property],
  hold({ control, property, value }) {
    const fakeControl = fake(control);
    fakeControl.held[property] = value;
    return () => delete fakeControl.held[property];
  },
  animate({ control, storyboards, hasTransform, brushes, onCompleted }) {
    const { animations, brushes: animatedBrushes } = fake(control);
    fake(control).completions.push(onCompleted ?? (() => undefined));
    animatedBrushes.push(...brushes.map(({ property, color }) => `${property}:${color}`));
    animations.push(...storyboards.map(({ xaml, isPaused }) => `${isPaused ? "paused " : ""}${hasTransform ? "transform " : ""}${xaml}`));
    return () => {
      animations.splice(0);
      animatedBrushes.splice(0);
    };
  }
};

export function sheet({ id, css }: {
  id: string;
  css: string;
}) {
  const translation = translateStyleSheet({
    file: id,
    css,
    resources
  });
  assert.deepEqual(translation.diagnostics, []);
  return translation.sheet;
}
