import type { IpcMain } from "electron";

import type { ApplicationSyncStore } from "./application-sync-store.js";
import type { ApplicationProposalService } from "./application-proposal-service.js";
import {
  parseApplicationId,
  parseProposalId,
  parseApplicationCreate,
  parseApplicationUpdate,
  parseApplicationTransition,
  parseApplicationList,
} from "./application-ipc-validation.js";

export const APPLICATION_IPC_CHANNELS = [
  "applications:list",
  "applications:references",
  "applications:get",
  "applications:prepare-create",
  "applications:prepare-update",
  "applications:prepare-transition",
  "applications:prepare-delete",
  "applications:execute-proposal",
  "applications:restore-deleted",
] as const;

export function registerApplicationIpc(
  ipcMain: IpcMain,
  getStore: () => Promise<ApplicationSyncStore>,
  getProposals: () => Promise<ApplicationProposalService>,
  /** Drops what else belongs to a deleted application; the result puts it back. */
  onDeleted?: (applicationId: string) => Promise<(() => Promise<void>) | void>,
): void {
  const restores = new Map<string, () => Promise<void>>();
  ipcMain.handle(
    "applications:list",
    async (_event, raw?: unknown) =>
      (await getStore()).listApplications(parseApplicationList(raw)),
  );
  ipcMain.handle("applications:references", async () =>
    (await getStore()).listReferenceOptions(),
  );
  ipcMain.handle("applications:get", async (_event, raw: unknown) =>
    (await getStore()).getApplication(parseApplicationId(raw)),
  );
  ipcMain.handle(
    "applications:prepare-create",
    async (_event, raw: unknown) =>
      (await getProposals()).prepareCreate(parseApplicationCreate(raw)),
  );
  ipcMain.handle(
    "applications:prepare-update",
    async (_event, raw: unknown) => {
      const input = parseApplicationUpdate(raw);
      return (await getProposals()).prepareUpdate(input.applicationId, input.changes);
    },
  );
  ipcMain.handle(
    "applications:prepare-transition",
    async (_event, raw: unknown) => {
      const input = parseApplicationTransition(raw);
      return (await getProposals()).prepareTransition(
        input.applicationId,
        input.transition,
      );
    },
  );
  ipcMain.handle(
    "applications:prepare-delete",
    async (_event, raw: unknown, brought?: unknown) =>
      (await getProposals()).prepareDelete(parseApplicationId(raw), brought === undefined ? undefined : parseApplicationId(brought)),
  );
  ipcMain.handle(
    "applications:execute-proposal",
    async (_event, raw: unknown) => {
      const result = await (await getProposals()).execute(parseProposalId(raw));
      if (!("companyName" in result)) {
        const restore = await onDeleted?.(result.id);
        if (restore) restores.set(result.id, restore);
      }
      return result;
    },
  );
  ipcMain.handle("applications:restore-deleted", async (_event, raw: unknown) => {
    const id = parseApplicationId(raw);
    const restored = await (await getStore()).restoreApplication(id);
    await restores.get(id)?.();
    restores.delete(id);
    return restored;
  });
}
