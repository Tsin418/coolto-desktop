import type {
  ActionExecutionContext,
  ActionExecutor,
} from "../approvals/executor-registry.js";
import type {
  ProfileChangeSet,
  ProfileProposalExecutor,
  ProfileWriteProposal,
} from "../profile/types.js";
import type { ProfileUpdateApprovalPayload } from "../profile/approval-draft.js";
import { planProfileUpdate } from "./profile-update-selection.js";

const KINDS = new Set<unknown>(["manual", "import", "accept_server", "reapply"]);

export function createProfileUpdateExecutor(
  profiles: ProfileProposalExecutor,
): ActionExecutor {
  return {
    execute: async (context: ActionExecutionContext) => {
      const payload = readPayload(context.payload);
      const plan = planProfileUpdate(
        context.decision?.type === "accept" ? context.decision.selection : undefined,
        payload,
      );
      if (plan.kind === "none") return { summary: "未勾选需要更新的字段，个人资料未变更" };
      if (plan.kind === "proposal") {
        await profiles.execute(payload.proposalId);
        return { summary: "个人资料已更新" };
      }
      const adjusted = await prepareAdjusted(profiles, payload.kind, plan.changes);
      // The card showed values relative to this snapshot; never rebase the choice onto a newer profile.
      if (JSON.stringify(adjusted.current) !== JSON.stringify(payload.current)) {
        throw new Error("个人资料已变化，请重新检查后再确认");
      }
      await profiles.execute(adjusted.id);
      return { summary: "个人资料已按所选字段更新" };
    },
  };
}

function prepareAdjusted(
  profiles: ProfileProposalExecutor,
  kind: ProfileWriteProposal["kind"],
  changes: ProfileChangeSet,
): Promise<ProfileWriteProposal> {
  if (kind === "reapply") return profiles.prepareReapply(changes);
  if (kind === "manual" || kind === "import") return profiles.prepareUpdate(changes, kind);
  throw new Error("采用另一版本时不支持按字段调整");
}

function readPayload(payload: unknown): ProfileUpdateApprovalPayload {
  const value = payload && typeof payload === "object"
    ? payload as Partial<ProfileUpdateApprovalPayload> : undefined;
  if (
    !value ||
    typeof value.proposalId !== "string" ||
    !KINDS.has(value.kind) ||
    !value.current || typeof value.current !== "object" ||
    (value.next !== null && (!value.next || typeof value.next !== "object"))
  ) {
    throw new Error("个人资料更新审批 Payload 无效");
  }
  return value as ProfileUpdateApprovalPayload;
}
