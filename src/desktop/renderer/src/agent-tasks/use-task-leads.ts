import { shallowReadonly, shallowRef } from "vue";

import type { DesktopApi, SavedLeadView } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";

const SAVED_TEXT: Record<SavedLeadView["outcome"], string | undefined> = {
  saved: "已存到你的岗位里",
  saved_similar: "已存到你的岗位里。那里还有一个同公司同名的岗位，看看是不是同一个。",
  already_saved: "你的岗位里已经有它了",
};

/** What the user does with the jobs a task found. Every choice is saved by the main process. */
export function useTaskLeads(api: DesktopApi, options: {
  taskId(): string;
  changed(): Promise<void>;
}) {
  const busyId = shallowRef<string>();
  const error = shallowRef<string>();
  const notice = shallowRef<string>();

  async function run<T>(leadId: string, work: (taskId: string) => Promise<T>): Promise<T | undefined> {
    if (busyId.value) return undefined;
    busyId.value = leadId;
    error.value = undefined;
    notice.value = undefined;
    const taskId = options.taskId();
    // The user may open another task meanwhile: nothing about this one belongs there.
    const left = () => options.taskId() !== taskId;
    try {
      const result = await work(taskId);
      await options.changed();
      return left() ? undefined : result;
    } catch (cause) {
      if (!left()) error.value = ipcErrorText(cause, "没有保存成功，请再试一次");
      return undefined;
    } finally {
      busyId.value = undefined;
    }
  }

  async function save(leadId: string): Promise<string | undefined> {
    const saved = await run(leadId, (taskId) => api.agentTasks.saveLead(taskId, leadId));
    if (saved) notice.value = SAVED_TEXT[saved.outcome];
    return saved?.jdId;
  }

  const dismiss = (leadId: string, dismissed: boolean): Promise<void> =>
    run(leadId, (taskId) => api.agentTasks.dismissLead(taskId, leadId, dismissed));

  function clear(): void {
    error.value = undefined;
    notice.value = undefined;
  }

  return {
    busyId: shallowReadonly(busyId), error: shallowReadonly(error), notice: shallowReadonly(notice),
    save, dismiss, clear,
  };
}
