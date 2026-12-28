import { projectedOrNull, visualChildren } from "#src/win2d/element/visual-tree.js";
import type { AuditHost } from "./testing/audit-tree.ts";
import { rgbaOfBrush } from "./contrast.ts";
import {
  AutomationControlType,
  Border,
  Control,
  FrameworkElement,
  Panel,
  SolidColorBrush,
  TextBlock,
  UIElement,
  Visibility
} from "#src/components/generated/bindings.js";
import type { DependencyObject } from "#src/components/generated/bindings.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { projectAs, releaseProjected } from "#winui/lifetime";
import type { AutomationPeer } from "#winui/microsoft/ui/xaml/automation/peers/AutomationPeer";
import {
  FrameworkElementAutomationPeer
} from "#winui/microsoft/ui/xaml/automation/peers/FrameworkElementAutomationPeer";

const DEFAULT_FONT_SIZE = 14;
const DEFAULT_FONT_WEIGHT = 400;

const NO_PEER_FACTS = {
  className: "Element",
  controlType: "Group",
  name: "",
  automationId: "",
  hasLabeledBy: false,
  accessKey: "",
  isEnabled: true,
  isKeyboardFocusable: false
};

const controlTypeNames = new Map<NativeValue, string>(
  Object.entries(AutomationControlType).map(([name, value]) => [value, name])
);

function solidColor(brush: object | null) {
  const isBrushMissing = brush === null;
  if (isBrushMissing) {
    return null;
  }

  const solid = projectedOrNull({
    value: brush,
    type: SolidColorBrush
  });
  const isSolid = solid !== null;
  return isSolid ? rgbaOfBrush(solid) : null;
}

// Foreground, background and font of what carries them: text, controls, panels and borders.
function appearanceOf(element: DependencyObject) {
  const text = projectedOrNull({
    value: element,
    type: TextBlock
  });
  const isText = text !== null;
  if (isText) {
    return {
      foreground: solidColor(text.foreground),
      background: null,
      fontSize: text.fontSize,
      fontWeight: text.fontWeight.weight
    };
  }

  const control = projectedOrNull({
    value: element,
    type: Control
  });
  const isControl = control !== null;
  if (isControl) {
    return {
      foreground: solidColor(control.foreground),
      background: solidColor(control.background),
      fontSize: control.fontSize,
      fontWeight: control.fontWeight.weight
    };
  }

  const surface = projectedOrNull({
    value: element,
    type: Panel
  }) ?? projectedOrNull({
    value: element,
    type: Border
  });
  return {
    foreground: null,
    background: surface === null ? null : solidColor(surface.background),
    fontSize: DEFAULT_FONT_SIZE,
    fontWeight: DEFAULT_FONT_WEIGHT
  };
}

function peerOf(element: UIElement) {
  const existing = FrameworkElementAutomationPeer.fromElement(element);
  return existing ?? FrameworkElementAutomationPeer.createPeerForElement(element);
}

/** What UI Automation says of an element; a layout panel has no peer, and says nothing. */
function automationFactsOf(peer: AutomationPeer | null) {
  const isPeerMissing = peer == null;
  if (isPeerMissing) {
    return NO_PEER_FACTS;
  }

  return {
    className: peer.getClassName(),
    controlType: controlTypeNames.get(peer.getAutomationControlType()) ?? "Custom",
    name: peer.getName(),
    automationId: peer.getAutomationId(),
    hasLabeledBy: peer.getLabeledBy() != null,
    accessKey: peer.getAccessKey(),
    isEnabled: peer.isEnabled(),
    isKeyboardFocusable: peer.isKeyboardFocusable()
  };
}

/** What UI Automation and the element's brushes say of one element; null for a collapsed one. */
function factsOf(element: DependencyObject) {
  const visual = projectAs(element, UIElement);
  const framework = projectAs(element, FrameworkElement);
  try {
    const isCollapsed = visual.visibility === Visibility.Collapsed;
    if (isCollapsed) {
      return null;
    }

    return {
      ...automationFactsOf(peerOf(visual)),
      isTabStop: visual.isTabStop,
      hasAccelerator: (visual.keyboardAccelerators?.size ?? 0) > 0,
      width: framework.actualWidth,
      height: framework.actualHeight,
      opacity: visual.opacity,
      ...appearanceOf(element)
    };
  } finally {
    releaseProjected(visual);
    releaseProjected(framework);
  }
}

/** The audit's view of a live visual tree. */
export const visualTreeHost: AuditHost<DependencyObject> = {
  childrenOf: visualChildren,
  describe: factsOf
};
