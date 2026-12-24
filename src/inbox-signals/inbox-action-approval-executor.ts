import type { ActionExecutor } from "../approvals/executor-registry.js";
import type { InboxSignalApplicationService } from "../desktop/main/agent-task/inbox-signal-application-service.js";
import type { MailTrackerUpdateService } from "../desktop/main/mail-connections/mail-tracker-update-service.js";
import type { InboxSignalInterviewService } from "../desktop/main/agent-task/inbox-signal-interview-service.js";

export function createInboxApplicationApprovalExecutor(
  proposals: InboxSignalApplicationService,
): ActionExecutor {
  return {
    execute: async ({ payload }) => {
      const proposalId = readProposalId(payload);
      const result = await proposals.execute(proposalId);
      return {
        summary: "已根据邮件更新「投递与面试」。",
        details: {
          proposalId, signalId: result.signalId,
          applicationId: result.application.id,
          status: result.application.status,
          pendingConfirmation: result.application.pendingConfirmation,
        },
      };
    },
  };
}

export function createInboxInterviewApprovalExecutor(
  proposals: InboxSignalInterviewService,
): ActionExecutor {
  return {
    execute: async ({ payload }) => {
      const proposalId = readProposalId(payload);
      const interview = await proposals.execute(proposalId);
      return {
        summary: "已根据邮件保存面试安排。",
        details: {
          proposalId, interviewId: interview.id,
          applicationId: interview.applicationId,
          scheduledAt: interview.scheduledAt, timezone: interview.timezone,
          status: interview.status,
        },
      };
    },
  };
}

export function createMailUpdateApprovalExecutor(updates: MailTrackerUpdateService): ActionExecutor {
  return {
    execute: async ({ payload }) => {
      const proposalId = readProposalId(payload);
      const view = await updates.execute(proposalId);
      const notice = updates.noticeOf(proposalId);
      return {
        summary: "「投递与面试」已更新。",
        details: {
          ...(notice ? { reply: { applicationId: view.applicationId, notice } } : {}),
          companyName: view.companyName, roleName: view.roleName,
          status: view.statusPath.at(-1) ?? view.currentStatus,
          ...(view.interview ? {
            scheduledAt: view.interview.next.scheduledAt ?? null, timezone: view.interview.next.timezone,
            interviewStatus: view.interview.next.status,
          } : {}),
        },
      };
    },
  };
}

function readProposalId(value: unknown): string {
  if (!value || typeof value !== "object" ||
      typeof (value as { proposalId?: unknown }).proposalId !== "string") {
    throw new Error("Inbox Application approval payload 无效");
  }
  return (value as { proposalId: string }).proposalId;
}
