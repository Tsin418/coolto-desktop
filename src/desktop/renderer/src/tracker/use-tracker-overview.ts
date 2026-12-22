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
      error.value = ipcErrorText(cause, "读取投递日程失败");
    }
  }
  /** What a deleted application takes with it. */
  function countsOf(applicationId: string) {
    const count = (items: ReadonlyArray<{ applicationId: string }>) =>
      items.filter((item) => item.applicationId === applicationId).length;
    const { interviews, notes, reminders } = snapshot.value;
    return { interviews: count(interviews), notes: count(notes), reminders: count(reminders) };
  }
  return { countsOf, error, load, snapshot };
}
