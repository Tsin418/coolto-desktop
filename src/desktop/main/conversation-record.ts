import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { safeStorage } from "electron";

import type {
  ApprovalResultArtifact,
  ChatMessage,
  ConversationDetail,
  ConversationRunTerminal,
  ConversationSummary,
  JdArtifactData,
  MessageAttachment,
} from "../shared/types.js";
import type { ResumeDraftArtifactReference } from "../../resume/draft/types.js";
import type { ExperienceImportResultArtifact } from "../../import/result-artifact.js";
import type { JdProposal } from "../../jd/types.js";
import type { MatchReportEntry } from "../../match/report-store.js";
import { artifactAnchorId, savedAnchorId } from "./conversation-artifact-anchor.js";
import { approvalResultAnchorId } from "./conversation-artifact-approval-result.js";
import { matchReportArtifact } from "./conversation-artifact-match-report.js";
import { conversationTranscript } from "./conversation-history.js";
import {
  firstMessageTitle,
  presentConversationTitle,
  projectConversationMessages,
} from "./conversation-presentation.js";
import { UNTITLED_CONVERSATION } from "./conversation-title.js";

export interface StoredMessageAttachment extends MessageAttachment {
  /** 绑定用户消息的 AgentMessage.timestamp（消息没有稳定 id）。 */
  messageTimestamp: number;
}

export interface StoredConversation {
  version: 1 | 2 | 3 | 4;
  id: string;
  ownerId: string;
  title: string;
  /** The name the app gave, which it may still change while the title is it. */
  appTitle?: string;
  /** The newest request the chat was named for, so that it is named for each only once. */
  askedTitle?: string;
  createdAt: string;
  updatedAt: string;
  /** The model context a run resumes from; compaction may have shortened it. */
  agentMessages: AgentMessage[];
  /** Older messages compaction removed from the model context; still shown to the user. */
  archivedMessages?: AgentMessage[];
  activeResumeArtifactId?: string;
  resumeArtifacts?: ResumeDraftArtifactReference[];
  /** When each resume card entered this conversation (the draft itself may be older). */
  resumeArtifactAddedAt?: Record<string, string>;
  experienceImportArtifacts?: ExperienceImportResultArtifact[];
  matchReports?: MatchReportEntry[];
  /** Cards of the jobs saved from this conversation. */
  jdArtifacts?: JdArtifactData[];
  /** Jobs the user has not decided on, the one on the card first. */
  undecidedJobs?: JdProposal[];
  /** What became of the cards the user accepted. */
  approvalResults?: ApprovalResultArtifact[];
  /** When the user last accepted a card, written before it is carried out. */
  acceptedCardAt?: string;
  messageAttachments?: StoredMessageAttachment[];
  /** assistant 消息完成时间：key = 消息 timestamp，value = 结束时间 ISO。 */
  assistantTimings?: Record<string, string>;
  lastRun?: ConversationRunTerminal;
}

export function encryptConversation(value: string): Buffer {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("系统安全存储不可用，拒绝明文保存本地对话");
  }
  return safeStorage.encryptString(value);
}

export function decryptConversation(value: Buffer): string {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("系统安全存储不可用，无法读取本地对话");
  }
  return safeStorage.decryptString(value);
}

export function conversationSummary(
  record: StoredConversation,
): ConversationSummary {
  return summaryWithMessages(record, visibleMessages(record));
}

export function conversationDetail(
  record: StoredConversation,
): ConversationDetail {
  const messages = visibleMessages(record);
  return {
    ...summaryWithMessages(record, messages),
    ...(record.undecidedJobs?.length ? { hasUndecidedJobs: true } : {}),
    messages,
    resumeArtifacts: (record.resumeArtifacts ?? []).map((artifact) => {
      const addedAt = record.resumeArtifactAddedAt?.[artifact.artifactId];
      return withAnchor(artifact, addedAt
        ? artifactAnchorId(messages, addedAt)
        : savedAnchorId(messages, artifact) ?? artifactAnchorId(messages, artifact.createdAt));
    }),
    experienceImportArtifacts: (record.experienceImportArtifacts ?? []).map((artifact) =>
      withAnchor(artifact, artifactAnchorId(messages, artifact.createdAt))),
    matchReports: (record.matchReports ?? []).map((entry) =>
      withAnchor(matchReportArtifact(entry), artifactAnchorId(messages, entry.report.meta.generatedAt))),
    jdArtifacts: (record.jdArtifacts ?? []).map((artifact) =>
      withAnchor(artifact, artifactAnchorId(messages, artifact.createdAt))),
    approvalResults: (record.approvalResults ?? []).map((result) =>
      withAnchor(result, approvalResultAnchorId(messages, result.createdAt))),
    ...(typeof record.acceptedCardAt === "string" ? { acceptedCardAt: record.acceptedCardAt } : {}),
  };
}

function visibleMessages(record: StoredConversation): ChatMessage[] {
  return projectConversationMessages(
    conversationTranscript(record), record.messageAttachments, record.assistantTimings,
  );
}

function summaryWithMessages(
  record: StoredConversation,
  messages: ChatMessage[],
): ConversationSummary {
  return {
    id: record.id,
    title: presentConversationTitle(record.title, conversationTranscript(record)),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ...(record.activeResumeArtifactId
      ? { activeResumeArtifactId: record.activeResumeArtifactId }
      : {}),
    messageCount: messages.length,
    ...(record.lastRun ? { lastRun: structuredClone(record.lastRun) } : {}),
  };
}

function withAnchor<T extends { anchorMessageId?: string }>(
  artifact: T,
  anchorMessageId: string | undefined,
): T {
  const { anchorMessageId: _saved, ...rest } = structuredClone(artifact);
  return { ...rest, ...(anchorMessageId ? { anchorMessageId } : {}) } as T;
}

export function deriveConversationTitle(record: StoredConversation): string {
  return firstMessageTitle(conversationTranscript(record)) || UNTITLED_CONVERSATION;
}

export function assertConversationId(value: string): void {
  if (!/^[0-9a-f-]{36}$/i.test(value)) {
    throw new Error("无效的对话 ID");
  }
}

export function isStoredConversation(
  value: unknown,
): value is StoredConversation {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<StoredConversation>;
  return (
    (candidate.version === 1 ||
      candidate.version === 2 ||
      candidate.version === 3 ||
      candidate.version === 4) &&
    typeof candidate.id === "string" &&
    typeof candidate.ownerId === "string" &&
    typeof candidate.title === "string" &&
    typeof candidate.createdAt === "string" &&
    typeof candidate.updatedAt === "string" &&
    Array.isArray(candidate.agentMessages) &&
    (candidate.archivedMessages === undefined ||
      Array.isArray(candidate.archivedMessages)) &&
    (candidate.activeResumeArtifactId === undefined ||
      typeof candidate.activeResumeArtifactId === "string") &&
    (candidate.resumeArtifacts === undefined ||
      Array.isArray(candidate.resumeArtifacts)) &&
    (candidate.experienceImportArtifacts === undefined ||
      Array.isArray(candidate.experienceImportArtifacts)) &&
    (candidate.matchReports === undefined || Array.isArray(candidate.matchReports)) &&
    (candidate.jdArtifacts === undefined || Array.isArray(candidate.jdArtifacts)) &&
    (candidate.undecidedJobs === undefined || Array.isArray(candidate.undecidedJobs)) &&
    (candidate.approvalResults === undefined || Array.isArray(candidate.approvalResults)) &&
    (candidate.messageAttachments === undefined ||
      candidate.messageAttachments.every(isStoredMessageAttachment)) &&
    (candidate.assistantTimings === undefined ||
      (typeof candidate.assistantTimings === "object" &&
        Object.values(candidate.assistantTimings).every(
          (value) => typeof value === "string",
        ))) &&
    (candidate.lastRun === undefined || isConversationRunTerminal(candidate.lastRun))
  );
}

function isConversationRunTerminal(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const terminal = value as Partial<ConversationRunTerminal>;
  return (
    ["completed", "ready_for_approval", "usable", "failed", "cancelled", "stopped", "needs_user_decision"].includes(
      terminal.status ?? "",
    ) &&
    (terminal.message === null || typeof terminal.message === "string") &&
    (terminal.artifactId === null || typeof terminal.artifactId === "string") &&
    typeof terminal.canContinue === "boolean" &&
    typeof terminal.updatedAt === "string"
  );
}

function isStoredMessageAttachment(
  value: unknown,
): value is StoredMessageAttachment {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<StoredMessageAttachment>;
  return (
    typeof candidate.messageTimestamp === "number" &&
    typeof candidate.fileId === "string" &&
    typeof candidate.filename === "string" &&
    typeof candidate.sizeBytes === "number" &&
    (candidate.type === "pdf" ||
      candidate.type === "docx" ||
      candidate.type === "text" ||
      candidate.type === "markdown") &&
    typeof candidate.status === "string"
  );
}

export function isMissingConversationFile(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error as NodeJS.ErrnoException).code === "ENOENT"
  );
}
