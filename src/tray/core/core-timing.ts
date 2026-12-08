import type { TrayEventButton } from "#src/tray/core/core-types.js";
import { TrayGesture } from "#src/tray/events/click-detector.js";
import { TrayNotification } from "#src/tray/native.js";
import { z } from "zod";
import type { TrayEventHandlerName } from "#src/tray/core/core-types.js";

const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export const guidSchema = z.string().regex(GUID_PATTERN, "a tray icon GUID looks like 12345678-1234-1234-1234-123456789abc");

// The pointer is read fast while it is over the taskbar, where an icon can be
// clicked, and slowly elsewhere: a click needs the pointer to arrive first, and
// a press that happened between two slow reads is still reported by the next
// (ButtonSample.wasPressed). A timer that wakes the thread 33 times a second
// costs about 2% of a core.
export const FAST_POLL_MILLISECONDS = 30;

export const SLOW_POLL_MILLISECONDS = 250;

export const MAINTENANCE_MILLISECONDS = 1000;

export const DOUBLE_CLICK_MILLISECONDS = 500;

export const MESSAGE_ECHO_MILLISECONDS = 500;

export const BLOCKING_MILLISECONDS = 100;

/** How long after a menu closes the shell's context-menu message of the click that dismissed it is dropped. */
export const DISMISSAL_ECHO_MILLISECONDS = 300;

export const GESTURE_OF_NOTIFICATION: ReadonlyMap<number, TrayGesture> = new Map([
  [TrayNotification.select, TrayGesture.click],
  [TrayNotification.keySelect, TrayGesture.doubleClick],
  [TrayNotification.contextMenu, TrayGesture.contextMenu]
]);

export const NOTIFICATION_EVENTS: ReadonlyMap<number, {
   handler: TrayEventHandlerName;
   button: TrayEventButton | null 
}> = new Map([
  [TrayNotification.keySelect, {
     handler: "onkeyselect",
     button: null 
  }],
  [TrayNotification.leftDown, {
     handler: "onpointerdown",
     button: "left" 
  }],
  [TrayNotification.rightDown, {
     handler: "onpointerdown",
     button: "right" 
  }],
  [TrayNotification.middleDown, {
     handler: "onpointerdown",
     button: "middle" 
  }],
  [TrayNotification.leftUp, {
     handler: "onpointerup",
     button: "left" 
  }],
  [TrayNotification.rightUp, {
     handler: "onpointerup",
     button: "right" 
  }],
  [TrayNotification.middleUp, {
     handler: "onpointerup",
     button: "middle" 
  }],
  [TrayNotification.mouseMove, {
     handler: "onpointermove",
     button: null 
  }],
  [TrayNotification.popupOpen, {
     handler: "onpointerenter",
     button: null 
  }],
  [TrayNotification.popupClose, {
     handler: "onpointerleave",
     button: null 
  }],
  [TrayNotification.balloonShow, {
     handler: "onballoonshow",
     button: null 
  }],
  [TrayNotification.balloonTimeout, {
     handler: "onballoontimeout",
     button: null 
  }],
  [TrayNotification.balloonUserClick, {
     handler: "onballoonclick",
     button: null 
  }]
]);

export const HANDLER_OF_GESTURE = {
  click: "onclick",
  doubleClick: "ondoubleclick",
  contextMenu: "oncontextmenu",
  middleClick: "onmiddleclick"
} as const;

export const NO_ICON = 0n;

export const FIRST_ID = 1;
