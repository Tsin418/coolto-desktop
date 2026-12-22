import type { IpcMain } from "electron";

import {
  parseJdForm,
  parseJdId,
  parseJdProposalId,
  parseJdStatus,
  parseJdUpdate,
} from "./jd-ipc-validation.js";
import type { JdProposalService } from "./jd-proposal-service.js";

export const JD_IPC_CHANNELS = [
  "job-assets:prepare-jd-create",
  "job-assets:prepare-jd-update",
  "job-assets:prepare-jd-status",
  "job-assets:prepare-jd-delete",
  "job-assets:execute-jd-proposal",
] as const;

export function registerJdIpc(
  ipcMain: IpcMain,
  getProposals: () => Promise<JdProposalService>,
): void {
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
