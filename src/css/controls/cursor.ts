// The `cursor` property of the CSS part, apart from the entry (index.ts) so a
// window's bundle carries it only when a sheet uses it: the module a compiled
// sheet imports when it has one.

import { drawnCursor, fileCursor } from "./pointer/cursor-handle.ts";
import type { CursorHost, CursorImage } from "#src/css/translate/state/cursor-properties.js";
import { DragCursor, cursorGroups as groupsWith } from "#src/css/translate/state/cursor-properties.js";
import type { SheetPlace } from "#src/css/paint/image-files.js";
import { imageFiles } from "#src/css/decoration/background/background-files.js";
import { read, write } from "#src/renderer/host/values/reflect.js";
import { projectAs } from "#winui/lifetime";
import { InputCursor } from "#winui/microsoft/ui/input/InputCursor";
import { InputDesktopResourceCursor } from "#winui/microsoft/ui/input/InputDesktopResourceCursor";
import { InputSystemCursor } from "#winui/microsoft/ui/input/InputSystemCursor";
import { InputSystemCursorShape } from "#winui/microsoft/ui/input/InputSystemCursorShape";
import { IUIElementProtected } from "#winui/microsoft/ui/xaml/IUIElementProtected";
import { fileURLToPath } from "node:url";

// UIElement.ProtectedCursor is a protected member, but protection is a C#
// rule: the property is on the IUIElementProtected interface of every
// UIElement, which projectAs reaches by QueryInterface from outside.
const FILE_SCHEME = "file:";
const PROTECTED_CURSOR = "protectedCursor";
// The class wrapper keeps its native value here; the interface is cast from that.
const NATIVE_OBJECT = "_obj";

// Windows' cursor schemes have no copy or link pointer: these are the drag
// cursors of DoDragDrop, resources of ole32.dll (1 no drop; 2 move, 3 copy,
// 4 link drawn on the white arrow of the default scheme; 5 to 7 the same on a
// black arrow). ole32 is loaded in every WinUI process, which CreateFromModule
// needs: a module mapped only as a resource file (edgehtml.dll's CSS cursors,
// tried) gives no cursor.
const DRAG_CURSOR_MODULE = "ole32.dll";
const COPY_CURSOR_RESOURCE = 3;
const LINK_CURSOR_RESOURCE = 4;
const DRAG_CURSOR_RESOURCES = new Map<string, number>([
  [DragCursor.COPY, COPY_CURSOR_RESOURCE],
  [DragCursor.LINK, LINK_CURSOR_RESOURCE]
]);

function madeCursor(name: string) {
  const resource = DRAG_CURSOR_RESOURCES.get(name);
  const isResource = resource !== undefined;
  if (isResource) {
    return projectAs(InputDesktopResourceCursor.createFromModule(DRAG_CURSOR_MODULE, resource), InputCursor);
  }

  const drawn = drawnCursor(name);
  const isDrawn = drawn !== null;
  if (isDrawn) {
    return drawn;
  }

  const shape = Object.entries(InputSystemCursorShape).find(([shapeName]) => shapeName === name)?.[1];
  const isUnknown = shape === undefined;
  if (isUnknown) {
    throw new RangeError(`${name} is not an InputSystemCursorShape, a DragCursor or a DrawnCursor`);
  }

  return projectAs(InputSystemCursor.create(shape), InputCursor);
}

const cursors = new Map<string, InputCursor>();
function cursorOf(name: string) {
  const known = cursors.get(name);
  const isKnown = known !== undefined;
  if (isKnown) {
    return known;
  }

  const made = madeCursor(name);
  cursors.set(name, made);
  return made;
}

// A cursor file by its path on the disk; the addresses Windows' loader cannot open are left to fail
function pathOf(file: string) {
  const address = imageFiles().addressOf(file);
  return address.startsWith(FILE_SCHEME) ? fileURLToPath(address) : address;
}

// The cursor of each file, or null for one that does not load; a file is read once.
const fileCursors = new Map<string, InputCursor | null>();
function firstLoaded(images: readonly CursorImage[]) {
  for (const image of images) {
    const key = JSON.stringify(image);
    const known = fileCursors.get(key);
    const cursor = known === undefined ? fileCursor({
      ...image,
      file: pathOf(image.file)
    }) : known;
    fileCursors.set(key, cursor);
    const isLoaded = cursor !== null;
    if (isLoaded) {
      return cursor;
    }
  }

  return null;
}

const nativeCursorHost = {
  setCursor({ control, images, shape }) {
    const element = IUIElementProtected.from(read(control, NATIVE_OBJECT));
    const cursor = shape === null ? null : firstLoaded(images) ?? cursorOf(shape);
    write(element, PROTECTED_CURSOR, cursor);
  }
} satisfies CursorHost;

/** The group of `cursor`, showing the shape with the element's ProtectedCursor; `place` is where the sheet that names a file is. */
export function cursorGroups(place?: SheetPlace) {
  imageFiles(place);
  return groupsWith(nativeCursorHost);
}
