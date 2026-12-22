import type { ResumeDraftArtifactReference } from "../../../resume/draft/types.js";
import type { ResumeContactField } from "../../../resume/contracts/profile-contact.js";
import type { ExperienceImportResultArtifact } from "../../../import/result-artifact.js";
import type { DesktopApprovalDecision } from "./approvals.js";
import type { JdArtifactData, MatchReportArtifactData } from "./artifacts.js";

export type ChatRole = "user" | "assistant";

export interface DesktopUser {
  id: string;
  email: string;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
  /** assistant 消息完成时间（ISO），随聊天记录持久化。 */
  completedAt?: string;
  /** 该消息携带的附件引用（仅用户消息），重启后随聊天记录持久化。 */
  attachments?: MessageAttachment[];
}

export type MessageAttachmentStatus =
  | "pending"
  | "parsing"
  | "parsed"
  | "partial"
  | "saved"
  | "error";

export interface MessageAttachment {
  fileId: string;
  filename: string;
  type: "pdf" | "docx" | "text" | "markdown";
  sizeBytes: number;
  /** 运行时状态；持久化快照可能滞后于实时事件。 */
  status: MessageAttachmentStatus;
}

export type ConversationRunStatus =
  | "completed"
  | "ready_for_approval"
  | "failed"
  | "cancelled"
  | "stopped"
  | "needs_user_decision";

export interface ConversationRunTerminal {
  status: ConversationRunStatus;
  message: string | null;
  artifactId: string | null;
  canContinue: boolean;
  updatedAt: string;
  /** The run ended with a card waiting for the user. The card itself lives only as long as the app runs. */
  awaitingApproval?: true;
  /** A resume could not be started: these contact fields of the profile are empty. */
  missingContact?: ResumeContactField[];
}

/** What became of a card the user accepted. */
export interface ApprovalResultArtifact {
  requestId: string;
  /** Title of the card. */
  title: string;
  outcome: "done" | "failed";
  /** What was done, or why it was not. */
  text: string;
  createdAt: string;
  anchorMessageId?: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  lastRun?: ConversationRunTerminal;
  /** Local-only active editing context; not part of cloud Resume state. */
  activeResumeArtifactId?: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ChatMessage[];
  resumeArtifacts: ResumeDraftArtifactReference[];
  experienceImportArtifacts: ExperienceImportResultArtifact[];
  matchReports?: MatchReportArtifactData[];
  /** Jobs saved from this conversation; cards still waiting for the user are not stored. */
  jdArtifacts?: JdArtifactData[];
  approvalResults?: ApprovalResultArtifact[];
}

export interface DesktopAttachment {
  id: string;
  filename: string;
  type: "pdf" | "docx" | "text" | "markdown";
  sizeBytes: number;
}

export interface AttachmentRemoveInput {
  conversationId: string;
  fileId: string;
}

export interface ConversationRenameInput {
  conversationId: string;
  title: string;
}

export interface ConversationResumeContextInput {
  conversationId: string;
  artifactId: string;
}

export interface ConversationsDesktopApi {
  list(): Promise<ConversationSummary[]>;
  create(): Promise<ConversationDetail>;
  createForResume(artifactId: string): Promise<ConversationDetail>;
  get(conversationId: string): Promise<ConversationDetail>;
  bindResume(input: ConversationResumeContextInput): Promise<ConversationDetail>;
  clearResumeContext(conversationId: string): Promise<ConversationDetail>;
  rename(input: ConversationRenameInput): Promise<ConversationSummary>;
  delete(conversationId: string): Promise<void>;
}
export interface AgentPromptInput {
  conversationId: string;
  text: string;
  resumeReference?: ResumeChatReference;
  jdReference?: JdChatReference;
  /** Asks again about the last message, whose run failed, instead of adding another one. */
  retry?: boolean;
  usageContext?: {
    operationType?: string;
    scenarioRunId?: string;
    operationRunId?: string;
  };
}

export interface JdChatReference {
  jdId: string;
  title: string;
  action: "generate" | "match";
}

export interface ResumeChatReference {
  artifactId: string;
  targetType: "resume" | "bullet" | "item" | "locked_field";
  targetId: string;
  label: string;
  source?: "local" | "cloud";
  resumeId?: string;
  contentHash?: string;
  operationMode?: "read_only" | "create_local_copy";
}

export interface ApprovalResolveInput {
  conversationId: string;
  requestId: string;
  decision: DesktopApprovalDecision;
}
