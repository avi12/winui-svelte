import { DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";

/** The parameter type of a COM method that takes a pointer the metadata does not classify. */
export function pointerType() {
  return DynComUnsafe.unclassifiedPointerType();
}
