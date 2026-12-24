import type { ResumeDraftArtifactReference } from "../../../resume/draft/types.js";
import type { ResumeContactField } from "../../../resume/contracts/profile-contact.js";
import type { ExperienceImportResultArtifact } from "../../../import/result-artifact.js";
import type { DesktopApprovalDecision } from "./approvals.js";
import type { JdArtifactData, MatchReportArtifactData } from "./artifacts.js";

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  /** The whole request, when `content` is only the short line shown for it. */
  original?: string;
  createdAt: string;
  /** assistant 消息完成时间（ISO），随聊天记录持久化。 */
  completedAt?: string;
  /** The model reached its length limit, so the answer stops in the middle. */
  cutOff?: true;
  /** What answering took, on the last answer of a turn. */
  usage?: TurnUsage;
  /** The model service failed while this was written. */
  unfinished?: true;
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
  /** One complete page below the standard: the user can save and export it. */
  | "usable"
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
  /** The user accepted that card, and the app closed before it was noted how the step ended. */
  acceptedCard?: true;
  /** The facts of the resume changed since it was written: write it again in its language, for this job if any. */
  regenerate?: { language: "zh-CN" | "en-US"; jd?: { jdId: string; title: string } };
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
  /** Of a saved notice: what a reply to it is written from. */
  reply?: { applicationId: string; notice: string };
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  lastRun?: ConversationRunTerminal;
  /** Local-only active editing context; not part of the saved resume. */
  activeResumeArtifactId?: string;
}

/** A conversation that holds every word searched for, in its title or in what was said. */
export interface ConversationSearchHit {
  id: string;
  /** The words around the place it was found; absent when the title shows it. */
  snippet?: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ChatMessage[];
  resumeArtifacts: ResumeDraftArtifactReference[];
  experienceImportArtifacts: ExperienceImportResultArtifact[];
  matchReports?: MatchReportArtifactData[];
  /** Jobs wait for the user's decision; their card comes with the pending approvals. */
  hasUndecidedJobs?: true;
  /** Jobs saved from this conversation. */
  jdArtifacts?: JdArtifactData[];
  approvalResults?: ApprovalResultArtifact[];
  /** When the user last accepted a card. Its result follows, unless the app closed in between. */
  acceptedCardAt?: string;
}

export interface DesktopAttachment {
  id: string;
  filename: string;
  type: "pdf" | "docx" | "text" | "markdown";
  sizeBytes: number;
}

/** A picture picked for a message: it is not attached, its text is recognized. */
export interface ChosenPicture {
  picture: Uint8Array<ArrayBuffer>;
  filename: string;
  type: "image/png" | "image/jpeg";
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
  /** Newest first. */
  search(query: string): Promise<ConversationSearchHit[]>;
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
  /** For the app's own requests: the short line the chat shows and the name it gets. The model reads `text`. */
  shown?: ShownRequest;
  /** Made by the host at the user's click on "fill in this form"; the model never sees it. */
  fillTicket?: string;
  usageContext?: {
    operationType?: string;
    scenarioRunId?: string;
    operationRunId?: string;
  };
}

export interface ShownRequest {
  text?: string;
  title?: string;
}

export interface JdChatReference {
  jdId: string;
  title: string;
  /** `discuss`: the message says itself what it wants to know or do. */
  action: "generate" | "match" | "discuss";
}

export interface ResumeChatReference {
  artifactId: string;
  targetType: "resume" | "bullet" | "item" | "locked_field";
  targetId: string;
  label: string;
  /** "cloud" is the resume saved in the local database; old conversations contain the word. */
  source?: "local" | "cloud";
  resumeId?: string;
  contentHash?: string;
  operationMode?: "read_only" | "create_local_copy";
  /** The user clicked 继续排版: fill the page and mend short last lines, nothing else. */
  request?: "polish_layout";
}

export interface ApprovalResolveInput {
  conversationId: string;
  requestId: string;
  decision: DesktopApprovalDecision;
}

export interface TurnUsage {
  requests: number;
  /** The whole prompt, cached part included. All three are 0 when the service said nothing. */
  input: number;
  output: number;
  cacheRead: number;
}
