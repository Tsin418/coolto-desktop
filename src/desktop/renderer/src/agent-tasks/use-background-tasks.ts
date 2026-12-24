import { onBeforeUnmount, onMounted, shallowRef } from "vue";

import type { DesktopApi } from "@desktop/types";
import { backgroundTaskState, type BackgroundTaskState } from "./background-task-state";

const EVERY_MS = 5_000;

/** Tasks go on while the app is used for something else; nothing tells the page when one stops for the user. */
export function useBackgroundTasks(api: Pick<DesktopApi, "agentTasks">) {
  const state = shallowRef<BackgroundTaskState>();
  let timer: ReturnType<typeof setInterval> | undefined;

  async function refresh(): Promise<void> {
    if (document.visibilityState === "hidden" && state.value) return;
    const tasks = await api.agentTasks.list().catch(() => undefined);
    // One failed read says nothing about the tasks.
    if (tasks) state.value = backgroundTaskState(tasks);
  }

  onMounted(() => {
    void refresh();
    timer = setInterval(() => void refresh(), EVERY_MS);
  });
  onBeforeUnmount(() => clearInterval(timer));

  return { refresh, state };
}
