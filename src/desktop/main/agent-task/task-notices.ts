import type { AgentTaskV1 } from "../../../agent-task/task-types.js";
import { hostText } from "../host-language.js";
import { noticesHidden } from "../notice-privacy.js";
import type { ShowSystemNotice } from "../system-notices.js";

const WAITS: Partial<Record<NonNullable<AgentTaskV1["waiting"]>["reason"], string>> = {
  approval: "有一步要你确认",
  takeover: "有一步要你来做",
  answer: "有个问题要你回答",
};
const ENDINGS: Partial<Record<AgentTaskV1["status"], string>> = {
  completed: "后台任务完成了",
  partially_completed: "后台任务结束了，有一部分没做完",
  failed: "后台任务没有做完",
};
const MAX_GOAL = 120;

/**
 * Tells the user outside the window that a task waits for them or has ended. The task reports
 * the same state more than once; each wait and each end is told a single time.
 */
export class TaskNotices {
  readonly #told = new Map<string, string>();

  public constructor(
    private readonly show: ShowSystemNotice,
    /** A wait is answered in the chat of the task; an end is read on the page of the task. */
    private readonly open: (target: "conversation" | "task", id: string) => void,
  ) {}

  public taskChanged(task: AgentTaskV1): void {
    const waits = task.status === "waiting" ? WAITS[task.waiting?.reason ?? "timer"] : undefined;
    const title = waits ?? ENDINGS[task.status];
    if (!title) return;
    // A wait is saved with a checkpoint of its own; handing the task back unrun keeps it.
    const moment = `${title}:${waits ? task.latestCheckpointId ?? task.updatedAt : task.terminalAt ?? task.updatedAt}`;
    if (this.#told.get(task.id) === moment) return;
    this.#told.set(task.id, moment);
    const goal = task.goal.replace(/\s+/gu, " ").trim();
    this.show(
      // The goal often names the company.
      { title: hostText(title), body: noticesHidden() ? "" : goal.length > MAX_GOAL ? `${goal.slice(0, MAX_GOAL)}…` : goal },
      () => waits ? this.open("conversation", task.conversationId) : this.open("task", task.id),
    );
  }
}
