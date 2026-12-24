import { call, read, write } from "./reflect.ts";

// The web wraps text at the edge of its box; a TextBlock's WinUI default (NoWrap)
// runs it past the window. The wrapping is a local value, which WinUI ranks above
// a Style, so it gives way while a stylesheet sets the property.
// TextWrapping.Wrap by value: importing the enum would bind it into every app,
// and host.test.ts holds the number to the enum.
const TEXT_WRAPPING_WRAP = 2;

/** The property of a text block that the default is about. */
export const TEXT_WRAPPING = "textWrapping";

// The text blocks whose wrapping is still this default, no prop's
const defaulted = new WeakSet<object>();

/** Makes a new text block wrap, until a prop or a stylesheet says otherwise. */
export function wrapByDefault(control: object) {
  write(control, TEXT_WRAPPING, TEXT_WRAPPING_WRAP);
  defaulted.add(control);
}

/** Tells that a prop chose the wrapping, which nothing takes back. */
export function chooseWrapping(control: object) {
  defaulted.delete(control);
}

/** Takes the default off while a stylesheet sets the wrapping, and puts it back after. */
export function setDefaultWrap({ control, isStyled }: {
  control: object;
  isStyled: boolean;
}) {
  if (!defaulted.has(control)) {
    return;
  }

  if (isStyled) {
    call(control, "clearValue", read(control.constructor, `${TEXT_WRAPPING}Property`));
  } else {
    write(control, TEXT_WRAPPING, TEXT_WRAPPING_WRAP);
  }
}
