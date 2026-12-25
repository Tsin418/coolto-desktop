import type { IpcMain } from "electron";

import type { DesktopWindowShell } from "./desktop-window-shell.js";
import { setHostLanguage } from "./host-language.js";

export const DESKTOP_SHELL_IPC_CHANNELS = [
  "window:desktop-prefs",
  "window:set-always-on-top",
  "window:set-close-to-tray",
  "window:set-hide-notice-names",
  "window:set-open-at-login",
  "window:set-language",
] as const;

export function registerDesktopShellIpc(
  ipcMain: IpcMain,
  shell: DesktopWindowShell,
): void {
  ipcMain.handle("window:desktop-prefs", () => shell.prefs());
  ipcMain.handle("window:set-always-on-top", async (_event, value: unknown) => {
    if (typeof value !== "boolean") throw new Error("窗口置顶状态无效");
    return shell.setAlwaysOnTop(value);
  });
  ipcMain.handle("window:set-close-to-tray", async (_event, value: unknown) => {
    if (typeof value !== "boolean") throw new Error("窗口关闭方式无效");
    return shell.setCloseToTray(value);
  });
  ipcMain.handle("window:set-hide-notice-names", async (_event, value: unknown) => {
    if (typeof value !== "boolean") throw new Error("通知设置无效");
    return shell.setHideNoticeNames(value);
  });
  ipcMain.handle("window:set-open-at-login", async (_event, value: unknown) => {
    if (typeof value !== "boolean") throw new Error("开机启动设置无效");
    return shell.setOpenAtLogin(value);
  });
  ipcMain.handle("window:set-language", (_event, value: unknown) => {
    if (value !== "zh-CN" && value !== "en-US") throw new Error("界面语言无效");
    setHostLanguage(value);
  });
}
