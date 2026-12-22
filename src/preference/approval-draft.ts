import type { ApprovalDraft, ApprovalPreviewPreference } from "../approvals/types.js";
import { scopeKey } from "./normalizer.js";
import type { PreferenceScopeV1, PreferenceV1, PreferenceWriteProposalV1 } from "./types.js";

export const PREFERENCE_CHANGE_ACTION_TYPE = "preference.change";

const DESCRIPTIONS: Partial<Record<ApprovalPreviewPreference["action"], string>> = {
  delete: "接受后从这台电脑上删除，之后的新任务不再照做；已生成的简历、投递记录和历史对话不会改变。",
  disable: "接受后停用，之后的新任务不再照做；已生成的简历、投递记录和历史对话不会改变。",
};

export interface PreferenceChangeApprovalPayload {
  proposalId: string;
}

export function createPreferenceApprovalDraft(
  proposal: PreferenceWriteProposalV1,
): ApprovalDraft {
  const current = proposal.current;
  const next = proposal.next;
  const action = previewAction(proposal);
  const preview: ApprovalPreviewPreference = {
    action,
    key: next?.key ?? current?.key ?? "unknown",
    currentValue: !current ? "未设置" : action === "enable" ? "已停用" : valueText(current.value),
    proposedValue: proposedText(action, next),
    scope: scopeCode((next ?? current)?.scope),
    priority: next?.priority ?? current?.priority ?? null,
    source: next?.source ?? current?.source ?? null,
    explanation: proposal.explanation,
  };
  return {
    actionType: PREFERENCE_CHANGE_ACTION_TYPE,
    scopeKey: `${PREFERENCE_CHANGE_ACTION_TYPE}:${ruleOf(next ?? current)}`,
    risk: preview.action === "delete" ? "destructive" : "write",
    title: actionTitle(preview.action),
    description: DESCRIPTIONS[action] ?? "接受后保存在这台电脑上，之后的新任务会照做；已生成的简历、投递记录和历史对话不会改变。",
    preview: {
      summary: [],
      preference: preview,
    },
  };
}

export function createPreferenceApprovalPayload(
  proposal: PreferenceWriteProposalV1,
): PreferenceChangeApprovalPayload {
  return { proposalId: proposal.id };
}

/** A card replaces the one for the same rule; a different rule waits for its own answer. */
function ruleOf(rule: PreferenceV1 | null): string {
  return rule ? `${rule.key}:${scopeKey(rule.scope)}` : "unknown";
}

function previewAction(
  proposal: PreferenceWriteProposalV1,
): ApprovalPreviewPreference["action"] {
  if (proposal.action === "delete") return "delete";
  if (proposal.action !== "update") return proposal.action;
  if (proposal.next?.status === "disabled") return "disable";
  if (proposal.current?.status === "disabled" && proposal.next?.status === "active") return "enable";
  return proposal.action;
}

function proposedText(action: ApprovalPreviewPreference["action"], next: PreferenceV1 | null): string {
  if (action === "delete" || !next) return "删除后不再生效";
  return action === "disable" ? "停用，可以重新启用" : valueText(next.value);
}

function actionTitle(action: ApprovalPreviewPreference["action"]): string {
  return {
    create: "保存为长期偏好", update: "更新长期偏好", disable: "停用长期偏好",
    enable: "重新启用长期偏好", delete: "删除长期偏好", reapply: "重新应用长期偏好",
    accept_server: "采用长期偏好的另一版本",
  }[action];
}

/** The card names the target rule in words; its fingerprint means nothing to the user. */
function scopeCode(scope: PreferenceScopeV1 | undefined): string {
  if (!scope) return "global";
  return scope.targetFingerprint ? `${scope.kind}:target` : scopeKey(scope);
}

function valueText(value: string | string[]): string {
  return Array.isArray(value) ? value.join("、") : value;
}
