import { app, type BrowserWindow } from "electron";

import type { ClearLocalIpcInput } from "../clear-local-data.js";
import type { UserServicesResolver } from "../user-services.js";
import { clearStoredAiProvider } from "../ai-provider-store.js";
import { clearStoredAiUsage } from "../ai-usage/usage-store.js";
import type { BrowserWindowManager } from "../browser/browser-window-manager.js";
import { forgetBrowserDownloads, getBrowserSession, getBrowserSessionForScope } from "../browser/browser-session.js";
import { closeFillPad } from "../fill-pad/fill-pad-signal.js";
import { removeHostedLeftovers } from "../hosted-leftovers.js";
import type { LocalWorkspace } from "../local-workspace.js";
import { anonymousBrowserSession, clearBrowserSessions } from "./browser-data-clear.js";
import { runAllClearSteps } from "./clear-all-steps.js";
import { offlineScopeDigest } from "../../../privacy/export-canonical.js";
import { createLocalExportReader } from "./local-export-reader.js";
import { clearAccountLocalDirectories } from "./local-account-cleanup.js";
import { DataExportService } from "./data-export-service.js";
import { UnfinishedChange } from "./unfinished-change.js";
import { ElectronExportSaveDialog } from "./electron-export-save-dialog.js";
import { buildLocalBusinessSnapshot } from "./local-business-export-snapshot.js";

export interface PrivacyHostWiring {
  clearLocal: ClearLocalIpcInput;
  exportService: DataExportService;
}

export function createPrivacyHostWiring(
  workspace: LocalWorkspace,
  window: BrowserWindow,
  services: UserServicesResolver,
  browserWindow: BrowserWindowManager,
): PrivacyHostWiring {
  const { apiBaseUrl } = workspace;
  const scopeForOwner = (ownerId: string) => ({
    ownerId, apiBaseUrl, scopeDigest: offlineScopeDigest(apiBaseUrl, ownerId),
  });
  const clearLocal: ClearLocalIpcInput = {
    services: () => services.current(),
    getCurrentOwner: () => {
      try { return { ownerId: workspace.requireOwner().id }; } catch { return undefined; }
    },
    scopeForOwner,
    quiesce: async () => {
      closeFillPad();
      await services.quiesce();
      browserWindow.close();
      forgetBrowserDownloads();
    },
    clearSync: () => workspace.destroyStore(),
    clearBrowser: async (scope) => {
      browserWindow.close();
      const target = scope
        ? getBrowserSessionForScope(scope.apiBaseUrl, scope.ownerId)
        : getBrowserSession();
      await clearBrowserSessions([target, anonymousBrowserSession()]);
    },
    clearRendererStorage: () => window.webContents.session.clearStorageData(),
    clearCredentials: () => runAllClearSteps([
      () => removeHostedLeftovers(app.getPath("userData")),
      () => clearStoredAiProvider(),
      () => clearStoredAiUsage(),
    ], "本机凭据仍有部分未清除"),
    clearAccountDirectories: (ownerId) => clearAccountLocalDirectories(apiBaseUrl, ownerId),
    closeWorkspace: async () => workspace.close(),
    resetServices: () => services.clear("account_changed"),
    unfinished: new UnfinishedChange(app.getPath("userData")),
  };
  return {
    clearLocal,
    exportService: new DataExportService(
      createLocalExportReader(
        () => services.current(),
        () => {
          try { return workspace.requireStore(); } catch { return undefined; }
        },
      ),
      new ElectronExportSaveDialog(window),
      () => scopeForOwner(workspace.requireOwner().id),
      {
        read: async (scope, onDamaged) => {
          try {
            return buildLocalBusinessSnapshot({
              source: workspace.requireStore(),
              accountScopeDigest: scope.scopeDigest,
              onDamaged,
            });
          } catch (cause: unknown) {
            // Leaving the data out would hand the user a "backup" that has none of it.
            throw new Error("无法读取本机保存的经历、岗位、简历和投递，导出没有完成。数据没有被改动，请重新启动 Coolto 后再试。", { cause });
          }
        },
      },
    ),
  };
}
