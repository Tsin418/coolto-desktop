/** Opens the fill window for the job of the panel and keeps it on what is chosen there. */
import { watch, type Ref } from "vue";

import type { FillPadJobInput } from "@desktop/types";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { desktopApi } from "../lib/desktop-api";
import type { ApplyJob } from "./use-apply-job";
import type { ApplyText } from "./use-apply-text";

export function useFillPadLink(panel: ApplyJob, text: ApplyText, error: Ref<string>): () => Promise<void> {
  const { job, ready, resume, way } = panel;
  const current = (): FillPadJobInput | undefined => job.value && ready.value ? {
    jdId: job.value.id, way: way.value, ...(resume.value ? { resume: { ...resume.value.choice } } : {}),
  } : undefined;
  watch(() => JSON.stringify(current()), () => {
    const now = current();
    // A window that could not be told reads the saved choice itself.
    if (now) void desktopApi.fillPad.follow(now).catch(() => undefined);
  }, { immediate: true });

  return async () => {
    try {
      await text.flush();
      await panel.saveReferral();
      await desktopApi.fillPad.open(current());
    } catch (cause) { error.value = desktopErrorMessage(cause); }
  };
}
