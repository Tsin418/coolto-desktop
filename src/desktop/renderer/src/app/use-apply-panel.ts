import { ref, shallowRef } from "vue";

import type { ApplicationCreateInput } from "@desktop/types";
import type { TrackerNavigationContext } from "../tracker/tracker-navigation";
import type { ApplyQueue } from "./use-apply-queue";

interface ApplyPanelDependencies {
  showTracker(context: TrackerNavigationContext): void;
  startJdAction(
    action: "generate" | "match",
    jdId: string,
    title: string,
    company?: string | null,
  ): Promise<boolean>;
  queue: ApplyQueue;
}

/** The panel that gets one job applied for. It opens over any page, and there is only one. */
export function useApplyPanel(deps: ApplyPanelDependencies) {
  const applyingJobId = ref<string>();
  /** What was just recorded from a single job, told on the page the user stays on. */
  const recordedApplication = shallowRef<{ applicationId: string; name: string }>();
  const { queue } = deps;

  function closeApply(): void {
    applyingJobId.value = undefined;
    queue.dismissSummary();
  }
  function openApply(jdId: string): void {
    recordedApplication.value = undefined;
    queue.dismissSummary();
    applyingJobId.value = jdId;
  }
  const inQueue = (): boolean => applyingJobId.value !== undefined && applyingJobId.value === queue.current();

  return {
    applyingJobId,
    applyQueue: queue,
    recordedApplication,
    closeApply,
    openApply,
    /** Applies for several jobs one after another, the most pressing first. */
    async openApplyQueue(jdIds: readonly string[]): Promise<void> {
      recordedApplication.value = undefined;
      const first = await queue.start(jdIds);
      if (first) applyingJobId.value = first;
    },
    resumeApplyQueue(): void {
      const jdId = queue.current();
      if (jdId) openApply(jdId);
    },
    /** The next job of the queue, or the sum of it after the last one. */
    async nextApply(): Promise<void> {
      applyingJobId.value = await queue.advance();
    },
    async endApplyQueue(): Promise<void> {
      applyingJobId.value = undefined;
      await queue.finish();
    },
    async applicationRecorded(applicationId: string, name: string): Promise<void> {
      // Recording stays where the user is; in a queue the next job takes this one's place.
      if (inQueue()) {
        queue.remember({ applicationId, name });
        applyingJobId.value = await queue.advance();
        return;
      }
      closeApply();
      recordedApplication.value = { applicationId, name };
    },
    showRecorded(applicationId?: string): void {
      closeApply();
      recordedApplication.value = undefined;
      deps.showTracker(applicationId ? { applicationId } : {});
    },
    recordFromApply(initial: Partial<ApplicationCreateInput>): void {
      closeApply();
      deps.showTracker({ create: initial });
    },
    async startChatFromApply(...request: Parameters<ApplyPanelDependencies["startJdAction"]>): Promise<void> {
      // The panel stays while the chat cannot open.
      if (await deps.startJdAction(...request)) closeApply();
    },
  };
}
