import { app, shell, type IpcMain } from "electron";
import { isMailDraftLink } from "../shared/mail-draft-link.js";

export function registerShellIpc(ipcMain: IpcMain): void {
  ipcMain.handle("shell:open-external", (_event, url: string) => {
    const parsed = new URL(url);
    if (
      !isMailDraftLink(url) &&
      parsed.protocol !== "https:" &&
      (app.isPackaged || parsed.protocol !== "http:")
    ) {
      throw new Error("这里只能打开 https 开头的链接，可以复制后自己到浏览器里打开");
    }
    return shell.openExternal(url);
  });
}

export const SHELL_IPC_CHANNELS = ["shell:open-external"] as const;
