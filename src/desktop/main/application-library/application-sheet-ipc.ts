/** Writes the exported table where the user says. The window never learns the folder. */
import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { app, dialog, type BrowserWindow, type IpcMain } from "electron";

import { dayText } from "../../../tracker/sheet/dates.js";
import { hostText } from "../host-language.js";

export const APPLICATION_SHEET_IPC_CHANNELS = ["applications:save-sheet"] as const;

const MAX_SHEET_CHARACTERS = 20_000_000;

export function parseSheetContent(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > MAX_SHEET_CHARACTERS) {
    throw new Error("导出内容不合法");
  }
  return value;
}

export function registerApplicationSheetIpc(ipcMain: IpcMain, window: BrowserWindow): void {
  ipcMain.handle("applications:save-sheet", async (_event, raw: unknown) => {
    const content = parseSheetContent(raw);
    const result = await dialog.showSaveDialog(window, {
      title: hostText("导出投递记录"),
      defaultPath: join(app.getPath("documents"), `${hostText("投递记录")}-${dayText(new Date())}.csv`),
      buttonLabel: hostText("导出"),
      filters: [{ name: "CSV", extensions: ["csv"] }],
      properties: ["createDirectory", "showOverwriteConfirmation"],
    });
    if (result.canceled || !result.filePath) return null;
    // The mark at the start makes Excel read the Chinese as UTF-8.
    await writeFile(result.filePath, `\uFEFF${content}`, "utf8").catch((cause: unknown) => {
      throw new Error("文件没有写成。它可能正被 Excel 打开，关掉后再导出", { cause });
    });
    return { fileName: basename(result.filePath) };
  });
}
