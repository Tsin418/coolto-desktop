import { onBeforeUnmount, onMounted, ref } from "vue";

import type { AppUpdateState } from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";

/**
 * Mirrors the updater state of the main process. Mounting only reads that state: the
 * release page is asked when the user clicks "check", never at launch.
 */
export function useAppUpdates() {
  const updateState = ref<AppUpdateState>({
    phase: "idle", currentVersion: "", updateVersion: null, percent: null,
    message: null, errorStage: null, problem: null,
  });
  let unsubscribe: (() => void) | undefined;

  onMounted(async () => {
    unsubscribe = desktopApi.updates.onStateChange((next) => { updateState.value = next; });
    updateState.value = await desktopApi.updates.getState().catch(() => updateState.value);
  });
  onBeforeUnmount(() => unsubscribe?.());

  return {
    updateState,
    checkUpdate: () => void desktopApi.updates.check(),
    downloadUpdate: () => void desktopApi.updates.download(),
    installUpdate: () => void desktopApi.updates.install(),
  };
}
