import type { AgentMessage } from "@earendil-works/pi-agent-core";

import type { ConversationDetail, MatchReportArtifactData } from "../shared/types.js";

const TAG = "outdated_match_reports";
const REASONS: Record<NonNullable<MatchReportArtifactData["expiredReason"]> | "unknown", string> = {
  jd_changed: "the job was changed after the report",
  jd_deleted: "the job was deleted",
  experience_changed: "an experience used in it was changed, archived or deleted after the report",
  unknown: "the job or an experience was changed after the report",
};

/**
 * Tells the Agent which reports of this chat it must not quote any more, at the end of the
 * next message the user sends. The transcript remembers what was told: each report is
 * mentioned once, and again only when compaction dropped that message.
 */
export async function outdatedMatchReportNotice(
  conversations: { get(conversationId: string): Promise<Pick<ConversationDetail, "matchReports">> },
  conversationId: string,
  transcript: readonly AgentMessage[],
): Promise<string> {
  // A chat that cannot be read right now must not stop the user's message.
  const reports = await conversations.get(conversationId)
    .then((detail) => detail.matchReports ?? [], () => []);
  const latest = new Map(reports.map((report) => [report.jdId, report]));
  const told = JSON.stringify(transcript.filter((message) =>
    message.role === "user" && JSON.stringify(message.content).includes(`<${TAG}>`)));
  const outdated = [...latest.values()]
    .filter((report) => report.expired && !told.includes(report.reportId));
  if (outdated.length === 0) return "";
  return [
    "", "",
    `<${TAG}>`,
    ...outdated.map((report) =>
      `- report_id: ${report.reportId}; jd_id: ${report.jdId}; job: ${plain(report.jdTitle)}` +
      `${report.jdCompany ? ` (${plain(report.jdCompany)})` : ""}; reason: ${REASONS[report.expiredReason ?? "unknown"]}`),
    "The scores and conclusions of these reports no longer hold. Do not quote them and do not base a resume on them.",
    "If the message is about one of these jobs, a match or a resume for it, say briefly that the report is out of date and why, and offer a new match analysis. Call prepare_match_analysis again only when the user asks for it or agrees; a deleted job cannot be matched again.",
    "Otherwise answer the message and do not mention these reports. Never show IDs.",
    `</${TAG}>`,
  ].join("\n");
}

/** A job title comes from a web page or a file: it must stay one line and cannot close the block. */
function plain(value: string): string {
  return value.replace(/[<>\s]+/gu, " ").trim();
}
