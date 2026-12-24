import { nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from "vue";

import { claimBrowserPageHandoff } from "../../../../browser/browser-agent-task-navigation.js";
import { useBrowserAppRequests } from "../browser/use-browser-app-requests";
import {
  onOpenProfileDialog,
  type ProfileDialogRequest,
} from "../profile/open-profile-dialog";
import { onOpenSettings, settingsClosed, type SettingsSection } from "../settings/open-settings";
import { focusComposer } from "./focus-composer";
import type { AppShell } from "./use-app-shell";

type MainWorkspaceHandle = {
  confirmExperienceLeave?: () => Promise<boolean> | boolean;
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
  const preferenceDialogOpen = ref(false);
  const preferenceTrigger = ref<HTMLElement>();
  const settingsDialogOpen = ref(false);
  const settingsSection = ref<SettingsSection>();
  function guardNavigation(action: () => void | Promise<void>): void {
    void (async () => {
      if (shell.running.value) return;
      if (
        shell.activeView.value === "experiences" &&
        (await mainWorkspace.value?.confirmExperienceLeave?.()) === false
      ) return;
      await action();
    })();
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
    shell.openAgentTask(taskId);
  }

  function requestPrimaryView(view: "agent_tasks" | "experiences" | "library"): void {
    if (shell.activeView.value !== view) guardNavigation(() => shell.openPrimaryView(view));
  }

  async function openAgentTaskFromBrowser(): Promise<void> {
    if (
      shell.activeView.value === "experiences" &&
      (await mainWorkspace.value?.confirmExperienceLeave?.()) === false
    ) return;
    shell.openPrimaryView("agent_tasks");
  }

  function openProfile(trigger: HTMLElement, request: ProfileDialogRequest = {}): void {
    profileTrigger.value = trigger;
    profileRequest.value = request;
    profileDialogOpen.value = true;
  }

  function openProfileFromSettings(): void {
    const trigger = document.querySelector("[data-settings-shell]") as HTMLElement | null;
    openProfile(trigger ?? document.body);
  }

  function closeProfile(): void {
    profileDialogOpen.value = false;
    void nextTick(() => {
      if (settingsDialogOpen.value) {
        document.querySelector<HTMLElement>("[data-settings-initial-focus]")?.focus();
        return;
      }
      profileTrigger.value?.focus();
    });
  }

  function openPreferences(trigger?: HTMLElement): void {
    preferenceTrigger.value = trigger ?? document.body;
    preferenceDialogOpen.value = true;
  }

  function openPreferencesFromSettings(): void {
    const trigger = document.querySelector("[data-settings-shell]") as HTMLElement | undefined;
    openPreferences(trigger);
  }

  function closePreferences(): void {
    preferenceDialogOpen.value = false;
    void nextTick(() => {
      if (settingsDialogOpen.value) {
        document.querySelector<HTMLElement>("[data-settings-initial-focus]")?.focus();
        return;
      }
      if (preferenceTrigger.value?.isConnected) preferenceTrigger.value.focus();
    });
  }

  watch(shell.workspaceOpen, (next, previous) => {
    if (previous && !next) firstVisit.value = false;
  });
  watch(shell.agentTaskFocusRequest, (request) => {
    if (request) void openAgentTaskFromBrowser();
  });
  let handledPageHandoff = 0;
  watch([shell.browserPageHandoff, shell.current, shell.workspaceOpen], ([request, conversation, open]) => {
    const claimed = claimBrowserPageHandoff(request, handledPageHandoff, Boolean(conversation && open));
    if (claimed === null || !conversation) return;
    handledPageHandoff = claimed;
    if (shell.activeView.value !== "chat") guardNavigation(() => shell.selectChat(conversation.id));
  });

  useBrowserAppRequests(shell.desktopApi.browser, {
    mayLeave: async () => shell.activeView.value !== "experiences" || (await mainWorkspace.value?.confirmExperienceLeave?.()) !== false,
    openJob: (jdId) => shell.openTrackerAsset("jd", jdId),
    recordApplication: (initial) => shell.openRepositoryTracker(undefined, initial),
  });

  let unsubscribeCalendar: () => void = () => undefined;
  let unsubscribeTasks: () => void = () => undefined;
  let unsubscribeProfile: () => void = () => undefined;
  let unsubscribeSettings: () => void = () => undefined;
  function onShortcut(event: KeyboardEvent): void {
    const modifier = shell.desktopApi.platform === "darwin" ? event.metaKey : event.ctrlKey;
    if (!modifier || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key === "n") {
      event.preventDefault();
      if (!onboardingBlocking()) guardNavigation(() => shell.createChat());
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
    window.addEventListener("keydown", onShortcut);
    unsubscribeSettings = onOpenSettings(openSettingsAt);
    unsubscribeProfile = onOpenProfileDialog((request) =>
      openProfile(document.activeElement as HTMLElement | null ?? document.body, request));
    unsubscribeCalendar = shell.desktopApi.calendar.onOpenInterview((target) => {
      guardNavigation(() => shell.openTrackerApplication(target.applicationId, target.interviewId));
    });
    unsubscribeTasks = shell.desktopApi.agentTasks.onOpenConversation((id) =>
      guardNavigation(() => shell.selectChat(id)));
  });
  onBeforeUnmount(() => {
    window.removeEventListener("keydown", onShortcut);
    unsubscribeCalendar();
    unsubscribeTasks();
    unsubscribeProfile();
    unsubscribeSettings();
  });

  return {
    closeProfile,
    closePreferences,
    closeSettings,
    guardNavigation,
    openProfile,
    openProfileFromSettings,
    openPreferences,
    openPreferencesFromSettings,
    openSettingsAt,
    openTaskFromSettings,
    preferenceDialogOpen,
    profileDialogOpen,
    profileRequest,
    requestPrimaryView,
    settingsDialogOpen,
    settingsSection,
  };
}
