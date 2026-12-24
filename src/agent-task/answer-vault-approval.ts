import type { ApprovalDraft } from "../approvals/types.js";
import { normalizeAnswerQuestionKey } from "./answer-vault-key.js";
import { ANSWER_REFUSED } from "./answer-vault-rules.js";
import { canonicalHash } from "./canonical-hash.js";
import {
  ANSWER_CATEGORY_LABELS, type AnswerVaultEntryV1, type AnswerVaultWriteInputV1,
} from "./answer-vault-types.js";
import type { JsonValue } from "./json-types.js";

export const ANSWER_VAULT_UPSERT_ACTION = "answer_vault.upsert";
export const ANSWER_VAULT_REMOVE_ACTION = "answer_vault.remove";

/** `replaced` is the answer to the same question so far; the user may have written it by hand. */
export function createAnswerVaultApprovalDraft(
  input: AnswerVaultWriteInputV1,
  replaced?: Pick<AnswerVaultEntryV1, "value">,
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
    description: "确认后加密保存在这台电脑上，以后填表时可以直接用。可以在「常用回答」里修改或删除。",
    preview: {
      summary: [
        ...answerSummary(input),
        ...(replaced && replaced.value !== input.value.trim() ? [{ label: "现在保存的", value: replaced.value }] : []),
        { label: "到期时间", value: input.expiresAt ?? "不过期" },
      ],
      warnings: [
        ANSWER_REFUSED,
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
    description: "确认后从这台电脑上删除这条回答，以后填表不再使用。",
    preview: { summary: answerSummary(entry) },
  };
}

function answerSummary(
  input: Pick<AnswerVaultEntryV1, "category" | "questionKey" | "value" | "scopeDomains">,
): Array<{ label: string; value: string }> {
  return [
    { label: "类别", value: ANSWER_CATEGORY_LABELS[input.category] },
    { label: "问题", value: input.questionKey.trim() },
    { label: "答案", value: input.value.trim() },
    {
      label: "适用站点",
      value: input.scopeDomains.length ? input.scopeDomains.join("、") : "所有网站",
    },
  ];
}
