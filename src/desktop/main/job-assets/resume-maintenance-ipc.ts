import type { IpcMain } from "electron";

import type { ResumeTarget } from "../../shared/types/job-assets.js";
import type { ResumeMaintenanceService } from "./resume-maintenance-service.js";

export const RESUME_MAINTENANCE_IPC_CHANNELS = [
  "job-assets:rename-resume",
  "job-assets:copy-resume",
  "job-assets:prepare-resume-delete",
  "job-assets:execute-resume-delete",
] as const;

export function registerResumeMaintenanceIpc(
  ipcMain: IpcMain,
  getService: () => Promise<ResumeMaintenanceService>,
): void {
  ipcMain.handle("job-assets:rename-resume", async (_event, raw: unknown) =>
    (await getService()).rename({ ...parseTarget(raw), title: parseTitle(raw) }));
  ipcMain.handle("job-assets:copy-resume", async (_event, raw: unknown) =>
    (await getService()).copy({ ...parseTarget(raw), title: parseTitle(raw) }));
  ipcMain.handle("job-assets:prepare-resume-delete", async (_event, raw: unknown) =>
    (await getService()).prepareDelete(parseTarget(raw)));
  ipcMain.handle("job-assets:execute-resume-delete", async (_event, raw: unknown) => {
    if (typeof raw !== "string" || !raw) throw new Error("proposalId 不能为空");
    await (await getService()).executeDelete(raw);
  });
}

function parseTarget(raw: unknown): ResumeTarget {
  const { resumeId, artifactId } = record(raw);
  return { resumeId: optionalId(resumeId), artifactId: optionalId(artifactId) };
}

function parseTitle(raw: unknown): string {
  const { title } = record(raw);
  if (typeof title !== "string") throw new Error("title 无效");
  return title;
}

function record(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("简历操作请求无效");
  return raw as Record<string, unknown>;
}

function optionalId(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || value.length > 200) throw new Error("简历 ID 无效");
  return value;
}
