import { app, dialog, shell, type BrowserWindow, type IpcMain } from "electron";

import type { RestoreResult } from "../../shared/types/data-restore.js";
import { clearCurrentOwner, createLocalClearOperations, type ClearLocalIpcInput } from "../clear-local-data.js";
import { hostText } from "../host-language.js";
import { FollowedCompanyRecords } from "../job-search/followed-company-records.js";
import type { LocalWorkspace } from "../local-workspace.js";
import { removeEveryOwnersData } from "../recovery/set-aside.js";
import { countUnreadableOf } from "../recovery/unreadable-records.js";
import { WorkspaceRecovery } from "../recovery/workspace-recovery.js";
import { createElectronResumeDraftRepository } from "../resume-drafts/electron-draft-repository.js";
import type { UserServicesResolver } from "../user-services.js";
import { ConversationRecords } from "./conversation-records.js";
import { executeLocalClear } from "./local-clear-service.js";
import { DataRestoreService, RestoreIncompleteError } from "./restore/data-restore-service.js";
import type { RestoreTargets } from "./restore/restore-plan.js";
import { UnfinishedChange } from "./unfinished-change.js";

export const DATA_RESTORE_IPC_CHANNELS = [
  "data:restore:choose", "data:restore:open", "data:restore:apply", "data:restore:cancel",
  "data:recovery:check", "data:recovery:unreadable", "data:recovery:open-folder", "data:recovery:set-aside", "data:recovery:clear",
  "data:recovery:unfinished", "data:recovery:dismiss-unfinished",
] as const;

export interface DataRestoreIpcInput {
  workspace: LocalWorkspace;
  window: BrowserWindow;
  services: UserServicesResolver;
  clearLocal: ClearLocalIpcInput;
}

/** Restoring an export, and getting back into the app when the saved data does not open. */
export function registerDataRestoreIpc(ipcMain: IpcMain, input: DataRestoreIpcInput): void {
  const { clearLocal, services, window, workspace } = input;
  const recovery = createRecovery(input);
  const unfinished = clearLocal.unfinished ?? new UnfinishedChange(app.getPath("userData"));
  // True once the work of the open services was stopped: they are then replaced, whatever happens next.
  let stopped = false;
  const restore = new DataRestoreService({
    chooseFile: async () => {
      const result = await dialog.showOpenDialog(window, {
        title: hostText("选择 Coolto 导出文件"),
        buttonLabel: hostText("打开"),
        // macOS only knows the last part of ".coolto-export.json".
        filters: [{ name: "Coolto export", extensions: ["json"] }],
        properties: ["openFile"],
      });
      return result.canceled ? undefined : result.filePaths[0];
    },
    targets: async () => {
      if ((await recovery.check()).problem !== null) return undefined;
      return restoreTargets(workspace, services);
    },
    makeRoom: () => recovery.makeRoom(),
    quiesce: () => {
      stopped = true;
      return services.quiesce();
    },
    assertIdle: () => {
      if (services.current()?.agent.isRunning) throw new Error("Agent 正在运行，请等它完成或停止后再恢复。");
    },
  });
  ipcMain.handle("data:restore:choose", () => restore.choose());
  ipcMain.handle("data:restore:open", (_event, value: unknown) => {
    const { restoreId, passphrase } = (value ?? {}) as { restoreId?: unknown; passphrase?: unknown };
    if (typeof passphrase !== "string" || passphrase.length > 512) {
      throw new Error("请输入导出密码");
    }
    return restore.open(restoreIdOf(restoreId), passphrase);
  });
  ipcMain.handle("data:restore:apply", async (_event, restoreId: unknown) => {
    const id = restoreIdOf(restoreId);
    const result = await unfinished.during("restore", () => restore.apply(id)).catch(async (error: unknown): Promise<RestoreResult> => {
      if (error instanceof RestoreIncompleteError) return { counts: [], incomplete: error.message };
      // Nothing was written, but the work may be stopped already: fresh services take it up.
      if (stopped) await services.clear("window_closed");
      throw error;
    });
    stopped = false;
    // Somebody who brings their data along has seen the app: the tour would only hide it.
    if (!result.incomplete) await (await services.get()).onboarding.skip().catch(() => undefined);
    // The page reloads next; fresh services read the restored files and continue queued work.
    // Nobody else moved in: the tasks the user already allowed on this computer stay allowed.
    await services.clear("window_closed");
    return result;
  });
  ipcMain.handle("data:restore:cancel", (_event, restoreId: unknown) => restore.cancel(restoreIdOf(restoreId)));
  ipcMain.handle("data:recovery:check", () => recovery.check());
  ipcMain.handle("data:recovery:unreadable", async () => {
    const { apiBaseUrl, ownerId } = await services.get();
    return countUnreadableOf(workspace.requireStore(), apiBaseUrl, ownerId);
  });
  ipcMain.handle("data:recovery:unfinished", () => unfinished.read());
  ipcMain.handle("data:recovery:dismiss-unfinished", () => unfinished.dismiss());
  ipcMain.handle("data:recovery:open-folder", async () => {
    const failure = await shell.openPath(app.getPath("userData"));
    if (failure) throw new Error("无法打开数据文件夹");
  });
  ipcMain.handle("data:recovery:set-aside", () => recovery.makeRoom());
  ipcMain.handle("data:recovery:clear", async () => {
    // Data that opens after all is cleared the usual way, with every service there to help.
    return (await recovery.check()).problem === null ? clearCurrentOwner(clearLocal) : unfinished.during("clear", () => recovery.clear());
  });
}

function createRecovery({ workspace, services, clearLocal }: DataRestoreIpcInput): WorkspaceRecovery {
  const userData = app.getPath("userData");
  return new WorkspaceRecovery({
    userData, apiBaseUrl: workspace.apiBaseUrl,
    openStore: async () => {
      await workspace.open();
      return workspace.requireStore();
    },
    openServices: () => services.get(),
    close: async () => {
      await services.clear("account_changed");
      workspace.close();
    },
    ownerId: () => workspace.ownerId(),
    restReadable: async (ownerId) => {
      const { records, unreadable } = await new ConversationRecords(workspace.apiBaseUrl, ownerId).all();
      return records.length > 0 || unreadable === 0;
    },
    clear: (ownerId) => executeLocalClear(createLocalClearOperations(
      ownerId ? clearLocal : {
        ...clearLocal, clearCredentials: async () => {
          await clearLocal.clearCredentials();
          await removeEveryOwnersData(userData);
        },
      },
      ownerId, true,
    )),
  });
}

async function restoreTargets(
  workspace: LocalWorkspace, services: UserServicesResolver,
): Promise<RestoreTargets> {
  const current = await services.get();
  const { material } = current;
  return {
    ownerId: current.ownerId, apiBaseUrl: current.apiBaseUrl, syncStore: workspace.requireStore(),
    drafts: createElectronResumeDraftRepository(current.apiBaseUrl, current.ownerId),
    deliveryFiles: current.deliveryResumeFiles, answers: current.agentHarness.answers,
    applyDrafts: current.applyDrafts, followedCompanies: new FollowedCompanyRecords(current.apiBaseUrl, current.ownerId),
    material: {
      list: () => material.ipc.repository.list(),
      restorePackage: (value) => material.host.restorePackage(value),
    },
  };
}

function restoreIdOf(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f-]{36}$/u.test(value)) throw new Error("请重新选择导出文件");
  return value;
}
