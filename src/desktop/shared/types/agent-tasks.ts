import type { AgentTaskReview } from "../../../agent-task/task-review.js";
import type { JsonValue } from "../../../agent-task/json-types.js";
import type { BoardProvider } from "../../../job-search/boards/board-address.js";
import type { AgentTaskStatus } from "../../../agent-task/task-types.js";
import type {
  HeldSubmissionDecision, HeldSubmissionResult, HeldSubmissionView, SubmissionReceiptView,
} from "./agent-submissions.js";

export type { AgentTaskReview, TaskReviewLine } from "../../../agent-task/task-review.js";

export interface AgentTaskDelegationInput {
  conversationId: string;
  goal: string;
  allowedDomains: string[];
  blockedDomains: string[];
  allowedActions: string[];
  jobCriteria: Record<string, JsonValue>;
  assetPolicy: Record<string, JsonValue>;
  answerPolicy: Record<string, JsonValue>;
  connectorPolicy?: Record<string, JsonValue>;
  unattended: boolean;
  expiresAt: string;
}

export interface AgentTaskProposalView {
  id: string;
  contentHash: string;
  input: AgentTaskDelegationInput;
  minimumMatch: 80;
  dailyApplicationLimit: null;
  mailSendAlwaysManual: true;
  appOpenOnly: true;
  rawObservationRetentionDays: 7;
  actionReceiptRetentionDays: 90;
  createdAt: string;
}

export interface ResumeJobLoopPrepareInput {
  goal: string;
  resumeId: string;
  sources: Array<{
    provider: BoardProvider;
    sourceKey: string;
    company: string;
  }>;
  applicationDomains: string[];
  /** How many days it may run; the main process works out the end. */
  validDays: number;
}

export interface MailScheduleLoopPrepareInput {
  goal: string;
  directions: Array<"received" | "sent">;
  browserWebmail: boolean;
  mailConnectionIds: string[];
  allowedDomains: string[];
  pollIntervalMinutes: number;
  /** How many days it may run; the main process works out the end. */
  validDays: number;
}

export interface AgentTaskView {
  id: string;
  conversationId: string;
  goal: string;
  status: AgentTaskStatus;
  waitingReason: string | null;
  activeRunId: string | null;
  grantId: string | null;
  createdAt: string;
  updatedAt: string;
  terminalAt: string | null;
  /** A kind of task this version no longer runs; only its results are left. */
  retired: boolean;
}

export interface AgentTaskActivityView {
  id: string;
  kind: "event" | "policy" | "receipt";
  title: string;
  detail: string;
  status: string;
  /** Why an action did not go through. */
  errorCode: string | null;
  occurredAt: string;
}

export interface AgentTaskLeadView {
  id: string;
  company: string;
  role: string;
  location: string;
  targetUrl: string;
  state: "new" | "changed" | "unchanged" | "closed";
  score: number | null;
  shortlisted: boolean;
  rationale: string | null;
  /** The user does not want this one. */
  dismissed: boolean;
  /** The job it was saved as; it may have been deleted since. */
  savedJdId: string | null;
}

export interface SavedLeadView {
  jdId: string;
  /** `saved_similar`: saved, but a job of the same company and title was there before. */
  outcome: "saved" | "saved_similar" | "already_saved";
}

interface AgentTaskArtifactBaseView {
  id: string;
  title: string;
  summary: string;
  applicationId: string | null;
  createdAt: string;
}

export type AgentTaskArtifactView = AgentTaskArtifactBaseView & (
  | { kind: "follow_up_draft"; detail: {
      body: string; scheduledFor: string; timezone: string;
    } }
  | { kind: "interview_brief"; detail: {
      sections: Array<{ heading: string; content: string; sourceRefs: string[] }>;
    } }
  | { kind: "strategy_proposal"; detail: {
      recommendations: string[]; caveat: string;
    } }
  | { kind: "risk_notice"; detail: {
      severity: "review" | "high"; rationale: string;
      evidenceQuotes: string[]; deadlineAt: string | null;
    } }
);

export interface AgentTaskDetailView {
  task: AgentTaskView;
  /** What the last run reported when it ended; null when it ended without a report. */
  lastReport: string | null;
  grant: null | {
    id: string;
    expiresAt: string;
    revokedAt: string | null;
    /** Starts by itself at a planned time, so it needs no first click. */
    autoStarts: boolean;
    usesBrowser: boolean;
    /** The same words the user read before it started. */
    review: AgentTaskReview;
  };
  activity: AgentTaskActivityView[];
  leads: AgentTaskLeadView[];
  artifacts: AgentTaskArtifactView[];
}

export interface AgentTaskDesktopApi {
  list(): Promise<AgentTaskView[]>;
  get(taskId: string): Promise<AgentTaskDetailView>;
  prepareResumeJobLoop(input: ResumeJobLoopPrepareInput): Promise<AgentTaskProposalView>;
  prepareMailScheduleLoop(input: MailScheduleLoopPrepareInput): Promise<AgentTaskProposalView>;
  executeProposal(proposalId: string): Promise<AgentTaskDetailView>;
  start(taskId: string): Promise<AgentTaskDetailView>;
  resume(taskId: string): Promise<AgentTaskDetailView>;
  pause(taskId: string): Promise<AgentTaskDetailView>;
  cancel(taskId: string): Promise<AgentTaskDetailView>;
  submissionReceipt(applicationId: string): Promise<SubmissionReceiptView | undefined>;
  delete(taskId: string): Promise<void>;
  /** Saves a found job to the library, or finds the one already saved. */
  saveLead(taskId: string, leadId: string): Promise<SavedLeadView>;
  dismissLead(taskId: string, leadId: string, dismissed: boolean): Promise<void>;
  /** The same scope as a proposal the user confirms again. */
  prepareRetry(taskId: string): Promise<AgentTaskProposalView>;
  /** Sets an unreadable local task file aside and starts with an empty one. */
  startOver(): Promise<void>;
  heldSubmissions(): Promise<HeldSubmissionView[]>;
  resolveSubmission(
    submissionId: string, decision: HeldSubmissionDecision,
  ): Promise<HeldSubmissionResult>;
  /** The user clicked a notification of a task that waits for them in this chat. */
  onOpenConversation(listener: (conversationId: string) => void): () => void;
}
