import { onBeforeUnmount, onMounted, ref } from "vue";

import { isLoopbackAddress } from "../../../../agent/provider-address.js";
import { desktopApi } from "../lib/desktop-api";
import { onSettingsClosed } from "../settings/open-settings";
import {
  isAvailableGeneralResume,
  resolveEmptyStateStage,
  type EmptyStateStage,
} from "./empty-state-stage";

export type { EmptyStateStage } from "./empty-state-stage";

export function useEmptyStateStages() {
  const stage = ref<EmptyStateStage>("experience_intake");

  // Unknown is not "missing": an unreadable setting must not send the user to the settings.
  const aiReady = async (): Promise<boolean> => {
    const provider = await desktopApi.aiProvider.get().catch(() => undefined);
    return !provider || provider.hasApiKey || isLoopbackAddress(provider.baseUrl);
  };

  async function refresh(): Promise<void> {
    try {
      const [ready, experiences, references, applications, resumes, deliveryFiles] = await Promise.all([
        aiReady(),
        desktopApi.experiences.search({ status: "active", limit: 500 }),
        desktopApi.applications.references(),
        desktopApi.applications.list({ limit: 500 }),
        desktopApi.library.list(),
        desktopApi.deliveryResumeFiles.list(),
      ]);
      stage.value = resolveEmptyStateStage({
        aiReady: ready,
        experienceCount: experiences.items.length,
        generalResumeCount: resumes.filter(isAvailableGeneralResume).length,
        deliveryResumeFileCount: deliveryFiles.length,
        jdCount: references.jds.length,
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

  return { stage };
}
