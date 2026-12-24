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
import { UNTITLED_CONVERSATION } from "./conversation-title.js";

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
  record.title = nameFor(record.title, conversationTranscript(record), asked)
    ?? (record.title === UNTITLED_CONVERSATION ? deriveConversationTitle(record) : record.title);
}

/** Names a chat the user typed into after the job it turned out to be about. */
function nameAfterJob(record: StoredConversation, company: string | null | undefined, role: string, doing: string): void {
  if (!company?.trim() || !role.trim()) return;
  const name = [company, role, hostText(doing)].map((part) => part.trim()).join(" · ");
  record.title = nameFor(record.title, conversationTranscript(record), name) ?? record.title;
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
  if (artifact.status === "saved") nameAfterJob(record, artifact.company, artifact.targetRole || artifact.title, "看岗位");
}

export function applyMatchReports(
  record: StoredConversation,
  reports: readonly MatchReportEntry[],
): void {
  touch(record);
  replaceMatchReports(record, reports);
  const latest = reports.at(-1);
  if (!latest) return;
  const { jdCompany, jdTitle } = matchReportArtifact(latest);
  nameAfterJob(record, jdCompany, jdTitle, "匹配经历");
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
