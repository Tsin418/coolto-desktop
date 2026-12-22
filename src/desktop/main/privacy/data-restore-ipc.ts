import { app, dialog, shell, type BrowserWindow, type IpcMain } from "electron";

import { LOCAL_DESKTOP_EMAIL } from "../../../local-desktop.js";
import type { RestoreResult } from "../../shared/types/data-restore.js";
import type { DesktopAuthService } from "../auth-service.js";
import { clearCurrentOwner, createLocalClearOperations, type ClearLocalIpcInput } from "../clear-local-data.js";
import { hostText } from "../host-language.js";
import { removeEveryOwnersData } from "../recovery/set-aside.js";
import { countUnreadableOf } from "../recovery/unreadable-records.js";
import { WorkspaceRecovery } from "../recovery/workspace-recovery.js";
import { createElectronResumeDraftRepository } from "../resume-drafts/electron-draft-repository.js";
import type { UserServicesResolver } from "../user-services.js";
import { ConversationRecords } from "./conversation-records.js";
import { executeLocalClear } from "./local-clear-service.js";
import { DataRestoreService, RestoreIncompleteError } from "./restore/data-restore-service.js";
import type { RestoreTargets } from "./restore/restore-plan.js";

export const DATA_RESTORE_IPC_CHANNELS = [
  "data:restore:choose", "data:restore:open", "data:restore:apply", "data:restore:cancel",
  "data:recovery:check", "data:recovery:unreadable", "data:recovery:open-folder", "data:recovery:clear",
] as const;

export interface DataRestoreIpcInput {
  auth: DesktopAuthService;
  window: BrowserWindow;
  services: UserServicesResolver;
  clearLocal: ClearLocalIpcInput;
}

/** Restoring an export, and getting back into the app when the saved data does not open. */
export function registerDataRestoreIpc(ipcMain: IpcMain, input: DataRestoreIpcInput): void {
  const { auth, clearLocal, services, window } = input;
  const recovery = createRecovery(input);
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
      return restoreTargets(auth, services);
    },
    makeRoom: () => recovery.makeRoom(),
    assertIdle: () => {
      if (services.current()?.agent.isRunning) throw new Error("Agent 正在运行，请等它完成或停止后再恢复。");
    },
  });
  ipcMain.handle("data:restore:choose", () => restore.choose());
  ipcMain.handle("data:restore:open", (_event, value: unknown) => {
    const { restoreId, passphrase } = (value ?? {}) as { restoreId?: unknown; passphrase?: unknown };
    if (typeof passphrase !== "string" || passphrase.length < 1 || passphrase.length > 512) {
      throw new Error("请输入导出密码");
    }
    return restore.open(restoreIdOf(restoreId), passphrase);
  });
  ipcMain.handle("data:restore:apply", async (_event, restoreId: unknown) => {
    const result = await restore.apply(restoreIdOf(restoreId)).catch((error: unknown): RestoreResult => {
      if (error instanceof RestoreIncompleteError) return { counts: [], incomplete: error.message };
      throw error;
    });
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
    return countUnreadableOf(auth.requireSyncStore(), apiBaseUrl, ownerId);
  });
  ipcMain.handle("data:recovery:open-folder", async () => {
    const failure = await shell.openPath(app.getPath("userData"));
    if (failure) throw new Error("无法打开数据文件夹");
  });
  ipcMain.handle("data:recovery:clear", async () => {
    // Data that opens after all is cleared the usual way, with every service there to help.
    return (await recovery.check()).problem === null ? clearCurrentOwner(clearLocal) : recovery.clear();
  });
}

function createRecovery({ auth, services, clearLocal }: DataRestoreIpcInput): WorkspaceRecovery {
  const userData = app.getPath("userData");
  return new WorkspaceRecovery({
    userData, apiBaseUrl: auth.apiBaseUrl,
    openStore: async () => {
      await auth.restore();
      if (!auth.privacy.isCloudBusinessAllowed) return undefined;
      await auth.resumeAfterPrivacy();
      return auth.requireSyncStore();
    },
    openServices: () => services.get(),
    close: async () => {
      await services.clear("account_changed");
      await auth.close();
    },
    ownerId: () => auth.localOwnerId(),
    restReadable: async (ownerId) => {
      const { records, unreadable } = await new ConversationRecords(auth.apiBaseUrl, ownerId).all();
      return records.length > 0 || unreadable === 0;
    },
    clear: (ownerId) => executeLocalClear(createLocalClearOperations(
      ownerId ? clearLocal : {
        ...clearLocal, clearDeviceIdentity: async (email) => {
          await clearLocal.clearDeviceIdentity(email);
          await removeEveryOwnersData(userData);
        },
      },
      ownerId, LOCAL_DESKTOP_EMAIL, true,
    )),
  });
}

async function restoreTargets(
  auth: DesktopAuthService, services: UserServicesResolver,
): Promise<RestoreTargets> {
  const current = await services.get();
  const { material } = current;
  return {
    ownerId: current.ownerId, apiBaseUrl: current.apiBaseUrl, syncStore: auth.requireSyncStore(),
    drafts: createElectronResumeDraftRepository(current.apiBaseUrl, current.ownerId),
    deliveryFiles: current.deliveryResumeFiles, answers: current.agentHarness.answers,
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
