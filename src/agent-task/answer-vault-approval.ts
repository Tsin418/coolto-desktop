import type { ApprovalDraft } from "../approvals/types.js";
import { normalizeAnswerQuestionKey } from "./answer-vault-key.js";
import { canonicalHash } from "./canonical-hash.js";
import type {
  AnswerVaultCategory, AnswerVaultEntryV1, AnswerVaultWriteInputV1,
} from "./answer-vault-types.js";
import type { JsonValue } from "./json-types.js";

export const ANSWER_VAULT_UPSERT_ACTION = "answer_vault.upsert";
export const ANSWER_VAULT_REMOVE_ACTION = "answer_vault.remove";

const CATEGORY_LABELS: Record<AnswerVaultCategory, string> = {
  work_authorization: "工作许可", visa: "签证", relocation: "异地工作",
  languages: "语言能力", availability: "到岗时间", salary_range: "期望薪资",
};

export function createAnswerVaultApprovalDraft(
  input: AnswerVaultWriteInputV1,
): ApprovalDraft {
  const scope = {
    category: input.category,
    questionKey: normalizeAnswerQuestionKey(input.questionKey),
    scopeDomains: [...input.scopeDomains].sort(),
  };
  return {
    actionType: ANSWER_VAULT_UPSERT_ACTION,
    scopeKey: `answer-vault:${canonicalHash(scope as unknown as JsonValue)}`,
    risk: "sensitive",
    title: "保存到常用回答",
    description: "仅在你接受后，将这条常用求职事实写入本机加密存储。",
    preview: {
      summary: [
        ...answerSummary(input),
        { label: "到期时间", value: input.expiresAt ?? "不过期" },
      ],
      warnings: [
        "EEO、残障、退伍军人、种族、宗教、性别、身份、法律声明、密码和 OTP 不会保存。",
      ],
    },
  };
}

/** The answer goes for good, so the card shows all of it. */
export function createAnswerVaultRemovalDraft(entry: AnswerVaultEntryV1): ApprovalDraft {
  return {
    actionType: ANSWER_VAULT_REMOVE_ACTION,
    scopeKey: `answer-vault:remove:${entry.id}`,
    risk: "sensitive",
    title: "删除常用回答",
    description: "接受后从这台电脑上删除这条回答，以后填表不再使用。",
    preview: { summary: answerSummary(entry) },
  };
}

function answerSummary(
  input: Pick<AnswerVaultEntryV1, "category" | "questionKey" | "value" | "scopeDomains">,
): Array<{ label: string; value: string }> {
  return [
    { label: "类别", value: CATEGORY_LABELS[input.category] },
    { label: "问题", value: input.questionKey.trim() },
    { label: "答案", value: input.value.trim() },
    {
      label: "适用站点",
      value: input.scopeDomains.length ? input.scopeDomains.join("、") : "所有已授权站点",
    },
  ];
}
