export { DomErrorName, domException } from "./events/dom-exception.ts";
export { HandlerEventTarget } from "./events/event-handlers.ts";
export type { Uninstall, WebApiInstaller } from "./install.ts";
export { defineNavigatorProperty, defineProperty, installWebApis } from "./install.ts";
export type { PermissionProvider } from "./system/permissions.ts";
export {
  announcePermissionChange,
  installPermissions,
  PermissionName,
  Permissions,
  PermissionStateName,
  PermissionStatus,
  registerPermission
} from "./system/permissions.ts";
