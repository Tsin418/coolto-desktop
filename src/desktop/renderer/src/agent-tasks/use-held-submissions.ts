import { onBeforeUnmount, onMounted, shallowReadonly, shallowRef } from "vue";

import type { DesktopApi, HeldSubmissionDecision, HeldSubmissionView } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";

/** Submissions the app could not verify: the user says what happened on the site. */
export function useHeldSubmissions(api: DesktopApi) {
  const items = shallowRef<HeldSubmissionView[]>([]);
  const busyId = shallowRef<string>();
  const error = shallowRef<string>();
  const recorded = shallowRef<string>();
  let timer: ReturnType<typeof setInterval> | undefined;

  /** A read failure is the task list's to report; the entries on screen stay. */
  async function load(): Promise<void> {
    items.value = await api.agentTasks.heldSubmissions().catch(() => items.value);
  }

  async function resolve(id: string, decision: HeldSubmissionDecision): Promise<void> {
    if (busyId.value) return;
    const item = items.value.find((value) => value.id === id);
    busyId.value = id;
    error.value = undefined;
    recorded.value = undefined;
    try {
      await api.agentTasks.resolveSubmission(id, decision);
      if (decision === "submitted" && item) recorded.value = `${item.company} · ${item.role}`;
    } catch (cause) {
      error.value = ipcErrorText(cause, "没有保存你的选择，请重试");
    } finally {
      busyId.value = undefined;
    }
    await load();
  }

  onMounted(() => {
    void load();
    timer = setInterval(() => { if (!busyId.value) void load(); }, 3_000);
  });
  onBeforeUnmount(() => { if (timer) clearInterval(timer); });

  return {
    items: shallowReadonly(items), busyId: shallowReadonly(busyId),
    error: shallowReadonly(error), recorded: shallowReadonly(recorded), load, resolve,
  };
}
