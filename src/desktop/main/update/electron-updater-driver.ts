import { app } from "electron";
import electronUpdater from "electron-updater";
import type { UpdateInfo as UpdaterUpdateInfo } from "electron-updater";

import { onceQuitCancelled } from "../window-close-quit-signal.js";

const { autoUpdater } = electronUpdater;
// electron-updater adds a random id of this installation to every request, for staged
// rollouts. Coolto has none, so nothing that identifies the user is sent.
autoUpdater.requestHeaders = { "x-user-staging-id": "none" };

import type {
  UpdateDriver,
  UpdateDriverEventMap,
  UpdateInfo,
} from "./electron-update-service.js";

/**
 * Adapts the electron-updater singleton to the narrow UpdateDriver contract
 * (check-only; download/verify/install are self-owned) so the update state
 * machine stays testable outside Electron.
 */
export const electronUpdaterDriver: UpdateDriver = {
  get autoDownload() {
    return autoUpdater.autoDownload;
  },
  set autoDownload(value: boolean) {
    autoUpdater.autoDownload = value;
  },
  get autoInstallOnAppQuit() {
    return autoUpdater.autoInstallOnAppQuit;
  },
  set autoInstallOnAppQuit(value: boolean) {
    autoUpdater.autoInstallOnAppQuit = value;
  },
  get forceDevUpdateConfig() {
    return autoUpdater.forceDevUpdateConfig;
  },
  set forceDevUpdateConfig(value: boolean) {
    autoUpdater.forceDevUpdateConfig = value;
  },
  setFeedURL(url) {
    if (!url?.trim()) return;
    autoUpdater.setFeedURL(url);
  },
  checkForUpdates() {
    return autoUpdater.checkForUpdates();
  },
  downloadUpdate() {
    return autoUpdater.downloadUpdate();
  },
  // electron-updater starts the installer and quits afterwards, but the installer
  // force-closes a running app within seconds: that would cut off an unsaved-draft
  // prompt and ignore its cancel button. Start it when every window has closed.
  // Silent, then it starts the new version: the wizard would ask again for whom to install.
  quitAndInstall(onCancelled) {
    const install = (event: { preventDefault(): void }): void => {
      stopListening();
      event.preventDefault();
      autoUpdater.quitAndInstall(true, true);
      // Also when the installer could not start: no window is left to stay open for.
      setImmediate(() => app.quit());
    };
    const stopListening = onceQuitCancelled(() => {
      app.removeListener("will-quit", install);
      onCancelled();
    });
    app.once("will-quit", install);
    app.quit();
  },
  on(event, listener) {
    switch (event) {
      case "checking-for-update":
        autoUpdater.on("checking-for-update", () =>
          (listener as UpdateDriverEventMap["checking-for-update"])(),
        );
        break;
      case "update-available":
        autoUpdater.on("update-available", (info: UpdaterUpdateInfo) =>
          (listener as UpdateDriverEventMap["update-available"])(
            toDriverInfo(info),
          ),
        );
        break;
      case "update-not-available":
        autoUpdater.on("update-not-available", (info: UpdaterUpdateInfo) =>
          (listener as UpdateDriverEventMap["update-not-available"])(
            toDriverInfo(info),
          ),
        );
        break;
      case "download-progress":
        autoUpdater.on(
          "download-progress",
          (progress: { percent: number }) =>
            (listener as UpdateDriverEventMap["download-progress"])({
              percent: progress.percent,
            }),
        );
        break;
      case "update-downloaded":
        autoUpdater.on(
          "update-downloaded",
          (info: UpdaterUpdateInfo) =>
            (listener as UpdateDriverEventMap["update-downloaded"])(
              toDriverInfo(info),
            ),
        );
        break;
      case "error":
        autoUpdater.on("error", (error: Error) =>
          (listener as UpdateDriverEventMap["error"])(error),
        );
        break;
    }
    return undefined;
  },
};

/**
 * Feeds list file names; only electron-updater's provider knows the feed's address
 * when it comes from app-update.yml. It is set before "update-available" is emitted.
 */
function fileAddresses(info: UpdaterUpdateInfo): Map<string, string> {
  const { updateInfoAndProvider: found } = autoUpdater as unknown as {
    updateInfoAndProvider?: {
      provider: { resolveFiles(info: UpdaterUpdateInfo): Array<{ url: URL; info: { url: string } }> };
    } | null;
  };
  try {
    return new Map(found?.provider.resolveFiles(info).map((file) => [file.info.url, file.url.href]));
  } catch {
    return new Map();
  }
}

function toDriverInfo(info: UpdaterUpdateInfo): UpdateInfo {
  const addresses = fileAddresses(info);
  return {
    version: info?.version,
    files: info?.files?.map((file) => ({
      url: addresses.get(file.url) ?? file.url,
      sha512: file.sha512,
      ...(file.size === undefined ? {} : { size: file.size }),
    })),
  };
}
