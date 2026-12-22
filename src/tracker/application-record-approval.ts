import type { ApprovalDraft } from "../approvals/types.js";
import type { ActionExecutor, ActionExecutorRegistry } from "../approvals/executor-registry.js";
import type {
  ApplicationDeliveryMethod, ApplicationRecord, ApplicationTombstone, ApplicationWriteProposal,
} from "./types.js";

export const APPLICATION_RECORD_ACTION = "tracker.application_record";

/** The card for an application the user told the Agent about in a chat. */
export function createApplicationRecordApprovalDraft(
  view: ApplicationWriteProposal,
  sent: { appliedAt: string; deliveryMethod: ApplicationDeliveryMethod },
): ApprovalDraft {
  return {
    actionType: APPLICATION_RECORD_ACTION,
    scopeKey: `application-record:${view.jd.id}`,
    risk: "write",
    title: "记录这次投递？",
    description: "请核对岗位、简历和时间。接受后存进投递追踪，不会向招聘方发送任何内容。",
    preview: {
      summary: [
        { label: "岗位", value: `${view.roleName} · ${view.companyName}` },
        { label: view.resume.file ? "实际投递的原始简历" : "实际投递的简历", value: view.resume.title },
        { label: "投递时间", value: sent.appliedAt },
        { label: "投递方式", value: sent.deliveryMethod },
      ],
      ...view.duplicate ? { warnings: ["同一岗位和简历已经有投递记录，确认是又投了一次再接受。"] } : {},
    },
  };
}

export interface ApplicationRecordExecutor {
  execute(proposalId: string): Promise<ApplicationRecord | ApplicationTombstone>;
}

export function registerApplicationRecordApproval(
  executors: ActionExecutorRegistry, proposals: ApplicationRecordExecutor | undefined,
): void {
  if (proposals) executors.register(APPLICATION_RECORD_ACTION, createExecutor(proposals));
}

function createExecutor(proposals: ApplicationRecordExecutor): ActionExecutor {
  return {
    execute: async ({ payload }) => {
      const id = (payload as { proposalId?: unknown } | null)?.proposalId;
      if (typeof id !== "string") throw new Error("确认内容已失效，请重新检查");
      const saved = await proposals.execute(id);
      if (!("companyName" in saved)) throw new Error("确认内容已失效，请重新检查");
      return {
        summary: "已记录到投递追踪。",
        details: { companyName: saved.companyName, roleName: saved.roleName, appliedAt: saved.appliedAt },
      };
    },
  };
}
