import { ref, shallowRef } from "vue";

import { ipcErrorText } from "../app/ipc-error-text";
import { desktopApi } from "../lib/desktop-api";

/** Interviews without the automatic reminders; every list on screen shows the same switch. */
const muted = shallowRef<ReadonlySet<string>>(new Set());
let reading: Promise<void> | undefined;

function read(): Promise<void> {
  reading ??= (async () => {
    // When it cannot be read the switches stay as they are; pressing one still says why it failed.
    try { muted.value = new Set(await desktopApi.tracker.mutedInterviews()); } catch { /* kept */ }
    reading = undefined;
  })();
  return reading;
}

export function useInterviewReminderSwitch() {
  const saving = ref(false);
  const failure = ref<string>();
  void read();

  async function toggle(interviewId: string): Promise<void> {
    const off = !muted.value.has(interviewId);
    saving.value = true;
    failure.value = undefined;
    try {
      await desktopApi.tracker.muteInterview({ interviewId, muted: off });
      const next = new Set(muted.value);
      if (off) next.add(interviewId);
      else next.delete(interviewId);
      muted.value = next;
    } catch (cause: unknown) {
      failure.value = ipcErrorText(cause, "提醒开关没有保存，请重试");
    } finally {
      saving.value = false;
    }
  }

  return { muted, saving, failure, toggle };
}
