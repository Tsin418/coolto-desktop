import type { BrowserWindow, IpcMain } from "electron";

import type { DesktopAuthService } from "./auth-service.js";
import {
  PRIVACY_IPC_CHANNELS,
  registerPrivacyIpc,
  type PrivacyIpcOptions,
} from "./privacy/privacy-ipc.js";

export function registerAuthIpc(
  ipcMain: IpcMain,
  window: BrowserWindow,
  auth: DesktopAuthService,
  resetUserServices: () => void | Promise<void>,
  privacyOptions: PrivacyIpcOptions,
): void {
  const unsubscribeSync = auth.onSyncSettled(() => {
    if (!window.isDestroyed()) window.webContents.send("sync:completed");
  });
  window.once("closed", unsubscribeSync);
  registerPrivacyIpc(ipcMain, window, auth, privacyOptions);
  ipcMain.handle("auth:current", async () => {
    const user = await auth.restore();
    return user ? { id: user.id, email: user.email } : undefined;
  });
  ipcMain.handle("auth:logout", async () => {
    await resetUserServices();
    await auth.logout();
    // This build has no sign-in form: the reloaded page restores the local workspace.
    if (!window.isDestroyed()) window.webContents.reload();
  });
}

export const AUTH_IPC_CHANNELS = [
  "auth:current", "auth:logout", ...PRIVACY_IPC_CHANNELS,
] as const;
