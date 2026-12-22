import { app, net, type BrowserWindow, type IpcMain } from "electron";
import { join } from "node:path";

import { ElectronUpdateService } from "./electron-update-service.js";
import { electronUpdaterDriver } from "./electron-updater-driver.js";
import { updateFeedOverride } from "./update-feed-override.js";
import { registerUpdateIpc } from "./update-ipc.js";

/**
 * Wires the updater to the app. Nothing here contacts the network: the release page is
 * asked only by "updates:check", which the user starts from the account menu.
 */
export function registerAppUpdates(ipcMain: IpcMain, window: BrowserWindow): void {
  const service = new ElectronUpdateService(electronUpdaterDriver, {
    feedUrl: updateFeedOverride(process.env.COOLTO_UPDATE_FEED_URL, app.isPackaged),
    currentVersion: () => app.getVersion(),
    forceDev: !app.isPackaged && process.env.COOLTO_UPDATE_DEV === "1",
    isPackaged: app.isPackaged,
    exePath: () => app.getPath("exe"),
    stagingRoot: join(app.getPath("userData"), "update-staging"),
    quit: () => app.quit(),
    fetch: (input, init) => net.fetch(input as string, init),
  });
  service.init();
  void service.checkPendingInstall();
  registerUpdateIpc(ipcMain, window, service);
}
