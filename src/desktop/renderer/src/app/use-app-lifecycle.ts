import { nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from "vue";

import { claimBrowserPageHandoff } from "../../../../browser/browser-agent-task-navigation.js";
import { referralFor } from "../../../../apply/referral";
import { referralFields, withChosenResume } from "../apply/apply-ways";
import { recordAtOnce } from "../browser/record-at-once";
import { useBrowserAppRequests } from "../browser/use-browser-app-requests";
import { moveOldSources } from "../reply/reply-memory";
import {
  onOpenProfileDialog,
  type ProfileDialogRequest,
} from "../profile/open-profile-dialog";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { onOpenSettings, settingsClosed, type SettingsSection } from "../settings/open-settings";
import { focusComposer } from "./focus-composer";
import { leaveDialogsBehind, mayLeaveDialogs } from "./leave-dialogs";
import { useFillPadBridge } from "./use-fill-pad-bridge";
import type { AppShell } from "./use-app-shell";

type MainWorkspaceHandle = {
  /** False when the user stays, because something there is not saved. */
  confirmLeave?: () => Promise<boolean> | boolean;
};

export function useAppLifecycle(
  shell: AppShell,
  mainWorkspace: Ref<MainWorkspaceHandle | undefined>,
  firstVisit: Ref<boolean>,
  /** Onboarding owns the workspace; like the sidebar, Ctrl/Cmd+N must not leave it. */
  onboardingBlocking: () => boolean = () => false,
) {
  const profileDialogOpen = ref(false);
  const profileTrigger = ref<HTMLElement>();
  const profileRequest = ref<ProfileDialogRequest>({});
  const settingsDialogOpen = ref(false);
  const settingsSection = ref<SettingsSection>();
  /** `action` answers false when it opened nothing. */
  function guardNavigation(action: () => unknown): void {
    void (async () => {
      if (await mainWorkspace.value?.confirmLeave?.() === false || !await mayLeaveDialogs()) return;
      const opened = action();
      if (leaveDialogsBehind()) shell.dialog.value = undefined;
      // The panel lies over every page, and what opens behind it is not seen.
      if (await opened !== false) shell.closeApply();
    })().catch((error: unknown) => shell.reportError(desktopErrorMessage(error)));
  }

  function openSettingsAt(section?: SettingsSection): void {
    settingsSection.value = section;
    settingsDialogOpen.value = true;
  }

  function closeSettings(): void {
    settingsDialogOpen.value = false;
    settingsClosed();
  }

  function openTaskFromSettings(taskId: string): void {
    closeSettings();
    guardNavigation(() => shell.openAgentTask(taskId));
  }

  function openTasksFromSettings(): void {
    closeSettings();
    guardNavigation(() => shell.showPage("agent_tasks"));
  }

  function requestPage(view: "today" | "find_jobs" | "tracker" | "materials"): void {
    // Opening the applications once more shows all of them again, not those of one job.
    if (view === "tracker") guardNavigation(() => shell.showTracker({}));
    else if (shell.activeView.value !== view) guardNavigation(() => shell.showPage(view));
  }

  /** The chat that is being answered opens at any time, another one only when the answer is done. */
  function requestChat(open: () => Promise<unknown>, conversationId?: string): void {
    const same = conversationId !== undefined && conversationId === shell.current.value?.id;
    if (same || shell.chatFree()) guardNavigation(open);
  }

  function openProfile(trigger: HTMLElement, request: ProfileDialogRequest = {}): void {
    profileTrigger.value = trigger;
    profileRequest.value = request;
    profileDialogOpen.value = true;
  }

  function closeProfile(): void {
    profileDialogOpen.value = false;
    void nextTick(() => profileTrigger.value?.focus());
  }

  watch(shell.workspaceOpen, (next, previous) => {
    if (previous && !next) firstVisit.value = false;
  });
  watch(shell.agentTaskFocusRequest, (request) => {
    if (request) guardNavigation(() => shell.showPage("agent_tasks"));
  });
  let handledPageHandoff = 0;
  watch([shell.browserPageHandoff, shell.current, shell.workspaceOpen], ([request, conversation, open]) => {
    const claimed = claimBrowserPageHandoff(request, handledPageHandoff, Boolean(conversation && open));
    if (claimed === null || !conversation) return;
    handledPageHandoff = claimed;
    if (shell.activeView.value !== "chat") guardNavigation(() => shell.selectChat(conversation.id));
  });

  useBrowserAppRequests(shell.desktopApi.browser, {
    mayLeave: async () => (await mainWorkspace.value?.confirmLeave?.()) !== false,
    openJob: async (jdId) => {
      if (!await mayLeaveDialogs()) return;
      shell.closeApply();
      shell.openAsset("jd", jdId);
      leaveDialogsBehind();
    },
    recordApplication: async (initial) => {
      const found = initial.jdId ? await shell.desktopApi.apply.get(initial.jdId).catch(() => undefined) : undefined;
      const referral = found && referralFor(found.draft, found.referral);
      const record = { ...withChosenResume(initial, found?.draft.resume ?? null), ...referralFields(referral) };
      // The panel of the job recorded stays for a queue, which goes on to the next one.
      if (!record.jdId || shell.applyingJobId.value !== record.jdId) shell.closeApply();
      const saved = await recordAtOnce(shell.desktopApi.applications, record);
      if (saved && record.jdId) await shell.recordedElsewhere(record.jdId, saved.applicationId, saved.name);
      else if (saved) await shell.applicationRecorded(saved.applicationId, saved.name);
      else if (await mayLeaveDialogs()) {
        shell.closeApply();
        shell.showTracker({ create: record });
        leaveDialogsBehind();
      }
    },
  });

  useFillPadBridge(shell, guardNavigation, onboardingBlocking);

  let unsubscribeCalendar: () => void = () => undefined;
  let unsubscribeTasks: () => void = () => undefined;
  let unsubscribeMail: () => void = () => undefined;
  let unsubscribeProfile: () => void = () => undefined;
  let unsubscribeSettings: () => void = () => undefined;
  function onShortcut(event: KeyboardEvent): void {
    const modifier = shell.desktopApi.platform === "darwin" ? event.metaKey : event.ctrlKey;
    if (!modifier || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key === "n") {
      event.preventDefault();
      if (!onboardingBlocking()) requestChat(shell.createChat);
      return;
    }
    if (key === ",") {
      event.preventDefault();
      openSettingsAt();
      return;
    }
    if (key !== "l") return;
    event.preventDefault();
    void focusComposer();
  }
  onMounted(() => {
    void moveOldSources(shell.desktopApi);
    window.addEventListener("keydown", onShortcut);
    unsubscribeSettings = onOpenSettings(openSettingsAt);
    unsubscribeProfile = onOpenProfileDialog((request) =>
      openProfile(document.activeElement as HTMLElement | null ?? document.body, request));
    unsubscribeCalendar = shell.desktopApi.calendar.onOpenInterview((target) => {
      guardNavigation(() => shell.showTracker({
        applicationId: target.applicationId, interviewId: target.interviewId,
      }));
    });
    unsubscribeMail = shell.desktopApi.mailboxes.onOpen(() => requestPage("today"));
    unsubscribeTasks = shell.desktopApi.agentTasks.onOpenConversation((id) =>
      requestChat(() => shell.selectChat(id), id));
  });
  onBeforeUnmount(() => {
    window.removeEventListener("keydown", onShortcut);
    unsubscribeCalendar();
    unsubscribeTasks();
    unsubscribeMail();
    unsubscribeProfile();
    unsubscribeSettings();
  });

  return {
    closeProfile,
    closeSettings,
    guardNavigation,
    openProfile,
    openSettingsAt,
    openTaskFromSettings,
    openTasksFromSettings,
    profileDialogOpen,
    profileRequest,
    requestChat,
    requestPage,
    settingsDialogOpen,
    settingsSection,
  };
}
