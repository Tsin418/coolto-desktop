import type { IpcMain } from "electron";

import {
  parseJdForm,
  parseJdId,
  parseJdProposalId,
  parseJdStatus,
  parseJdUpdate,
  parseJobLink,
} from "./jd-ipc-validation.js";
import type { JdProposalService } from "./jd-proposal-service.js";
import type { JobPageReading } from "./job-page-reading.js";

export const JD_IPC_CHANNELS = [
  "job-assets:read-job-page",
  "job-assets:stop-reading-job-pages",
  "job-assets:prepare-jd-create",
  "job-assets:prepare-jd-update",
  "job-assets:prepare-jd-status",
  "job-assets:prepare-jd-delete",
  "job-assets:execute-jd-proposal",
] as const;

export function registerJdIpc(
  ipcMain: IpcMain,
  getProposals: () => Promise<JdProposalService>,
  pages: JobPageReading,
): void {
  // Reads a public page only; every address is checked in src/net, and nothing is saved here.
  ipcMain.handle("job-assets:read-job-page", (event, raw: unknown) => {
    const url = parseJobLink(raw);
    return pages.read(url, () => { if (!event.sender.isDestroyed()) event.sender.send("job-assets:job-page-opening", url); });
  });
  ipcMain.handle("job-assets:stop-reading-job-pages", () => pages.stop());
  ipcMain.handle("job-assets:prepare-jd-create", async (_event, raw: unknown) =>
    (await getProposals()).prepareCreate(parseJdForm(raw)));
  ipcMain.handle("job-assets:prepare-jd-update", async (_event, raw: unknown) => {
    const { jdId, changes } = parseJdUpdate(raw);
    return (await getProposals()).prepareUpdate(jdId, changes);
  });
  ipcMain.handle("job-assets:prepare-jd-status", async (_event, raw: unknown) => {
    const { jdId, archived } = parseJdStatus(raw);
    return (await getProposals()).prepareStatus(jdId, archived);
  });
  ipcMain.handle("job-assets:prepare-jd-delete", async (_event, raw: unknown) =>
    (await getProposals()).prepareDelete(parseJdId(raw)));
  ipcMain.handle("job-assets:execute-jd-proposal", async (_event, raw: unknown) =>
    (await getProposals()).execute(parseJdProposalId(raw)));
}
