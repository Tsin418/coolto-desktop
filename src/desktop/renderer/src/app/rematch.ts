import type { MatchReportArtifactData } from "@desktop/types";
import { askAboutJob } from "../chat/job-steps";
import type { AppShell } from "./use-app-shell";

/** Asks for a new report on the same job, in the chat the old report belongs to. */
export function rematch(
  shell: Pick<AppShell, "send">,
  { jdId, jdTitle: title }: MatchReportArtifactData,
): void {
  askAboutJob(shell, "match", { jdId, title });
}
