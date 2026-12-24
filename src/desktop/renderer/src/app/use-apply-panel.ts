import { ref } from "vue";

import type { ApplicationCreateInput } from "@desktop/types";
import type { TrackerNavigationContext } from "../tracker/tracker-navigation";

interface ApplyPanelDependencies {
  showTracker(context: TrackerNavigationContext): void;
  startJdAction(
    action: "generate" | "match",
    jdId: string,
    title: string,
    company?: string | null,
  ): Promise<boolean>;
}

/** The panel that gets one job applied for. It opens over any page, and there is only one. */
export function useApplyPanel(deps: ApplyPanelDependencies) {
  const applyingJobId = ref<string>();

  function closeApply(): void {
    applyingJobId.value = undefined;
  }

  return {
    applyingJobId,
    closeApply,
    openApply: (jdId: string): void => { applyingJobId.value = jdId; },
    applicationRecorded(applicationId: string): void {
      closeApply();
      deps.showTracker({ applicationId });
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
