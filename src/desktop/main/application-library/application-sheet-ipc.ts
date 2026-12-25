/** Writes the exported table where the user says, and keeps the latest imports. The window never learns a folder. */
import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { app, dialog, type BrowserWindow, type IpcMain } from "electron";

import { dayText } from "../../../tracker/sheet/dates.js";
import { isImportedItem, MAX_IMPORT_ITEMS } from "../../../tracker/sheet/import-batches.js";
import type { SheetImportItem } from "../../shared/types.js";
import { hostText } from "../host-language.js";
import type { UserServicesResolver } from "../user-services.js";
import { electronSheetImportBatches } from "./electron-sheet-import-batches.js";
import type { SheetImportBatchStore } from "./sheet-import-batch-store.js";

export const APPLICATION_SHEET_IPC_CHANNELS = [
  "applications:save-sheet", "applications:import-batches", "applications:record-import", "applications:forget-import",
] as const;

const MAX_SHEET_CHARACTERS = 20_000_000;

export function parseSheetContent(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > MAX_SHEET_CHARACTERS) {
    throw new Error("导出内容不合法");
  }
  return value;
}

export function parseImportRecord(value: unknown): { batchId: string; item: SheetImportItem } {
  const { batchId, item } = (value ?? {}) as { batchId?: unknown; item?: unknown };
  if (!isImportedItem(item)) throw new Error("导入记录不合法");
  const { id, label, stamp, job } = item;
  return { batchId: parseBatchId(batchId), item: { id, label, stamp, ...(job ? { job } : {}) } };
}

export function parseImportForget(value: unknown): { batchId: string; ids: string[] } {
  const { batchId, ids } = (value ?? {}) as { batchId?: unknown; ids?: unknown };
  if (!Array.isArray(ids) || ids.length > MAX_IMPORT_ITEMS || !ids.every((id) => typeof id === "string" && id.length <= 200)) {
    throw new Error("导入记录不合法");
  }
  return { batchId: parseBatchId(batchId), ids: ids as string[] };
}

function parseBatchId(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f-]{36}$/u.test(value)) throw new Error("导入记录不合法");
  return value;
}

export function registerApplicationSheetIpc(
  ipcMain: IpcMain, window: BrowserWindow, services: Pick<UserServicesResolver, "get" | "isOpen">,
): void {
  let made: { owner: object; store: SheetImportBatchStore } | undefined;
  const batches = async (): Promise<SheetImportBatchStore> => {
    const owner = await services.get();
    if (made?.owner !== owner) {
      made = { owner, store: electronSheetImportBatches(owner.apiBaseUrl, owner.ownerId, () => services.isOpen(owner)) };
    }
    return made.store;
  };
  ipcMain.handle("applications:import-batches", async () => (await batches()).list());
  ipcMain.handle("applications:record-import", async (_event, raw: unknown) => {
    const { batchId, item } = parseImportRecord(raw);
    return (await batches()).record(batchId, item);
  });
  ipcMain.handle("applications:forget-import", async (_event, raw: unknown) => {
    const { batchId, ids } = parseImportForget(raw);
    return (await batches()).forget(batchId, ids);
  });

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
