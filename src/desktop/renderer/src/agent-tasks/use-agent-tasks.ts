import { computed, onBeforeUnmount, onMounted, shallowReadonly, shallowRef } from "vue";

import type { AgentTaskDetailView, AgentTaskView, DesktopApi } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { openPresentedBrowser } from "../browser/open-presented-browser";

type TaskAction = "start" | "resume" | "pause" | "cancel";
/** Polls per list refresh: scheduled loops start and end while the page is open. */
const LIST_EVERY = 3;

export function useAgentTasks(
  api: DesktopApi,
  initialTaskId: () => string | undefined = () => undefined,
) {
  const tasks = shallowRef<AgentTaskView[]>([]);
  const detail = shallowRef<AgentTaskDetailView>();
  const selectedId = shallowRef<string>();
  const loading = shallowRef(false);
  const busy = shallowRef<TaskAction | "delete">();
  const error = shallowRef<string>();
  /** The list itself could not be read, so there is nothing else to show. */
  const unavailable = shallowRef(false);
  let refreshTimer: ReturnType<typeof setInterval> | undefined;
  let detailRequest = 0;
  let polls = 0;

  const selected = computed(() => detail.value?.task);

  async function load(): Promise<void> {
    loading.value = true;
    error.value = undefined;
    try {
      tasks.value = await api.agentTasks.list();
      unavailable.value = false;
      // The focus request only picks the first task; Refresh keeps the user's pick.
      const wanted = selectedId.value ?? initialTaskId();
      const target = tasks.value.some((task) => task.id === wanted) ? wanted : tasks.value[0]?.id;
      if (target) await select(target);
      else clearSelection();
    } catch (cause) {
      unavailable.value = true;
      error.value = ipcErrorText(cause, "没能读取后台任务");
    } finally {
      loading.value = false;
    }
  }

  async function select(taskId: string): Promise<void> {
    if (selectedId.value !== taskId) error.value = undefined;
    selectedId.value = taskId;
    await refresh(taskId);
  }

  function clearSelection(): void {
    detailRequest += 1;
    selectedId.value = undefined;
    detail.value = undefined;
  }

  /** Re-reads a task; an answer only lands if it is still the newest read of the selection. */
  async function refresh(taskId: string): Promise<void> {
    if (selectedId.value !== taskId) return;
    const request = ++detailRequest;
    try {
      const next = await api.agentTasks.get(taskId);
      if (request === detailRequest && selectedId.value === taskId) detail.value = next;
    } catch (cause) {
      if (request === detailRequest && selectedId.value === taskId) {
        error.value = ipcErrorText(cause, "没能读取这个任务");
      }
    }
  }

  async function act(action: TaskAction): Promise<void> {
    const taskId = selectedId.value;
    if (!taskId || busy.value) return;
    busy.value = action;
    error.value = undefined;
    let holding = true;
    const release = () => { if (holding) { holding = false; busy.value = undefined; } };
    try {
      const operation = api.agentTasks[action](taskId);
      if (action === "start" || action === "resume") {
        // The call lasts as long as the run. Once it runs, the user must be able to stop it.
        void followStart(taskId, operation).then(release);
      }
      const next = await operation;
      if (selectedId.value === taskId) {
        detailRequest += 1;
        detail.value = next;
      }
      tasks.value = await api.agentTasks.list();
    } catch (cause) {
      if (selectedId.value === taskId) {
        error.value = ipcErrorText(cause, "没有成功，请再试一次");
      }
      await refresh(taskId);
    } finally {
      release();
    }
  }

  /** Resolves when the task is seen running or its call ended, whichever comes first. */
  async function followStart(taskId: string, operation: Promise<unknown>): Promise<void> {
    const ended = operation.then(() => true, () => true);
    while (selectedId.value === taskId) {
      const pause = new Promise<false>((resolve) => setTimeout(() => resolve(false), 50));
      if (await Promise.race([ended, pause])) return;
      await refresh(taskId);
      if (detail.value?.task.id === taskId && detail.value.task.status === "running") break;
    }
    tasks.value = await api.agentTasks.list().catch(() => tasks.value);
  }

  async function remove(): Promise<void> {
    const taskId = selectedId.value;
    if (!taskId || busy.value) return;
    busy.value = "delete";
    error.value = undefined;
    try {
      await api.agentTasks.delete(taskId);
      if (selectedId.value === taskId) clearSelection();
      await load();
    } catch (cause) {
      error.value = ipcErrorText(cause, "删除任务失败，请重试");
    } finally {
      busy.value = undefined;
    }
  }

  async function startOver(): Promise<void> {
    try {
      await api.agentTasks.startOver();
      await load();
    } catch (cause) {
      error.value = ipcErrorText(cause, "操作未完成，请稍后重试");
    }
  }

  async function openBrowser(url?: string, tabId?: string): Promise<void> {
    await openPresentedBrowser(api, { ...(url ? { url } : {}), ...(tabId ? { tabId } : {}) });
  }

  async function poll(): Promise<void> {
    const shown = detail.value?.task;
    if (shown && ["queued", "running"].includes(shown.status) && shown.id === selectedId.value) await refresh(shown.id);
    polls += 1;
    const now = detail.value?.task;
    const changed = shown !== undefined && now?.id === shown.id && now.status !== shown.status;
    if (!changed && polls % LIST_EVERY !== 0 || loading.value || unavailable.value) return;
    const listed = await api.agentTasks.list().catch(() => undefined);
    if (!listed) return;
    tasks.value = listed;
    const current = listed.find((task) => task.id === selectedId.value);
    if (current && current.updatedAt !== detail.value?.task.updatedAt) void refresh(current.id);
    if (!selectedId.value && listed[0]) void select(listed[0].id);
  }

  onMounted(() => {
    void load();
    refreshTimer = setInterval(() => void poll(), 1_000);
  });
  onBeforeUnmount(() => {
    if (refreshTimer) clearInterval(refreshTimer);
  });

  return {
    tasks: shallowReadonly(tasks), detail: shallowReadonly(detail),
    selectedId: shallowReadonly(selectedId), selected,
    loading: shallowReadonly(loading), busy: shallowReadonly(busy),
    error: shallowReadonly(error), unavailable: shallowReadonly(unavailable),
    load, select, act, remove, startOver, openBrowser,
    refreshSelected: async () => { if (selectedId.value) await refresh(selectedId.value); },
  };
}
