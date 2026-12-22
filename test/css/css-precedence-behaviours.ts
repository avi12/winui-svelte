import * as bindings from "#src/components/generated/bindings.js";
import { registerPropertyGroups, registerStyleSheet, styledElement } from "#src/css/index.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { compatGroups } from "#src/css/translate/shorthand/compat-properties.js";
import { translateStyleSheet } from "#src/css/translate/translate.js";
import assert from "node:assert/strict";

// A prop is a local value, a rule (and `style`, and the directives that make
// it) is a Style setter: WinUI lets the local value win, and the rule fills in
// where the prop is absent.

const SHEET = ".text { user-select: text; padding: 7px } .stack { gap: 9px } .bar { height: 5px; opacity: 0.5 }";
const RULE_PADDING = 7;
const RULE_SPACING = 9;
const PROP_PADDING = 2;
const PROP_SPACING = 3;
const RULE_HEIGHT = 5;
const RULE_OPACITY = 0.5;
const INLINE_HEIGHT = 12.5;
const INLINE_OPACITY = 0.25;
const INLINE_RED = 0x10;

interface Checks {
  check(check: {
    name: string;
    action: () => void;
  }): void;
}

function restyle({ control, elementType, className }: {
  control: object;
  elementType: string;
  className: string;
}) {
  styledElement({
    control,
    elementType,
    refreshText: () => undefined
  }).setClasses(className);
}

/** Registers the checks of "a prop overrides CSS" with the mount test's runner. */
export function checkCssPrecedence({ check }: Checks) {
  const translation = translateStyleSheet({
    file: "precedence.svelte",
    css: SHEET,
    resources: loadWinuiCatalogue()
  });
  assert.deepEqual(translation.diagnostics.filter(diagnostic => diagnostic.severity === "error"), []);
  registerPropertyGroups(compatGroups());
  registerStyleSheet(translation.sheet);

  check({
    name: "a prop beats the rule of the same property (TextBlock.isTextSelectionEnabled, padding)",
    action() {
      const withProps = new bindings.TextBlock();
      withProps.isTextSelectionEnabled = false;
      withProps.padding = {
        left: PROP_PADDING,
        top: PROP_PADDING,
        right: PROP_PADDING,
        bottom: PROP_PADDING
      };
      restyle({
        control: withProps,
        elementType: "text-block",
        className: "text"
      });
      assert.equal(withProps.isTextSelectionEnabled, false);
      assert.equal(withProps.padding.left, PROP_PADDING);

      const withoutProps = new bindings.TextBlock();
      restyle({
        control: withoutProps,
        elementType: "text-block",
        className: "text"
      });
      assert.equal(withoutProps.isTextSelectionEnabled, true);
      assert.equal(withoutProps.padding.left, RULE_PADDING);
    }
  });

  check({
    name: "a prop beats the rule of the same property (StackPanel.spacing, gap)",
    action() {
      const withProp = new bindings.StackPanel();
      withProp.spacing = PROP_SPACING;
      restyle({
        control: withProp,
        elementType: "stack-panel",
        className: "stack"
      });
      assert.equal(withProp.spacing, PROP_SPACING);

      const withoutProp = new bindings.StackPanel();
      restyle({
        control: withoutProp,
        elementType: "stack-panel",
        className: "stack"
      });
      assert.equal(withoutProp.spacing, RULE_SPACING);
    }
  });

  check({
    name: "a style attribute writes its simple properties as local values over the class, and clearing them gives the class back",
    action() {
      const bar = new bindings.Border();
      const element = styledElement({
        control: bar,
        elementType: "border",
        refreshText: () => undefined
      });
      element.setClasses("bar");
      element.setInlineStyle(`height: ${INLINE_HEIGHT}px; opacity: ${INLINE_OPACITY}; width: 7px; min-width: 1px; max-height: 99px; padding: 3px; margin: 1px 2px; background-color: #102030; border-radius: 4px`);
      assert.equal(bar.height, INLINE_HEIGHT);
      assert.equal(bar.opacity, INLINE_OPACITY);
      assert.deepEqual([bar.width, bar.minWidth, bar.maxHeight], [7, 1, 99]);
      assert.deepEqual([bar.padding.left, bar.margin.left, bar.margin.top, bar.cornerRadius.topLeft], [3, 2, 1, 4]);
      assert.equal(bindings.projectAs(bar.background, bindings.SolidColorBrush).color.r, INLINE_RED);

      element.setInlineStyle(null);
      assert.equal(bar.height, RULE_HEIGHT);
      assert.equal(bar.opacity, RULE_OPACITY);
      assert.ok(Number.isNaN(bar.width));
      assert.deepEqual([bar.padding.left, bar.margin.left, bar.cornerRadius.topLeft], [0, 0, 0]);
      assert.equal(bar.background, null);
      element.dispose();
    }
  });

  check({
    name: "a style attribute's padding, background and radius reach a Grid, and an Image without padding is left alone",
    action() {
      const grid = new bindings.Grid();
      const gridElement = styledElement({
        control: grid,
        elementType: "grid",
        refreshText: () => undefined
      });
      gridElement.setInlineStyle("padding: 3px; background-color: red; border-radius: 2px");
      assert.deepEqual([grid.padding.left, grid.cornerRadius.topLeft], [3, 2]);
      assert.notEqual(grid.background, null);
      gridElement.setInlineStyle(null);
      assert.deepEqual([grid.padding.left, grid.cornerRadius.topLeft], [0, 0]);
      assert.equal(grid.background, null);
      gridElement.dispose();

      const image = new bindings.Image();
      const imageElement = styledElement({
        control: image,
        elementType: "image",
        refreshText: () => undefined
      });
      imageElement.setInlineStyle("padding: 3px; opacity: 0.5");
      assert.equal(image.opacity, RULE_OPACITY);
      imageElement.dispose();
    }
  });
}
