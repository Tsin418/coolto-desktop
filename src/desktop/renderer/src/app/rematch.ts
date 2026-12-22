import type { MatchReportArtifactData } from "@desktop/types";
import { buildJdActionInstruction } from "../../../../job-assets/job-action-instruction";
import { translateSentences } from "../i18n/host-sentences";
import type { AppShell } from "./use-app-shell";

/** Asks for a new report on the same job, in the chat the old report belongs to. */
export function rematch(
  shell: Pick<AppShell, "send">,
  { jdId, jdTitle: title }: MatchReportArtifactData,
): void {
  void shell.send(
    translateSentences(buildJdActionInstruction("match", title)), undefined, { action: "match", jdId, title },
  );
}
