import { onMounted, ref } from "vue";

import type { JobRepositorySnapshot } from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";
import { ipcErrorText } from "../app/ipc-error-text";
import { useTrackerLiveRefresh } from "../tracker/use-tracker-live-refresh";

export function useJobRepository() {
  const snapshot = ref<JobRepositorySnapshot>({
    jds: [], resumes: [], deliveryResumeFiles: [],
  });
  const loading = ref(false);
  const error = ref<string>();

  async function load(): Promise<void> {
    loading.value = true;
    error.value = undefined;
    try {
      snapshot.value = await desktopApi.jobAssets.get();
    } catch (cause) {
      error.value = ipcErrorText(cause, "我的岗位加载失败");
    } finally {
      loading.value = false;
    }
  }

  /** The assistant, a task or a site may add something while the list is open. */
  async function refresh(): Promise<void> {
    const latest = await desktopApi.jobAssets.get().catch(() => undefined);
    if (latest) snapshot.value = latest;
  }

  onMounted(load);
  useTrackerLiveRefresh(refresh);
  return { snapshot, loading, error, load };
}
