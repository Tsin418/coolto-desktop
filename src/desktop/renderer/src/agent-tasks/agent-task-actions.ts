import type { AgentTaskDetailView } from "@desktop/types";

const FINISHED = ["completed", "partially_completed", "failed", "canceled", "expired"];

/** Which buttons do something for a task as it is now; the rest are not shown. */
export function agentTaskActions(detail: Pick<AgentTaskDetailView, "task" | "grant">, now: number) {
  const { status } = detail.task;
  const grant = detail.grant;
  const usable = Boolean(grant && !grant.revokedAt && Date.parse(grant.expiresAt) > now);
  const finished = FINISHED.includes(status);
  return {
    start: status === "queued" && usable,
    resume: ["waiting", "paused"].includes(status) && usable,
    pause: status === "running",
    /** A new task with the same scope, confirmed again: nothing else can revive this one. */
    retry: Boolean(grant) && status !== "running" && (finished || !usable),
    stop: !finished,
    revoke: usable && !finished,
  };
}
