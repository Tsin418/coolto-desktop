import { watch, type Ref } from "vue";

import type { DesktopApi, OnboardingAction, OnboardingStatus } from "@desktop/types";
import type { AppShell } from "../app/use-app-shell";
import { appLocale } from "../i18n/locale";
import { SAMPLE_DRAFT_ID } from "./onboarding-sample-api";
import type { createSampleWorkspace } from "./sample-workspace";

interface TourState {
  shell: AppShell;
  base: DesktopApi;
  samples: ReturnType<typeof createSampleWorkspace>;
  status: Ref<OnboardingStatus | undefined>;
  active: Ref<boolean>;
  busy: Ref<boolean>;
  error: Ref<string | undefined>;
  /** One change at a time; what goes wrong is shown in the bar of the tour. */
  guarded: (work: () => Promise<void>) => Promise<boolean>;
}

/** What the user does inside the tour, from the first sample message to the last page. */
export function useTourSteps(tour: TourState) {
  const { shell, base, samples, status, active, busy, error, guarded } = tour;

  watch(
    () => shell.fillProgress.lastOutcome.value,
    (outcome) => {
      // Closing the test page ends the review too, but with no decision on any field.
      const decided = (outcome?.acceptedCount ?? 0) + (outcome?.rejectedCount ?? 0) > 0;
      if (decided && status.value?.step === "browser_review" && !busy.value) {
        void advance("finish_browser_demo");
      }
    },
  );

  watch(appLocale, async (locale) => {
    if (!active.value || status.value?.step !== "welcome") return;
    samples.start(status.value.step);
    const { conversation } = await base.onboarding.start(locale);
    if (conversation) await shell.reloadConversation(conversation.id);
  });

  async function advance(action: OnboardingAction): Promise<void> {
    await guarded(async () => {
      const result = await base.onboarding.advance(action, appLocale.value);
      status.value = result.status;
      samples.setStep(result.status.step);
      if (result.conversation) {
        await shell.reloadConversation(result.conversation.id);
      }
      if (action === "generate_sample_resume") {
        await shell.resumeWorkspace.loadDrafts();
        await shell.resumeWorkspace.openDraft(SAMPLE_DRAFT_ID);
        shell.artifactOpen.value = true;
        shell.activeArtifactType.value = "resume";
      } else if (action === "finish_browser_demo") {
        await base.browser.close();
      }
    });
  }

  async function openBrowserDemo(): Promise<void> {
    shell.fillProgress.dismissOutcome();
    await advance("open_browser_demo");
    if (status.value?.step !== "browser_review" || error.value) return;
    await showTestPage();
  }

  async function reopenBrowserDemo(): Promise<void> {
    if (status.value?.step !== "browser_review") return;
    shell.fillProgress.dismissOutcome();
    await showTestPage();
  }

  const showTestPage = () => guarded(() => base.onboarding.openBrowserDemo(shell.dark.value ? "dark" : "light"));

  async function loadSampleResumeIfReady(): Promise<void> {
    shell.resumeWorkspace.clear();
    await shell.resumeWorkspace.loadDrafts();
    const hasDraft = shell.resumeWorkspace.drafts.value.some(
      (draft) => draft.artifactId === SAMPLE_DRAFT_ID,
    );
    if (hasDraft) await shell.resumeWorkspace.openDraft(SAMPLE_DRAFT_ID);
  }

  return { advance, loadSampleResumeIfReady, openBrowserDemo, reopenBrowserDemo };
}
