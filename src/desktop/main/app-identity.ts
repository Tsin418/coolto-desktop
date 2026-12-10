/**
 * Must equal `appId` in electron-builder.yml. The NSIS installer stamps it on
 * the Start Menu and desktop shortcuts as their AppUserModelID; a packaged
 * Windows process must use the same id, or Windows does not associate its
 * toast notifications (and taskbar button) with the installed shortcut.
 */
export const APP_USER_MODEL_ID = "com.coolto.app";
