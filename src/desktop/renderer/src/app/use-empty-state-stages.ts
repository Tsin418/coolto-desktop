import { onBeforeUnmount, onMounted, ref } from "vue";

import type { ApplicationReferenceOptions } from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";
import { aiReady } from "../settings/ai-ready";
import { onSettingsClosed } from "../settings/open-settings";
import {
  isAvailableGeneralResume,
  resolveEmptyStateStage,
  type EmptyStateStage,
} from "./empty-state-stage";

export type { EmptyStateStage } from "./empty-state-stage";

export function useEmptyStateStages() {
  const stage = ref<EmptyStateStage>("experience_intake");
  /** The job saved last: the one to apply to while there is no application yet. */
  const nextJob = ref<ApplicationReferenceOptions["jds"][number]>();

  async function refresh(): Promise<void> {
    try {
      const [ready, experiences, references, applications, resumes, deliveryFiles] = await Promise.all([
        aiReady(desktopApi),
        desktopApi.experiences.search({ status: "active", limit: 500 }),
        desktopApi.applications.references(),
        desktopApi.applications.list({ limit: 500 }),
        desktopApi.library.list(),
        desktopApi.deliveryResumeFiles.list(),
      ]);
      const jobs = references.jds.filter((job) => !job.archived);
      nextJob.value = jobs[0];
      stage.value = resolveEmptyStateStage({
        aiReady: ready,
        experienceCount: experiences.items.length,
        generalResumeCount: resumes.filter(isAvailableGeneralResume).length,
        deliveryResumeFileCount: deliveryFiles.length,
        jdCount: jobs.length,
        applicationCount: applications.items.length,
      });
    } catch {
      stage.value = "experience_intake";
    }
  }

  let unsubscribe: (() => void) | undefined;
  onMounted(() => {
    unsubscribe = onSettingsClosed(() => void refresh());
    return refresh();
  });
  onBeforeUnmount(() => unsubscribe?.());

  return { nextJob, refresh, stage };
}
