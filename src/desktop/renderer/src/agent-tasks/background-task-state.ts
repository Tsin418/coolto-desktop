import type { AgentTaskView } from "../../../shared/types.js";

export interface BackgroundTaskState {
  kind: "waiting" | "running";
  count: number;
  /** The task a click opens. */
  taskId: string;
}

const NEEDS_USER = new Set(["approval", "takeover", "answer"]);

function needsUser(task: AgentTaskView): boolean {
  return task.status === "awaiting_consent" ||
    (task.status === "waiting" && NEEDS_USER.has(task.waitingReason ?? ""));
}

/** What the sidebar says about tasks: only those that work now or wait for the user, the latter first. */
export function backgroundTaskState(tasks: readonly AgentTaskView[]): BackgroundTaskState | undefined {
  const waiting = tasks.filter(needsUser);
  const running = tasks.filter((task) => task.status === "running" || task.status === "queued");
  const [kind, listed] = waiting.length ? ["waiting", waiting] as const : ["running", running] as const;
  const first = listed[0];
  return first && { kind, count: listed.length, taskId: first.id };
}
