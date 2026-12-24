import { onBeforeUnmount, onMounted, ref, watch } from "vue";

import type { ApplicationReferenceOptions } from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";
import { aiReady } from "../settings/ai-ready";
import { onSettingsClosed } from "../settings/open-settings";
import { useTrackerLiveRefresh } from "../tracker/use-tracker-live-refresh";
import {
  isAvailableGeneralResume,
  isAvailableResume,
  newestJob,
  resolveEmptyStateStage,
  type EmptyStateStage,
} from "./empty-state-stage";

export type { EmptyStateStage } from "./empty-state-stage";

/** `shown`: an empty chat is on screen. What a chat saved counts as soon as the next one begins. */
export function useEmptyStateStages(shown: () => boolean = () => true) {
  /** Undefined until it is known: cards of the wrong step would flash up and could be pressed. */
  const stage = ref<EmptyStateStage>();
  let known: EmptyStateStage = "experience_intake";
  /** The job saved last: the one to apply to while there is no application yet. */
  const nextJob = ref<ApplicationReferenceOptions["jds"][number]>();

  let latest = 0;
  async function refresh(): Promise<void> {
    const mine = ++latest;
    try {
      const [ready, experiences, references, applications, resumes, deliveryFiles] = await Promise.all([
        aiReady(desktopApi),
        desktopApi.experiences.search({ status: "active", limit: 500 }),
        desktopApi.applications.references(),
        desktopApi.applications.list({ limit: 500 }),
        desktopApi.library.list(),
        desktopApi.deliveryResumeFiles.list(),
      ]);
      if (mine !== latest) return;
      const jobs = references.jds.filter((job) => !job.archived);
      nextJob.value = newestJob(jobs);
      known = resolveEmptyStateStage({
        aiReady: ready,
        experienceCount: experiences.items.length,
        generalResumeCount: resumes.filter(isAvailableGeneralResume).length,
        resumeCount: resumes.filter(isAvailableResume).length,
        deliveryResumeFileCount: deliveryFiles.length,
        jdCount: jobs.length,
        applicationCount: applications.items.length,
      });
    } catch {
      // One failed look does not send the user back to the start.
      if (mine !== latest) return;
    }
    stage.value = known;
  }

  watch(shown, (now) => {
    if (!now) return;
    stage.value = undefined;
    void refresh();
  });
  useTrackerLiveRefresh(async () => { if (shown()) await refresh(); });

  let unsubscribe: (() => void) | undefined;
  onMounted(() => {
    unsubscribe = onSettingsClosed(() => void refresh());
    return refresh();
  });
  onBeforeUnmount(() => unsubscribe?.());

  return { nextJob, refresh, stage };
}
