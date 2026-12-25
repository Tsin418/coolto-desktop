import type { BrowserWindow, IpcMain } from "electron";
import type { BrowserAgentController } from "../../browser/agent-control-types.js";
import type { BrowserPageOperator } from "../../browser/types.js";
import type { BrowserAgentStatusBridge } from "./browser/browser-agent-status-bridge.js";
import { bindBrowserAgentCommands } from "./agent-task/bind-browser-agent-commands.js";
import type { ResumePdfCompiler } from "../../resume/export/types.js";
import { LocalWorkspace } from "./local-workspace.js";
import { CLEAR_LOCAL_DATA_IPC_CHANNELS, registerClearBrowserDataIpc, registerClearLocalDataIpc } from "./clear-local-data.js";
import {
  CONVERSATION_AGENT_IPC_CHANNELS,
  registerConversationAgentIpc,
} from "./conversation-agent-ipc.js";
import { createElectronResumeDraftRepository } from "./resume-drafts/electron-draft-repository.js";
import {
  registerResumeDraftIpc,
  RESUME_DRAFT_IPC_CHANNELS,
} from "./resume-drafts/resume-draft-ipc.js";
import { ResumeLibraryService } from "./resume-library/resume-library-service.js";
import { registerResumeLibraryIpc, LIBRARY_IPC_CHANNELS } from "./resume-library/resume-library-ipc.js";
import { AI_PROVIDER_IPC_CHANNELS, registerAiProviderIpc } from "./ai-provider-ipc.js";
import { SHELL_IPC_CHANNELS, registerShellIpc } from "./shell-ipc.js";
import {
  APPLICATION_IPC_CHANNELS,
  registerApplicationIpc,
} from "./application-library/application-ipc.js";
import { APPLICATION_SHEET_IPC_CHANNELS, registerApplicationSheetIpc } from "./application-library/application-sheet-ipc.js";
import { UserServicesResolver } from "./user-services.js";
import { REPLY_SOURCE_IPC_CHANNELS, registerReplySourceIpc } from "./reply-sources/reply-source-ipc.js";
import {
  JOB_ASSET_IPC_CHANNELS,
  registerJobAssetIpc,
} from "./job-assets/job-asset-ipc.js";
import { JD_IPC_CHANNELS, registerJdIpc } from "./jd-library/jd-ipc.js";
import { createJobPageHost } from "./jd-library/job-page-host.js";
import { PASTED_SOURCE_IPC_CHANNEL, registerPastedSourceIpc } from "./jd-library/pasted-source-ipc.js";
import { APPLY_IPC_CHANNELS, registerApplyIpc } from "./apply/apply-ipc.js";
import { JOB_SEARCH_IPC_CHANNELS, registerJobSearchIpc } from "./job-search/job-search-ipc.js";
import { JobAssetReadService } from "./job-assets/job-asset-read-service.js";
import { registerResumeMaintenanceIpc, RESUME_MAINTENANCE_IPC_CHANNELS } from "./job-assets/resume-maintenance-ipc.js";
import { withTargetJob } from "./job-assets/resume-targets.js";
import { resumeMaintenanceFor } from "./job-assets/resume-maintenance-service.js";
import {
  EXPERIENCE_IPC_CHANNELS,
  registerExperienceIpc,
} from "./experience-library/experience-ipc.js";
import {
  registerTrackerChildIpc,
  TRACKER_CHILD_IPC_CHANNELS,
} from "./tracker/tracker-ipc.js";
import { PROFILE_IPC_CHANNELS, registerProfileIpc } from "./profile/profile-ipc.js";
import { ANSWERS_IPC_CHANNELS, registerAnswersIpc } from "./answers/answers-ipc.js";
import { AnswerDraftService } from "./answers/answer-draft-service.js";
import { registerFillPad } from "./fill-pad/register-fill-pad.js";
import { FILL_PAD_IPC_CHANNELS } from "./fill-pad/fill-pad-ipc.js";
import { fillPadDataChanged } from "./fill-pad/fill-pad-signal.js";
import { registerAppUpdates } from "./update/register-app-updates.js";
import { UPDATE_IPC_CHANNELS } from "./update/update-ipc.js";
import {
  registerWindowCloseGuardIpc,
  WINDOW_CLOSE_IPC_CHANNELS,
  WindowCloseGuard,
} from "./window-close-guard.js";
import {
  AGENT_TASK_IPC_CHANNELS,
  registerAgentTaskIpc,
} from "./agent-task/agent-task-ipc.js";
import {
  MAIL_CONNECTION_IPC_CHANNELS,
  registerMailConnectionIpc,
} from "./mail-connections/mail-connection-ipc.js";
import { MAILBOX_IPC_CHANNELS, registerMailboxIpc } from "./mail-connections/mailbox/mailbox-ipc.js";
import { CALENDAR_IPC_CHANNELS, registerCalendarIpc } from "./calendar/calendar-ipc.js";
import {
  DELIVERY_RESUME_FILE_IPC_CHANNELS,
  registerDeliveryResumeFileIpc,
} from "./delivery-resume-files/delivery-resume-file-ipc.js";
import { connectJobLibrary, registerBrowserJobsIpc } from "./browser/browser-jobs-ipc.js";
import type { BrowserWindowManager } from "./browser/browser-window-manager.js";
import {
  ONBOARDING_IPC_CHANNELS,
  registerOnboardingIpc,
} from "./onboarding/onboarding-ipc.js";
import { createPrivacyHostWiring } from "./privacy/privacy-host.js";
import { PRIVACY_IPC_CHANNELS, registerPrivacyIpc } from "./privacy/privacy-ipc.js";
import { DATA_RESTORE_IPC_CHANNELS, registerDataRestoreIpc } from "./privacy/data-restore-ipc.js";
import { registerQuitFlush, setPendingQuitFlush } from "./quit-flush.js";
import { MATERIAL_IPC_CHANNELS } from "./material/material-ipc.js";
import { registerAppMaterialIpc } from "./material/register-app-material-ipc.js";
import { ORIGINAL_FILE_IPC_CHANNELS, registerOriginalFileIpc } from "./original-files/original-file-ipc.js";
import {
  DESKTOP_SHELL_IPC_CHANNELS,
  registerDesktopShellIpc,
} from "./desktop-shell-ipc.js";
import { attachDesktopWindowShell } from "./desktop-window-shell.js";
import { rendererSafeIpcMain } from "./ipc-error-sanitizer.js";

export function registerDesktopIpc(
  rawIpcMain: IpcMain,
  window: BrowserWindow,
  resumeCompiler: ResumePdfCompiler,
  browserAgentController: BrowserAgentController,
  browserPageOperator: BrowserPageOperator,
  browserAgentStatus: BrowserAgentStatusBridge,
  browserWindow: BrowserWindowManager,
): void {
  // Every handler below rethrows errors with absolute paths reduced to file names.
  const ipcMain = rendererSafeIpcMain(rawIpcMain);
  for (const channel of [
    ...PRIVACY_IPC_CHANNELS,
    ...AI_PROVIDER_IPC_CHANNELS,
    ...SHELL_IPC_CHANNELS,
    ...CONVERSATION_AGENT_IPC_CHANNELS,
    ...RESUME_DRAFT_IPC_CHANNELS,
    ...LIBRARY_IPC_CHANNELS,
    ...APPLICATION_IPC_CHANNELS, ...APPLICATION_SHEET_IPC_CHANNELS, ...REPLY_SOURCE_IPC_CHANNELS,
    ...JOB_ASSET_IPC_CHANNELS, ...JD_IPC_CHANNELS, PASTED_SOURCE_IPC_CHANNEL, ...APPLY_IPC_CHANNELS, ...JOB_SEARCH_IPC_CHANNELS, ...RESUME_MAINTENANCE_IPC_CHANNELS,
    ...EXPERIENCE_IPC_CHANNELS,
    ...TRACKER_CHILD_IPC_CHANNELS,
    ...PROFILE_IPC_CHANNELS,
    ...ANSWERS_IPC_CHANNELS,
    ...UPDATE_IPC_CHANNELS,
    ...WINDOW_CLOSE_IPC_CHANNELS,
    ...AGENT_TASK_IPC_CHANNELS,
    ...MAIL_CONNECTION_IPC_CHANNELS, ...MAILBOX_IPC_CHANNELS,
    ...CALENDAR_IPC_CHANNELS,
    ...DELIVERY_RESUME_FILE_IPC_CHANNELS,
    ...ONBOARDING_IPC_CHANNELS,
    ...MATERIAL_IPC_CHANNELS, ...ORIGINAL_FILE_IPC_CHANNELS,
    ...DESKTOP_SHELL_IPC_CHANNELS,
    ...CLEAR_LOCAL_DATA_IPC_CHANNELS, ...DATA_RESTORE_IPC_CHANNELS, ...FILL_PAD_IPC_CHANNELS,
  ]) {
    ipcMain.removeHandler(channel);
  }
  const workspace = new LocalWorkspace();
  const windowShell = attachDesktopWindowShell(window);
  const closeGuard = new WindowCloseGuard(window, () => !windowShell.isQuitting(), () => windowShell.cancelQuit(), undefined, windowShell);
  const services = new UserServicesResolver(
    workspace,
    window,
    resumeCompiler,
    browserAgentController,
    browserPageOperator,
    browserAgentStatus,
    browserWindow,
  );
  window.once("closed", () => {
    void services.clear("window_closed").catch(() => undefined).finally(() => workspace.close());
  });
  const servicesForCurrentUser = () => services.get();
  bindBrowserAgentCommands(browserAgentStatus, servicesForCurrentUser);
  registerQuitFlush(services);
  // Snapshot the in-flight transcript while the runtime is still alive: the
  // closed handler clears services (cancelling the agent) right after, and
  // before-quit waits for this snapshot to land before the process exits.
  window.on("close", () => {
    if (!windowShell.isQuitting()) return;
    setPendingQuitFlush(services.flushPending().catch(() => {}));
  });
  const privacyWiring = createPrivacyHostWiring(
    workspace,
    window,
    services,
    browserWindow,
  );
  registerPrivacyIpc(ipcMain, privacyWiring.exportService);
  registerAiProviderIpc(ipcMain);
  registerApplicationSheetIpc(ipcMain, window, services);
  const replySources = registerReplySourceIpc(ipcMain, services);
  registerResumeDraftIpc(ipcMain, servicesForCurrentUser);
  registerMailConnectionIpc(ipcMain, servicesForCurrentUser);
  registerMailboxIpc(ipcMain, window, services, (applicationId) => replySources.forget(applicationId));
  registerCalendarIpc(ipcMain, servicesForCurrentUser);
  registerDeliveryResumeFileIpc(
    ipcMain,
    window,
    async () => (await servicesForCurrentUser()).deliveryResumeFiles,
  );

  registerAppUpdates(ipcMain, window);
  registerWindowCloseGuardIpc(ipcMain, closeGuard);
  registerConversationAgentIpc(
    ipcMain,
    window,
    servicesForCurrentUser,
    closeGuard,
  );
  registerClearLocalDataIpc(ipcMain, privacyWiring.clearLocal);
  registerClearBrowserDataIpc(ipcMain, privacyWiring.clearLocal);
  registerDataRestoreIpc(ipcMain, { workspace, window, services, clearLocal: privacyWiring.clearLocal });
  registerShellIpc(ipcMain);
  registerDesktopShellIpc(ipcMain, windowShell);
  const resumeLibraryForCurrentUser = async () => {
    const currentServices = await servicesForCurrentUser();
    return new ResumeLibraryService(
      currentServices.resumes,
      createElectronResumeDraftRepository(currentServices.apiBaseUrl, currentServices.ownerId),
    );
  };
  registerResumeLibraryIpc(ipcMain, resumeLibraryForCurrentUser,
    async (entries) => withTargetJob(entries, (await servicesForCurrentUser()).jds));
  const jobAssets = async () => {
    const current = await servicesForCurrentUser();
    return new JobAssetReadService(
      current.jds,
      await resumeLibraryForCurrentUser(),
      current.applications,
      current.deliveryResumeFiles,
    );
  };
  registerJobAssetIpc(ipcMain, jobAssets);
  connectJobLibrary(browserWindow, servicesForCurrentUser);
  const jobPages = createJobPageHost(window, servicesForCurrentUser);
  registerJdIpc(ipcMain, async () => (await servicesForCurrentUser()).jds.proposals, jobPages);
  registerPastedSourceIpc(ipcMain, window);
  const apply = registerApplyIpc(ipcMain, servicesForCurrentUser, resumeCompiler, fillPadDataChanged);
  registerFillPad(ipcMain, window, { services: servicesForCurrentUser, snapshot: async () => (await jobAssets()).get(), apply });
  const jobSearch = registerJobSearchIpc(ipcMain, window, services);
  registerBrowserJobsIpc(ipcMain, browserWindow, async () => (await servicesForCurrentUser()).jds, jobSearch.librarySaved, jobPages);
  registerResumeMaintenanceIpc(ipcMain, async () => resumeMaintenanceFor(
    (await servicesForCurrentUser()).resumes,
    () => createElectronResumeDraftRepository(workspace.apiBaseUrl, workspace.requireOwner().id),
  ));
  registerApplicationIpc(
    ipcMain,
    async () => (await servicesForCurrentUser()).applications,
    async () => (await servicesForCurrentUser()).applicationProposals,
    async (applicationId) => replySources.dropWith(applicationId,
      (await servicesForCurrentUser()).agentHarness.submissions.deleteByApplication(applicationId)),
  );
  registerExperienceIpc(
    ipcMain,
    async () => (await servicesForCurrentUser()).experiences,
    async () => (await servicesForCurrentUser()).experienceProposals,
    async () => (await servicesForCurrentUser()).experienceHistory,
  );
  registerProfileIpc(
    ipcMain,
    async () => (await servicesForCurrentUser()).profiles,
    async () => (await servicesForCurrentUser()).profileProposals,
  );
  registerAnswersIpc(ipcMain, async () => {
    const { agentHarness, experiences, profiles } = await servicesForCurrentUser();
    return { answers: agentHarness.answers, drafts: new AnswerDraftService(experiences, () => profiles.getUserProfile()) };
  }, fillPadDataChanged);
  registerTrackerChildIpc(ipcMain, servicesForCurrentUser);
  registerAgentTaskIpc(ipcMain, servicesForCurrentUser, () => browserWindow.open());
  registerOnboardingIpc(ipcMain, servicesForCurrentUser, () => privacyWiring.clearLocal.unfinished?.read());
  registerAppMaterialIpc(ipcMain, window, servicesForCurrentUser);
  registerOriginalFileIpc(ipcMain, window, servicesForCurrentUser);
}
