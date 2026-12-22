import type { IpcMain } from "electron";

import type { PrivacyExportOptions } from "../../shared/types/privacy.js";
import type { DataExportService } from "./data-export-service.js";

export const PRIVACY_IPC_CHANNELS = ["privacy:export"] as const;

export function registerPrivacyIpc(ipcMain: IpcMain, exportService: DataExportService): void {
  ipcMain.handle("privacy:export", (_event, input: unknown) =>
    exportService.export(parsePrivacyExportOptions(input)));
}

export function parsePrivacyExportOptions(value: unknown): PrivacyExportOptions {
  const record = plainRecord(value, "导出参数无效");
  requireExactKeys(record, EXPORT_FIELDS, "导出参数包含未支持字段");
  const passphrase = record.passphrase;
  if (typeof passphrase !== "string" || passphrase.length < 8 || passphrase.length > 512) throw new Error("导出参数无效");
  return {
    includeConversations: boolean(record.includeConversations),
    includeDrafts: boolean(record.includeDrafts), includeTasks: boolean(record.includeTasks),
    includeFiles: boolean(record.includeFiles), passphrase,
  };
}

const EXPORT_FIELDS: Record<string, true> = {
  includeConversations: true, includeDrafts: true, includeTasks: true, includeFiles: true, passphrase: true,
};

function plainRecord(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) throw new Error(message);
  return Object.fromEntries(Object.entries(value));
}
function requireExactKeys(record: Record<string, unknown>, fields: Record<string, true>, message: string): void {
  if (Object.keys(record).some((key) => fields[key] !== true)) throw new Error(message);
  for (const key of Object.keys(fields)) if (!Object.prototype.hasOwnProperty.call(record, key)) throw new Error(message);
}
function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("隐私参数无效");
  return value;
}
