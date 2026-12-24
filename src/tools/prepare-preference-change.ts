import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import { ApprovalManager } from "../approvals/approval-manager.js";
import {
  createPreferenceApprovalDraft,
  createPreferenceApprovalPayload,
} from "../preference/approval-draft.js";
import type { PreferenceMutationInputV1 } from "../preference/types.js";
import { PreferenceProposalService } from "../desktop/main/preference/preference-proposal-service.js";

const keySchema = Type.Union([
  Type.Literal("resume.tone"), Type.Literal("resume.bullet_style"),
  Type.Literal("resume.avoid_terms"), Type.Literal("job_search.location_priority"),
  Type.Literal("job_search.work_mode"),
]);
const scopeSchema = Type.Object({
  kind: Type.Union([
    Type.Literal("global"), Type.Literal("resume"), Type.Literal("job_search"),
    Type.Literal("browser_fill"), Type.Literal("interview"),
  ]),
  domain: Type.Optional(Type.String()), targetFingerprint: Type.Optional(Type.String()),
});
const parameters = Type.Object({
  key: keySchema,
  value: Type.Union([Type.String(), Type.Array(Type.String())]),
  scope: scopeSchema,
  priority: Type.Optional(Type.Integer({ minimum: 0, maximum: 100 })),
});
const DEFAULT_PRIORITY = 50;

/** One rule has one value, so saving a rule that is already in use changes it. */
export function createPreparePreferenceChangeTool(
  preferences: PreferenceProposalService,
  approvals: ApprovalManager,
): AgentTool<typeof parameters> {
  return {
    name: "prepare_preference_change",
    label: "准备偏好变更",
    description: "仅在用户明确要求记住长期习惯（如「以后都这样」）时调用。先创建可预览的审批，用户确认前不写入本机；同一条习惯已有值时会改成新值。停用或删除由用户在个人信息页自己做。只支持 registry 已注册的表达/求职习惯；禁止密码、Token、OTP、身份/法律、联系方式或未确认推断。本轮临时指令不得调用本工具。",
    parameters,
    execute: async (_toolCallId, params) => {
      const proposal = await preferences.prepareCreate(
        { ...params, priority: params.priority ?? DEFAULT_PRIORITY } as PreferenceMutationInputV1,
      );
      const approval = await approvals.request(
        createPreferenceApprovalDraft(proposal), createPreferenceApprovalPayload(proposal),
      );
      const result = {
        proposalId: proposal.id, approvalRequestId: approval.id,
        instruction: "已创建 Preference 审批，请等待用户确认；确认前不要声称已保存。",
      };
      return { content: [{ type: "text", text: JSON.stringify(result) }], details: result };
    },
  };
}
