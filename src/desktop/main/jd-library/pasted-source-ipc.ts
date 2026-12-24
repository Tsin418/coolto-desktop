import { clipboard, type BrowserWindow, type IpcMain } from "electron";

import { parsePastedText, pastedSource } from "./pasted-source.js";

export const PASTED_SOURCE_IPC_CHANNEL = "job-assets:pasted-source";

export function registerPastedSourceIpc(ipcMain: IpcMain, window: BrowserWindow): void {
  ipcMain.handle(PASTED_SOURCE_IPC_CHANNEL, (event, raw: unknown) => {
    // Only the app's own page may ask, not a frame or another window.
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) {
      throw new Error("无法读取剪贴板");
    }
    return pastedSource(parsePastedText(raw), clipboard, process.platform);
  });
}
