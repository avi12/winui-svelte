import { WinGuid } from "@microsoft/dynwinrt";

// IUIAutomation and its neighbours (UIAutomationClient.h) have no WinRT form,
// so the methods are declared at their vtable slots, counted in the order the
// header declares them after IUnknown's three. Every argument crosses as a
// raw pointer or integer and every result comes back through memory this file
// owns, so no BSTR, VARIANT or SAFEARRAY marshalling is trusted: a BSTR is
// read through its length prefix and freed, a VARIANT is read at its value
// offset and cleared, and the two arrays are read through their own
// get_Length and GetElement.

export const CLSID_UI_AUTOMATION = "ff48dba4-60ef-4201-aa87-54103eef594e";
export const IID_AUTOMATION = WinGuid.parse("30cbe57d-d9d0-452a-ab13-7ac5ac4825ee");
export const IID_ELEMENT = WinGuid.parse("d22108aa-8ac5-49a5-837b-37bbb3d7591e");
export const IID_CACHE_REQUEST = WinGuid.parse("b32a92b5-bc25-4078-9c08-d7ee95c48e03");
export const IID_ELEMENT_ARRAY = WinGuid.parse("14314595-b4bc-4055-95f2-58f2e42c9855");
export const IID_TEXT_PATTERN = WinGuid.parse("32eba289-3583-42c9-9c59-3b6d9a1e9b6a");
export const IID_TEXT_RANGE = WinGuid.parse("a543cc6a-f4ae-494b-8239-c814481187a8");
export const IID_TEXT_RANGE_ARRAY = WinGuid.parse("ce4ae76a-e717-4c98-81ea-47371d028eb6");
export const IID_VALUE_PATTERN = WinGuid.parse("a94cd8b1-0844-4cd6-9d2d-640537ab39e9");
export const IID_CONDITION = WinGuid.parse("352ffba8-0973-437c-a61f-f64cafd81df9");

export const AUTOMATION_ELEMENT_FROM_HANDLE_SLOT = 6;
export const AUTOMATION_FOCUSED_ELEMENT_SLOT = 8;
export const AUTOMATION_CONTROL_VIEW_CONDITION_SLOT = 18;
export const AUTOMATION_CREATE_CACHE_REQUEST_SLOT = 20;

export const ELEMENT_FIND_ALL_BUILD_CACHE_SLOT = 8;
export const ELEMENT_GET_CURRENT_PATTERN_AS_SLOT = 14;
export const ELEMENT_GET_CACHED_PROPERTY_VALUE_SLOT = 12;
export const ELEMENT_GET_CURRENT_PROPERTY_VALUE_SLOT = 10;

export const CACHE_REQUEST_ADD_PROPERTY_SLOT = 3;
export const CACHE_REQUEST_PUT_TREE_FILTER_SLOT = 9;

export const ARRAY_LENGTH_SLOT = 3;
export const ARRAY_GET_ELEMENT_SLOT = 4;

export const TEXT_PATTERN_VISIBLE_RANGES_SLOT = 6;
export const TEXT_PATTERN_DOCUMENT_RANGE_SLOT = 7;
export const TEXT_RANGE_GET_TEXT_SLOT = 12;
export const VALUE_PATTERN_VALUE_SLOT = 4;

export const CACHED_OFFSET = 32;
export const ELEMENT_PROCESS_ID_SLOT = 20;
export const ELEMENT_CONTROL_TYPE_SLOT = 21;
export const ELEMENT_NAME_SLOT = 23;
export const ELEMENT_AUTOMATION_ID_SLOT = 29;
export const ELEMENT_CLASS_NAME_SLOT = 30;
export const ELEMENT_IS_OFFSCREEN_SLOT = 38;
export const ELEMENT_BOUNDING_RECTANGLE_SLOT = 43;

export const GETTER_SLOTS = [
  ELEMENT_PROCESS_ID_SLOT,
  ELEMENT_CONTROL_TYPE_SLOT,
  ELEMENT_NAME_SLOT,
  ELEMENT_AUTOMATION_ID_SLOT,
  ELEMENT_CLASS_NAME_SLOT,
  ELEMENT_IS_OFFSCREEN_SLOT,
  ELEMENT_BOUNDING_RECTANGLE_SLOT
];
export const TREE_SCOPE_CHILDREN = 2;
export const RECT_BYTES = 16;
export const RECT_TOP_OFFSET = 4;
export const RECT_RIGHT_OFFSET = 8;
export const RECT_BOTTOM_OFFSET = 12;
export const VARIANT_BYTES = 24;
export const VARIANT_VALUE_OFFSET = 8;
export const BSTR_LENGTH_BYTES = 4;
export const VT_I4 = 3;
export const VT_BOOL = 11;
export const VT_EMPTY = 0;
export const UIA_E_ELEMENTNOTAVAILABLE = "80040201";
export const UIA_E_ELEMENTNOTENABLED = "80040200";
export const MAX_BSTR_BYTES = 0x7fffffff;
