import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import { app, BrowserWindow, dialog, type IpcMain, type SaveDialogOptions } from "electron";

import { hostText } from "../host-language.js";
import type { UserServices } from "../user-services.js";

export const CALENDAR_IPC_CHANNELS = [
  "calendar:status", "calendar:request-access", "calendar:sync-interview",
  "calendar:open-system-settings", "calendar:save-interview-file", "calendar:open-interview-file",
  "calendar:linked-interviews", "calendar:release-deleted",
] as const;

export function registerCalendarIpc(
  ipcMain: IpcMain,
  services: () => Promise<UserServices>,
): void {
  const calendar = async () => (await services()).calendar;
  ipcMain.handle("calendar:status", async () => (await calendar()).sync.status());
  ipcMain.handle("calendar:request-access", async (_event, value: unknown) => {
    if (value !== "write_only" && value !== "full_access") {
      throw new Error("Calendar 权限级别无效");
    }
    return (await calendar()).sync.requestAccess(value);
  });
  ipcMain.handle("calendar:sync-interview", async (_event, value: unknown) => {
    const input = interviewInput(value);
    return (await calendar()).sync.syncInterview(input.applicationId, input.interviewId);
  });
  ipcMain.handle("calendar:open-system-settings", async () =>
    (await calendar()).sync.openSystemSettings());
  ipcMain.handle("calendar:save-interview-file", async (event, value: unknown) => {
    const file = await (await calendar()).files.build(interviewInput(value));
    const path = await choosePath(BrowserWindow.fromWebContents(event.sender), file.name);
    if (!path) return { outcome: "canceled" };
    await writeFile(path, file.content, "utf8");
    return { outcome: "saved" };
  });
  ipcMain.handle("calendar:open-interview-file", async (_event, value: unknown) =>
    (await calendar()).files.open(interviewInput(value)));
  ipcMain.handle("calendar:linked-interviews", async (_event, value: unknown, since: unknown) =>
    (await calendar()).events.linkedInterviews(id(value, "applicationId"), since === undefined || since === null ? undefined : id(since, "since")));
  ipcMain.handle("calendar:release-deleted", async (_event, value: unknown) => {
    const input = record(value, ["applicationId", "removeEvents"]);
    if (typeof input.removeEvents !== "boolean") throw new Error("removeEvents 必须是布尔值");
    return (await calendar()).events.releaseDeleted({
      applicationId: id(input.applicationId, "applicationId"), removeEvents: input.removeEvents,
    });
  });
}

async function choosePath(window: BrowserWindow | null, name: string): Promise<string | undefined> {
  const options: SaveDialogOptions = {
    title: hostText("保存日历文件"),
    defaultPath: join(app.getPath("downloads"), name),
    filters: [{ name: hostText("日历文件"), extensions: ["ics"] }],
    properties: ["createDirectory", "showOverwriteConfirmation"],
  };
  const result = window
    ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
  return result.canceled ? undefined : result.filePath || undefined;
}

function interviewInput(value: unknown): { applicationId: string; interviewId: string } {
  const input = record(value, ["applicationId", "interviewId"]);
  return {
    applicationId: id(input.applicationId, "applicationId"),
    interviewId: id(input.interviewId, "interviewId"),
  };
}

function record(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Calendar 同步请求无效");
  }
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new Error("Calendar 同步请求包含未知字段");
  }
  return value as Record<string, unknown>;
}

function id(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 240) {
    throw new Error(`${label} 无效`);
  }
  return value.trim();
}
