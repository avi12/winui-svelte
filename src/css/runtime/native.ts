import type { DictionaryLike, ListLike, ProjectedType, StoryboardLike } from "./native-members.ts";
import type { BoxedValue } from "#src/winrt/native-value.js";
import type { CssNative } from "./runtime.ts";
import { gridLength, isDictionary, isList, memberOf, readMember, subscribeToEvent, whenLoaded } from "./native-members.ts";
import { trackListParts } from "#src/components/values/values.js";
import { isRecord } from "#src/renderer/host/values/reflect.js";
import { XAML_NAMESPACES } from "#src/css/translate/engine/cascade.js";
import { tracksChanged } from "#src/renderer/host/core/panel-watch.js";
import { installCssRuntime } from "./runtime.ts";
import { warnOnce } from "./engine/sheet-registry.ts";
import type { LocalValueWinui } from "./local-values.ts";
import type { PartWinui } from "./part-style.ts";
import { createPartStyler } from "./part-style.ts";
import { createLocalValueWriter } from "./local-values.ts";
import { createOpacityMoves } from "./opacity-moves.ts";

/**
 * The WinUI the CSS runtime touches: the package's WinUI import site (the
 * module namespace), so the runtime names no binding path.
 */
export interface CssWinui {
  Application: {
    current: {
      resources: DictionaryLike & { mergedDictionaries: ListLike | null };
    };
  };
  ResourceDictionary: ProjectedType<DictionaryLike>;
  Style: ProjectedType<object>;
  Storyboard: ProjectedType<StoryboardLike> & {
    setTarget(timeline: object, target: object): void;
    getTargetProperty(timeline: object): string;
    setTargetProperty(timeline: object, path: string): void;
  };
  CompositeTransform: new () => object;
  SolidColorBrush: ProjectedType<object>;
  XamlReader: { load(xaml: string): BoxedValue };
  PropertyValue: { createString(value: string): BoxedValue };
  projectAs<Instance extends object>(value: unknown, type: ProjectedType<Instance>): Instance;
  FrameworkElement: ProjectedType<object> & {
    readonly heightProperty: object;
    readonly widthProperty: object;
  };
  ColumnDefinition: new () => object;
  RowDefinition: new () => object;
  GridUnitType: {
    Auto: number;
    Pixel: number;
    Star: number;
  };
}

// A color animation names the brush of the element (`Background.(SolidColorBrush.Color)`):
// the runtime targets the element's own brush by its Color, whatever the element's type.
const BRUSH_COLOR_PATH = /^(\w)(\w*)\.\(SolidColorBrush\.Color\)$/u;

const BRUSH_COLOR = "Color";

const XAML_ELEMENT_NAME = /^<\w+/u;

const OPACITY = "Opacity";
const OPACITY_TRANSITION = "OpacityTransition";

/**
 * The one place the CSS runtime touches WinUI: how a dictionary is loaded and
 * merged, a Style looked up and set on a control, a grid's definitions
 * replaced, and a control's event subscribed.
 */
export function createCssNative(winui: CssWinui & LocalValueWinui & PartWinui) {
  // `parent` reads as a bare DependencyObject, which has no size and no Loaded or SizeChanged to listen to.
  function asFrameworkElement(parent: object) {
    try {
      return winui.projectAs(parent, winui.FrameworkElement);
    } catch {
      return parent;
    }
  }

  const stylePart = createPartStyler(winui);
  const { setLocal, clearLocal } = createLocalValueWriter(winui);
  const opacityMoves = createOpacityMoves(control => clearLocal({
    control,
    property: OPACITY
  }));
  const native: CssNative = {
    loadDictionary: xaml => winui.projectAs(winui.XamlReader.load(xaml), winui.ResourceDictionary),
    mergeIntoApplication(dictionary) {
      const merged = winui.Application.current.resources.mergedDictionaries;
      merged?.append(dictionary);
    },
    mergeIntoControl(control, dictionary) {
      const merged = readMember({
        target: readMember({
          target: control,
          key: "resources"
        }),
        key: "mergedDictionaries"
      });
      if (!isList(merged)) {
        throw new TypeError("not a FrameworkElement");
      }

      merged.append(dictionary);
      return () => {
        const index = merged.indexOf(dictionary);
        const isMerged = index >= 0;
        if (isMerged) {
          merged.removeAt(index);
        }
      };
    },
    lookupStyle(dictionary, key) {
      if (!isDictionary(dictionary)) {
        throw new TypeError("not a ResourceDictionary");
      }

      return winui.projectAs(dictionary.lookup(winui.PropertyValue.createString(key)), winui.Style);
    },
    // Lookup searches the merged dictionaries (WinUI's own are one); it throws
    // for a key that is in none of them.
    hasApplicationResource(key) {
      try {
        const value = winui.Application.current.resources.lookup(winui.PropertyValue.createString(key));
        return value !== null && value !== undefined;
      } catch {
        return false;
      }
    },
    setStyle(change) {
      const { control, style } = change;
      const isElement = "style" in control;
      if (isElement) {
        opacityMoves.change({
          control,
          run: () => Object.assign(control, { style })
        });
      } else {
        stylePart(change);
      }
    },
    viewportOf(control) {
      const size = readMember({
        target: readMember({
          target: control,
          key: "xamlRoot"
        }),
        key: "size"
      });
      const width = readMember({
        target: size,
        key: "width"
      });
      const height = readMember({
        target: size,
        key: "height"
      });
      const isSized = typeof width === "number" && typeof height === "number";
      return isSized ? {
        width,
        height
      } : null;
    },
    // The window's XamlRoot says when it resizes, but a control has none until
    // it is in the tree: its Loaded event is the first moment to listen.
    watchViewport(control, handler) {
      const unsubscribers: (() => void)[] = [];
      function listen() {
        const root = readMember({
          target: control,
          key: "xamlRoot"
        });
        const unsubscribe = isRecord(root) ? native.subscribe(root, "Changed", handler) : null;
        const isSubscribed = unsubscribe !== null;
        if (isSubscribed) {
          unsubscribers.push(unsubscribe);
        }
      }
      listen();
      const unloaded = native.subscribe(control, "Loaded", () => {
        listen();
        handler();
      });
      const isWaiting = unloaded !== null;
      if (isWaiting) {
        unsubscribers.push(unloaded);
      }

      return () => {
        for (const unsubscribe of unsubscribers) {
          unsubscribe();
        }
      };
    },
    setGridDefinitions(control, target, lengths) {
      const isColumns = target === "columns";
      const definitions = readMember({
        target: control,
        key: isColumns ? "columnDefinitions" : "rowDefinitions"
      });
      if (!isList(definitions)) {
        throw new TypeError(`${target} are set on a grid`);
      }

      definitions.clear();
      for (const track of trackListParts(lengths)) {
        const definition = isColumns ? new winui.ColumnDefinition() : new winui.RowDefinition();
        Object.assign(definition, {
          [isColumns ? "width" : "height"]: gridLength({
            winui,
            text: track.length
          }),
          [isColumns ? "minWidth" : "minHeight"]: track.min ?? 0,
          [isColumns ? "maxWidth" : "maxHeight"]: track.max ?? Infinity
        });
        definitions.append(definition);
      }

      tracksChanged(control);
    },
    setTransition({ control, property, xaml }) {
      const key = memberOf(property);
      const transition = winui.XamlReader.load(xaml.replace(XAML_ELEMENT_NAME, `$& ${XAML_NAMESPACES}`));
      let isSet = false;
      const unsubscribe = whenLoaded({
        control,
        run() {
          try {
            Object.assign(control, { [key]: transition });
            isSet = true;

            if (property === OPACITY_TRANSITION) {
              opacityMoves.start(control);
            }
          } catch {
            // Refused while something else draws through the element's composition visual
            warnOnce(`a transition of ${memberOf(property.replace("Transition", ""))} is at once on an element whose composition visual is in use`);
          }
        }
      });
      return () => {
        unsubscribe();

        if (isSet) {
          Object.assign(control, { [key]: null });
        }

        if (property === OPACITY_TRANSITION) {
          opacityMoves.stop(control);
        }
      };
    },
    setComposition({ control, property, value }) {
      const key = memberOf(property);
      const [horizontal = 0, vertical = 0, depth = 0] = value.split(",").map(Number);
      const isRotation = property === "Rotation";
      const resting = property === "Scale" ? 1 : 0;
      let isPlaced = false;
      function place(vector: {
        x: number;
        y: number;
        z: number;
      }) {
        Object.assign(control, { [key]: isRotation ? vector.x : vector });
        isPlaced = true;
      }

      const unsubscribe = whenLoaded({
        control,
        run: () => place({
          x: horizontal,
          y: vertical,
          z: depth
        })
      });
      return () => {
        unsubscribe();

        if (isPlaced) {
          place({
            x: resting,
            y: resting,
            z: resting
          });
        }
      };
    },
    setLocal(change) {
      const { control, property } = change;
      const clear = setLocal(change);
      const isMovable = clear !== null && property === OPACITY;
      return isMovable ? () => opacityMoves.change({
        control,
        run: clear
      }) : clear;
    },
    assign(control, values) {
      Object.assign(control, values);
    },
    subscribe: (control, event, handler) => subscribeToEvent({
      control,
      event,
      handler
    }),
    read({ control, property }) {
      const value = readMember({
        target: control,
        key: property
      });
      const isParent = property === "parent" && typeof value === "object" && value !== null;
      return isParent ? asFrameworkElement(value) : value;
    },
    hold({ control, property, value }) {
      const key = memberOf(property);
      Object.assign(control, { [key]: value });
      const dependencyProperty = property === "Width" ? winui.FrameworkElement.widthProperty : winui.FrameworkElement.heightProperty;
      return () => {
        const clearValue = readMember({
          target: control,
          key: "clearValue"
        });
        if (typeof clearValue === "function") {
          clearValue.call(control, dependencyProperty);
        }
      };
    },
    animate({ control, storyboards, hasTransform, brushes, onCompleted }) {
      const restores: (() => void)[] = [];
      function replace({ property, value }: {
        property: string;
        value: object;
      }) {
        const previous = readMember({
          target: control,
          key: property
        });
        Object.assign(control, { [property]: value });
        restores.push(() => Object.assign(control, { [property]: previous }));
        return value;
      }
      const ownBrushes = new Map<string, object>();
      if (hasTransform) {
        replace({
          property: "renderTransform",
          value: new winui.CompositeTransform()
        });
      }

      for (const { property, color } of brushes) {
        const brush = winui.projectAs(winui.XamlReader.load(`<SolidColorBrush ${XAML_NAMESPACES} Color="${color}"/>`), winui.SolidColorBrush);
        ownBrushes.set(
          property, replace({
            property,
            value: brush
          })
        );
      }

      const started = storyboards.map(({ xaml, isPaused }) => {
        const storyboard = winui.projectAs(winui.XamlReader.load(xaml), winui.Storyboard);
        const timelines = Array.from({ length: storyboard.children.size }, (_, i) => storyboard.children.getAt(i));
        for (const timeline of timelines) {
          const brushPath = BRUSH_COLOR_PATH.exec(winui.Storyboard.getTargetProperty(timeline));
          const brush = ownBrushes.get(`${(brushPath?.[1] ?? "").toLowerCase()}${brushPath?.[2] ?? ""}`);
          winui.Storyboard.setTarget(timeline, brush ?? control);

          const isOwnBrush = brush !== undefined;
          if (isOwnBrush) {
            winui.Storyboard.setTargetProperty(timeline, BRUSH_COLOR);
          }
        }

        if (onCompleted !== undefined) {
          subscribeToEvent({
            control: storyboard,
            event: "Completed",
            handler: onCompleted
          });
        }

        storyboard.begin();

        if (isPaused) {
          storyboard.pause();
        }

        return storyboard;
      });
      return () => {
        for (const storyboard of started) {
          storyboard.stop();
        }

        for (const restore of restores.toReversed()) {
          restore();
        }
      };
    }
  };
  return native;
}

/** The renderer's single call, after Application.create: `installCss(winui)`. */
export function installCss(winui: CssWinui & LocalValueWinui & PartWinui) {
  installCssRuntime(createCssNative(winui));
}
