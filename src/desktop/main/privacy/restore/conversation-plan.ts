import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { sanitizeAgentMessagesForPersistence } from "../../../../agent/persistence-policy.js";
import {
  boundedText, fileRecordId, isPlainRecord, plainList, plainRecord, timestampText, type PlainRecord,
} from "../../../../privacy/restore-data.js";
import {
  conversationDetail, isStoredConversation, type StoredConversation,
} from "../../conversation-record.js";
import { readUndecidedJobs } from "../../../../jd/undecided-jobs.js";
import { ConversationRecords } from "../conversation-records.js";
import { restoredApprovalResults, restoredJdCards } from "./conversation-cards.js";
import { RestoreSelection, type RestorePart } from "./restore-plan.js";

const ROLES = new Set(["user", "assistant", "toolResult", "compactionSummary", "branchSummary", "custom"]);
const PARTS = new Set(["text", "thinking", "toolCall", "image"]);
type RebuiltField = "version" | "id" | "ownerId" | "title" | "createdAt" | "updatedAt" | "agentMessages" | "archivedMessages";
/** Every other field of a conversation; the compiler asks for one that is added later. */
const CARRIED: Record<Exclude<keyof StoredConversation, RebuiltField>, (value: unknown) => unknown> = {
  activeResumeArtifactId: same, resumeArtifacts: same, resumeArtifactAddedAt: same,
  experienceImportArtifacts: same, matchReports: same, messageAttachments: same, assistantTimings: same,
  lastRun: same, undecidedJobs: readUndecidedJobs, jdArtifacts: restoredJdCards, approvalResults: restoredApprovalResults,
  acceptedCardAt: same, appTitle: same, askedTitle: same,
};

/** Conversations with what the Agent remembers of them, their cards and match reports. */
export const planConversationRestore: RestorePart = async (input) => {
  const records = new ConversationRecords(input.targets.apiBaseUrl, input.targets.ownerId);
  const present = await records.keptIds();
  const selection = new RestoreSelection<StoredConversation>("conversation");
  for (const value of input.content.conversations) {
    selection.add(
      () => readConversation(plainRecord(value, "对话"), input.targets.ownerId),
      ({ id }) => present.has(id),
    );
  }
  return {
    counts: [selection.count()],
    write: async () => {
      const drafts = new Set((await input.targets.drafts.list()).map((draft) => draft.artifactId));
      for (const record of selection.added) {
        // A conversation cannot continue on a draft that is not here.
        if (record.activeResumeArtifactId && !drafts.has(record.activeResumeArtifactId)) {
          delete record.activeResumeArtifactId;
        }
        await records.add(record);
      }
    },
  };
};

function readConversation(value: PlainRecord, ownerId: string): StoredConversation {
  const source = isPlainRecord(value.record) ? value.record : rebuiltRecord(value);
  const record: PlainRecord = {
    version: source.version, id: fileRecordId(source.id), ownerId,
    title: boundedText(source.title, "对话标题", 2_000),
    createdAt: timestampText(source.createdAt), updatedAt: timestampText(source.updatedAt),
    agentMessages: messages(source.agentMessages),
    ...(source.archivedMessages ? { archivedMessages: messages(source.archivedMessages) } : {}),
  };
  for (const [key, read] of Object.entries(CARRIED)) {
    if (source[key] !== undefined && source[key] !== null) record[key] = read(source[key]);
  }
  if (!isStoredConversation(record)) throw new Error("对话格式无效");
  // The chat page opens it through this projection.
  conversationDetail(record);
  return record;
}

function same(value: unknown): unknown {
  return value;
}

function messages(value: unknown): AgentMessage[] {
  if (!Array.isArray(value)) throw new Error("对话消息无效");
  for (const item of value) {
    const message = plainRecord(item, "对话消息");
    if (!ROLES.has(String(message.role)) || typeof message.timestamp !== "number" ||
      !Number.isFinite(new Date(message.timestamp).getTime())) throw new Error("对话消息无效");
    if (typeof message.content === "string" || (message.content === undefined && String(message.role).endsWith("Summary"))) continue;
    if (!Array.isArray(message.content) || message.content.some((part) => !isMessagePart(part))) {
      throw new Error("对话消息无效");
    }
  }
  return sanitizeAgentMessagesForPersistence(value as AgentMessage[]);
}

function isMessagePart(part: unknown): boolean {
  if (!isPlainRecord(part) || !PARTS.has(String(part.type))) return false;
  if (part.type === "text") return typeof part.text === "string";
  if (part.type !== "toolCall") return true;
  return typeof part.id === "string" && typeof part.name === "string" && isPlainRecord(part.arguments);
}

/** Exports made before the record was part of them: the readable messages are all there is. */
function rebuiltRecord(value: PlainRecord): PlainRecord {
  const agentMessages = plainList(value.messages).map((item) => {
    const message = plainRecord(item, "对话消息");
    const content = [{ type: "text", text: boundedText(message.content, "对话消息", 1_000_000, false) }];
    const timestamp = Date.parse(timestampText(message.createdAt));
    return message.role === "assistant"
      ? { role: "assistant", content, timestamp, api: "openai-completions", provider: "restored",
        model: "restored", usage: NO_USAGE, stopReason: "stop" }
      : { role: "user", content, timestamp };
  });
  return {
    version: 4, id: value.id, title: value.title, createdAt: value.createdAt, updatedAt: value.updatedAt,
    agentMessages, activeResumeArtifactId: value.activeResumeArtifactId,
    resumeArtifacts: value.resumeArtifacts, experienceImportArtifacts: value.experienceImportArtifacts,
    lastRun: value.lastRun,
  };
}

const NO_USAGE = {
  input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};
