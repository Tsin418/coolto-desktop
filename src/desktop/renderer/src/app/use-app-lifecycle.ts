import { nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from "vue";

import { claimBrowserPageHandoff } from "../../../../browser/browser-agent-task-navigation.js";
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
  const preferenceDialogOpen = ref(false);
  const preferenceTrigger = ref<HTMLElement>();
  const settingsDialogOpen = ref(false);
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

  function openTaskFromSettings(taskId: string): void {
    settingsDialogOpen.value = false;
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

  function openProfile(trigger: HTMLElement): void {
    profileTrigger.value = trigger;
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

  watch(shell.user, (next, previous) => {
    if (previous && !next) firstVisit.value = false;
  });
  watch(shell.agentTaskFocusRequest, (request) => {
    if (request) void openAgentTaskFromBrowser();
  });
  let handledPageHandoff = 0;
  watch([shell.browserPageHandoff, shell.current, shell.user], ([request, conversation, account]) => {
    const claimed = claimBrowserPageHandoff(request, handledPageHandoff, Boolean(conversation && account));
    if (claimed === null || !conversation) return;
    handledPageHandoff = claimed;
    if (shell.activeView.value !== "chat") guardNavigation(() => shell.selectChat(conversation.id));
  });

  let unsubscribeCalendar: () => void = () => undefined;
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
      settingsDialogOpen.value = true;
      return;
    }
    if (key !== "l") return;
    event.preventDefault();
    document.querySelector<HTMLElement>("[data-testid='chat-composer-input']")?.focus();
  }
  onMounted(() => {
    window.addEventListener("keydown", onShortcut);
    unsubscribeCalendar = shell.desktopApi.calendar.onOpenInterview((target) => {
      guardNavigation(() => shell.openTrackerApplication(target.applicationId, target.interviewId));
    });
  });
  onBeforeUnmount(() => {
    window.removeEventListener("keydown", onShortcut);
    unsubscribeCalendar();
  });

  return {
    closeProfile,
    closePreferences,
    guardNavigation,
    openProfile,
    openProfileFromSettings,
    openPreferences,
    openPreferencesFromSettings,
    openTaskFromSettings,
    preferenceDialogOpen,
    profileDialogOpen,
    requestPrimaryView,
    settingsDialogOpen,
  };
}
