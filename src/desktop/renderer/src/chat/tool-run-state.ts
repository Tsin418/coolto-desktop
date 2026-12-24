export interface ToolRun {
  callId: string;
  name: string;
  label?: string;
  status: "running" | "completed" | "error";
  error?: string;
  progressLabel?: string;
}

/** The line that says a chat waits for another one. */
export const WAITING_RUN = "waiting-for-other-chat";

export interface ToolCompletion {
  callId: string;
  isError: boolean;
  error?: string;
  progressLabel?: string;
}

/** A run that failed ends its open step too, or the line would turn forever. */
export function endOpenToolRuns(runs: ToolRun[]): void {
  for (const run of runs) if (run.status === "running") run.status = "error";
}

export function completeToolRun(
  runs: ToolRun[],
  event: ToolCompletion,
): void {
  const run = runs.find((candidate) => candidate.callId === event.callId);
  if (!run) return;
  run.status = event.isError ? "error" : "completed";
  if (event.error) run.error = event.error;
  else delete run.error;
  if (event.progressLabel) run.progressLabel = event.progressLabel;
}
