import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { sanitizeAgentMessagesForPersistence } from "../../agent/persistence-policy.js";
import { mergeExperienceImportResult, type ExperienceImportResultDetails } from "../../import/result-artifact.js";
import type { MatchReportEntry } from "../../match/report-store.js";
import type { ResumeDraftArtifactReference } from "../../resume/draft/types.js";
import type { JdArtifactData, MessageAttachment } from "../shared/types.js";
import { mergeMessageAttachments } from "./conversation-attachments.js";
import { matchReportArtifact } from "./conversation-artifact-match-report.js";
import { conversationTranscript, replaceConversationMessages } from "./conversation-history.js";
import { nameFor, requestedName } from "./conversation-presentation.js";
import { hostText } from "./host-language.js";
import { deriveConversationTitle, type StoredConversation } from "./conversation-record.js";
import { RENAMED_TITLE_LENGTH, singleLineTitle, truncateTitle, UNTITLED_CONVERSATION } from "./conversation-title.js";

/** In-place edits of one stored conversation; the store serializes and writes them. */
export function applyMessages(
  record: StoredConversation,
  messages: AgentMessage[],
  attachments: MessageAttachment[] = [],
  attachTimestamp?: number,
): void {
  touch(record);
  replaceConversationMessages(record, sanitizeAgentMessagesForPersistence(messages));
  record.messageAttachments = mergeMessageAttachments(
    record.messageAttachments ?? [], attachments, messages, attachTimestamp,
  );
  const asked = requestedName(messages);
  if (asked && asked !== record.askedTitle) {
    record.askedTitle = asked;
    name(record, asked, true);
  }
  if (record.title === UNTITLED_CONVERSATION) record.title = deriveConversationTitle(record);
}

/** `公司 · 岗位` of a name that also says what is being done, else "". */
function jobOf(title: string): string {
  const parts = title.split(" · ");
  return parts.length > 2 ? parts.slice(0, -1).join(" · ") : "";
}

/** Gives the chat a name, or with `newer` moves on the last part of one the app gave for the same job. */
function name(record: StoredConversation, wanted: string, newer: boolean): void {
  const given = nameFor(record.title, conversationTranscript(record), wanted)
    ?? (newer && record.title === record.appTitle && jobOf(wanted) !== "" && jobOf(wanted) === jobOf(record.title)
      ? truncateTitle(singleLineTitle(wanted), RENAMED_TITLE_LENGTH) : undefined);
  if (given) record.title = record.appTitle = given;
}

/** Names a chat the user typed into after the job it turned out to be about. */
function nameAfterJob(
  record: StoredConversation, company: string | null | undefined, role: string, doing: string, newer: boolean,
): void {
  if (!company?.trim() || !role.trim()) return;
  name(record, [company, role, hostText(doing)].map((part) => part.trim()).join(" · "), newer);
}

export function applyResumeArtifact(
  record: StoredConversation,
  artifact: ResumeDraftArtifactReference,
): void {
  touch(record);
  const artifacts = record.resumeArtifacts ?? [];
  const index = artifacts.findIndex(
    (candidate) => candidate.artifactId === artifact.artifactId,
  );
  const previous = artifacts[index];
  if (previous) {
    artifacts[index] = {
      ...structuredClone(artifact),
      ...(previous.anchorMessageId ? { anchorMessageId: previous.anchorMessageId } : {}),
    };
  } else {
    artifacts.push(structuredClone(artifact));
    record.resumeArtifactAddedAt = {
      ...record.resumeArtifactAddedAt, [artifact.artifactId]: record.updatedAt,
    };
    // Also when the resume was asked for in the user's own words.
    const job = jobOf(record.title);
    if (job) name(record, `${job} · ${hostText("写简历")}`, true);
  }
  record.resumeArtifacts = artifacts;
  record.activeResumeArtifactId = artifact.artifactId;
}

export function applyExperienceImportResult(
  record: StoredConversation,
  result: ExperienceImportResultDetails,
): void {
  touch(record);
  const artifacts = record.experienceImportArtifacts ?? [];
  const index = artifacts.findIndex(
    (artifact) => artifact.proposalId === result.proposalId,
  );
  const merged = mergeExperienceImportResult(artifacts[index], result);
  if (index >= 0) artifacts[index] = merged;
  else artifacts.push(merged);
  record.experienceImportArtifacts = artifacts;
}

export function applySavedJd(record: StoredConversation, artifact: JdArtifactData): void {
  touch(record);
  record.jdArtifacts = [
    ...(record.jdArtifacts ?? []).filter(({ proposalId }) => proposalId !== artifact.proposalId),
    structuredClone(artifact),
  ];
  if (artifact.status === "saved") nameAfterJob(record, artifact.company, artifact.targetRole || artifact.title, "看岗位", false);
}

export function applyMatchReports(
  record: StoredConversation,
  reports: readonly MatchReportEntry[],
): void {
  const latest = reports.at(-1);
  const fresh = !record.matchReports?.some(({ report }) => report.id === latest?.report.id);
  touch(record);
  replaceMatchReports(record, reports);
  if (!latest) return;
  const { jdCompany, jdTitle } = matchReportArtifact(latest);
  nameAfterJob(record, jdCompany, jdTitle, "匹配经历", fresh);
}

/** Not activity in the conversation, so it keeps its place in the list. */
export function applyExpiredMatchReports(
  record: StoredConversation,
  reports: readonly MatchReportEntry[],
): void {
  replaceMatchReports(record, reports);
}

function replaceMatchReports(
  record: StoredConversation,
  reports: readonly MatchReportEntry[],
): void {
  const saved = record.matchReports ?? [];
  for (const entry of reports) {
    const index = saved.findIndex(({ report }) => report.id === entry.report.id);
    if (index >= 0) saved[index] = structuredClone(entry);
    else saved.push(structuredClone(entry));
  }
  record.matchReports = saved;
}

function touch(record: StoredConversation): void {
  record.version = 4;
  record.updatedAt = new Date().toISOString();
}
