import type { AgentTaskReview } from "../../../agent-task/task-review.js";
import type { JdArtifactData, MatchReportArtifactData } from "./artifacts.js";
import type { BrowserFillRecordView } from "./browser.js";
import type { ApprovalResultArtifact, ChatMessage } from "./conversations.js";
import type { ResumeToolProgress } from "../../../agent/tool-progress.js";

export type { ResumeToolProgress } from "../../../agent/tool-progress.js";

export interface ApprovalPreviewField {
  label: string;
  value: string;
}

export interface ApprovalPreviewItem {
  id?: string;
  title: string;
  description?: string;
  fields?: ApprovalPreviewField[];
  /** An item with a warning cannot be ticked; this one can, but starts unticked. */
  selectedByDefault?: false;
  warning?: string;
}

export interface ApprovalPreviewProfileField {
  field: string;
  label: string;
  currentValue: string | null;
  proposedValue: string;
  selectedByDefault: boolean;
  confidence: "high" | "low";
}

export interface ApprovalPreviewPreference {
  action: "create" | "update" | "disable" | "enable" | "delete" | "reapply" | "accept_server";
  key: string;
  currentValue: string;
  proposedValue: string;
  scope: string;
  priority: number | null;
  source: string | null;
  explanation: string;
}
export interface DesktopApprovalRequest {
  id: string;
  actionType: string;
  risk: "write" | "sensitive" | "destructive" | "external";
  title: string;
  description: string;
  preview: {
    summary: ApprovalPreviewField[];
    items?: ApprovalPreviewItem[];
    profileFields?: ApprovalPreviewProfileField[];
    preference?: ApprovalPreviewPreference;
    agentTask?: AgentTaskReview;
    warnings?: string[];
  };
  createdAt: string;
}

export type DesktopApprovalDecision =
  | { type: "accept"; selection?: {
    profileFields?: Array<{ field: string; value: string }>;
    candidateIds?: string[];
  } }
  | { type: "reject" }
  | { type: "custom"; text: string };

export type DesktopAgentEvent =
  /** Another conversation is answering; this one goes on when that is done. */
  | { type: "run.waiting" }
  | { type: "run.started" }
  | { type: "message.delta"; text: string }
  | { type: "assistant.notice"; message: ChatMessage }
  | { type: "tool.started"; callId: string; name: string; arguments: unknown }
  | {
      type: "tool.completed";
      callId: string;
      name: string;
      isError: boolean;
      error?: string;
      progress?: ResumeToolProgress;
    }
  | { type: "run.failed"; message: string }
  | { type: "run.completed" }
  | { type: "turn.completed" }
  | { type: "resume.draft.updated"; artifactId: string }
  | { type: "resume.draft.saving"; replacePreview?: boolean }
  | { type: "resume.draft.save-failed"; message: string }
  | { type: "approval.required"; request: DesktopApprovalRequest }
  | {
      type: "approval.resolved";
      requestId: string;
      decision: "accept" | "reject" | "custom" | "replaced";
    }
  | { type: "approval.executing"; requestId: string }
  | { type: "approval.completed"; requestId: string; summary: string; details?: unknown }
  | { type: "approval.failed"; requestId: string; message: string }
  | { type: "approval.result"; data: ApprovalResultArtifact }
  | { type: "jd.proposal.created"; data: JdArtifactData }
  | { type: "jd.saved"; approvalRequestId: string; jdId: string }
  | { type: "match.report.created"; data: MatchReportArtifactData }
  | { type: "browser.fill.progress"; records: BrowserFillRecordView[]; reviewing: boolean }
  | { type: "browser.review.decision"; fillId: string; decision: "accepted" | "rejected" }
  | {
      type: "browser.review.complete";
      action: "accepted" | "rejected" | "mixed";
      acceptedCount: number;
      rejectedCount: number;
    }
  | {
      type: "browser.captcha.detected";
      kind: "recaptcha" | "hcaptcha" | "geetest" | "slider" | "image" | "unknown";
      detail?: string;
    };
