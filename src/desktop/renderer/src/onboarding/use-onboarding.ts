import { computed, onScopeDispose, ref, watch } from "vue";

import type { OnboardingResult, OnboardingStatus } from "@desktop/types";
import type { AppShell } from "../app/use-app-shell";
import { getBaseDesktopApi } from "../lib/desktop-api";
import { createSampleWorkspace } from "./sample-workspace";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { appLocale, translate } from "../i18n/locale";
import { aiReady } from "../settings/ai-ready";
import { onSettingsClosed } from "../settings/open-settings";
import { useTourSteps } from "./use-tour-steps";

/**
 * The first start asks for an API key, and nothing else. The tour with samples runs only when the
 * user asks for it: there, or later from the settings.
 */
export function useOnboarding(shell: AppShell) {
  const status = ref<OnboardingStatus>();
  const checking = ref(false);
  const active = ref(false);
  /** The page that connects a model is on screen. */
  const setup = ref(false);
  const busy = ref(false);
  const error = ref<string>();
  /** The tour was started from the first page, and goes back there while no model is connected. */
  let fromSetup = false;
  let initialization = 0;
  const base = getBaseDesktopApi();
  const samples = createSampleWorkspace(base);

  const blocking = computed(() => shell.workspaceOpen.value && (
    checking.value || active.value || setup.value || Boolean(error.value)
  ));

  watch(
    [shell.workspaceOpen, shell.workspaceReady],
    ([open, ready]) => {
      if (!open) {
        initialization += 1;
        deactivate();
        checking.value = false;
        error.value = undefined;
        return;
      }
      checking.value = true;
      if (ready) void initialize(++initialization);
    },
    { immediate: true },
  );
  // The settings can connect a model as well; the page that asks for one has nothing left to do then.
  onScopeDispose(onSettingsClosed(() => {
    if (setup.value) void aiReady(base).then((ready) => ready && setup.value ? leaveSetup() : undefined);
  }));

  const guarded = async (work: () => Promise<void>): Promise<boolean> => {
    if (busy.value) return false;
    busy.value = true;
    error.value = undefined;
    try {
      await work();
      return true;
    } catch (cause) {
      error.value = messageOf(cause);
      return false;
    } finally {
      busy.value = false;
    }
  };
  const steps = useTourSteps({ shell, base, samples, status, active, busy, error, guarded });

  async function initialize(run: number): Promise<void> {
    error.value = undefined;
    try {
      const current = await base.onboarding.status();
      if (run !== initialization) return;
      if (current.state === "completed") {
        status.value = current;
        deactivate();
      } else if (current.step !== "welcome") {
        await showTour(run);
      } else {
        // Also for a tour that an earlier version started by itself and nobody answered.
        const ready = await aiReady(base);
        if (run !== initialization) return;
        shell.activeView.value = "chat";
        if (ready) await skip();
        else setup.value = true;
      }
    } catch (cause) {
      if (run === initialization) error.value = messageOf(cause);
    } finally {
      if (run === initialization) checking.value = false;
    }
  }

  async function showTour(run: number): Promise<void> {
    const result = await base.onboarding.start(appLocale.value);
    if (run !== initialization) return;
    status.value = result.status;
    samples.start(result.status.step);
    active.value = true;
    setup.value = false;
    shell.activeView.value = "chat";
    shell.resumeWorkspace.clear();
    await steps.loadSampleResumeIfReady();
    if (result.conversation) {
      await shell.reloadConversation(result.conversation.id);
    }
  }

  async function startTour(): Promise<void> {
    fromSetup = true;
    const run = ++initialization;
    await guarded(() => showTour(run));
  }

  const complete = (startExperience: boolean): Promise<boolean> => guarded(async () => {
    const result = await base.onboarding.complete(appLocale.value);
    status.value = result.status;
    await finish(result, startExperience);
  });

  /** Ends the tour or the first page. Neither comes back by itself. */
  const skip = (): Promise<boolean> => guarded(async () => {
    const result = await base.onboarding.skip();
    status.value = result.status;
    await finish(result, false);
  });

  async function leaveSetup(): Promise<void> {
    fromSetup = false;
    await skip();
  }

  /** From the settings: the whole tour once more, with fresh samples. */
  async function restart(): Promise<void> {
    if (busy.value || blocking.value) return;
    // The tour clears the resume workspace; an edit made a moment ago is saved first.
    if (!await shell.resumeWorkspace.flushPendingEdits()) return;
    checking.value = true;
    const run = ++initialization;
    await guarded(async () => {
      await base.onboarding.restart();
      await showTour(run);
    });
    if (run === initialization) checking.value = false;
  }

  async function finish(
    result: OnboardingResult,
    startExperience: boolean,
  ): Promise<void> {
    const ownName = samples.end();
    // The sample form's review result does not belong in the user's first own chat.
    shell.fillProgress.dismissOutcome();
    shell.resumeWorkspace.clear();
    await Promise.all([ownName, shell.resumeWorkspace.loadDrafts()]);
    if (result.conversation) await shell.reloadConversation(result.conversation.id);
    else await shell.createChat();
    shell.activeView.value = "chat";
    shell.artifactOpen.value = false;
    const backToSetup = fromSetup && !await aiReady(base);
    fromSetup = false;
    setup.value = backToSetup;
    active.value = false;
    if (startExperience) await shell.createChat();
  }

  async function retry(): Promise<void> {
    checking.value = true;
    await initialize(++initialization);
  }

  function deactivate(): void {
    void samples.end();
    active.value = false;
    setup.value = false;
    status.value = undefined;
  }

  return {
    active, advance: steps.advance, blocking, busy, checking, complete, error, leaveSetup,
    openBrowserDemo: steps.openBrowserDemo, reopenBrowserDemo: steps.reopenBrowserDemo,
    restart, retry, setup, skip, startTour, status,
  };
}

export type OnboardingController = ReturnType<typeof useOnboarding>;

function messageOf(cause: unknown): string {
  return translate(desktopErrorMessage(cause));
}
