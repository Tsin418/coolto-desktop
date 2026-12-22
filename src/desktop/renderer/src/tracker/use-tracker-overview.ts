import { ref } from "vue";
import type { ApplicationTrackerDetail } from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";
import { useTrackerClock } from "./tracker-clock";
import { ipcErrorText } from "../app/ipc-error-text";

export function useTrackerOverview() {
  const snapshot = ref<ApplicationTrackerDetail>({
    statusEvents: [], interviews: [], notes: [], reminders: [],
  });
  const error = ref<string>();
  let loadVersion = 0;
  useTrackerClock();
  async function load(): Promise<void> {
    const version = ++loadVersion;
    try {
      const value = await desktopApi.tracker.overview();
      // A read that started before a delete must not bring the deleted items back.
      if (version !== loadVersion) return;
      snapshot.value = value;
      error.value = undefined;
    } catch (cause) {
      if (version !== loadVersion) return;
      error.value = ipcErrorText(cause, "读取 Tracker 日程失败");
    }
  }
  return { error, load, snapshot };
}
