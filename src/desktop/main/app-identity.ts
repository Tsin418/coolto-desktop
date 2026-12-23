/**
 * Must equal `appId` in electron-builder.yml. The NSIS installer stamps it on
 * the Start Menu and desktop shortcuts as their AppUserModelID; a packaged
 * Windows process must use the same id, or Windows does not associate its
 * toast notifications (and taskbar button) with the installed shortcut.
 */
export const APP_USER_MODEL_ID = "com.coolto.app";

/**
 * App name of `npm run package:*:local` (scripts/package-local.mjs). It gives that package a
 * profile of its own, apart from the data of an installed Coolto.
 */
export const LOCAL_PACKAGE_NAME = "Coolto Local";

/** The local package has its own id: with the installed app's, its notifications would open that one. */
export function appUserModelId(app: Pick<Electron.App, "getName">): string {
  return app.getName() === LOCAL_PACKAGE_NAME ? `${APP_USER_MODEL_ID}.local` : APP_USER_MODEL_ID;
}

/**
 * Registering coolto:// is a setting of the whole user account. Only the installed app does it;
 * a local package, or a check that runs in a temporary profile, would take the links away from it.
 */
export function ownsCooltoLinks(app: Pick<Electron.App, "isPackaged" | "getName" | "commandLine">): boolean {
  return app.isPackaged && app.getName() !== LOCAL_PACKAGE_NAME
    && !app.commandLine.hasSwitch("user-data-dir");
}
