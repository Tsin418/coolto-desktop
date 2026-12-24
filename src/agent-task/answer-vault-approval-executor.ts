import type { ActionExecutor } from "../approvals/executor-registry.js";
import { COPY_ONLY_REFUSED, isCopyOnlyAnswer } from "./answer-vault-copy-only.js";
import type { AnswerVaultStore } from "./answer-vault-store.js";
import {
  isAnswerVaultCategory,
  type AnswerVaultWriteInputV1,
} from "./answer-vault-types.js";

export function createAnswerVaultApprovalExecutor(
  store: AnswerVaultStore,
): ActionExecutor {
  return {
    execute: async ({ payload }) => {
      const input = readPayload(payload);
      if (isCopyOnlyAnswer({ question: input.questionKey, answer: input.value })) throw new Error(COPY_ONLY_REFUSED);
      const entry = await store.upsert({
        ...input,
        confirmedAt: new Date().toISOString(),
      });
      return {
        summary: "已保存到常用回答。",
        details: {
          answerVaultEntryId: entry.id,
          category: entry.category,
          scopeDomains: entry.scopeDomains,
          confirmedAt: entry.confirmedAt,
          contentHash: entry.contentHash,
        },
      };
    },
  };
}

export function createAnswerVaultRemovalExecutor(store: AnswerVaultStore): ActionExecutor {
  return {
    execute: async ({ payload }) => {
      const id = (payload as { answerId?: unknown } | undefined)?.answerId;
      if (typeof id !== "string" || !id) throw new Error("Answer Vault approval payload 无效");
      const removed = await store.remove(id);
      return { summary: removed ? "已删除这条常用回答。" : "这条常用回答之前已经删除。" };
    },
  };
}

function readPayload(value: unknown): AnswerVaultWriteInputV1 {
  if (!value || typeof value !== "object") throw new Error("Answer Vault approval payload 无效");
  const input = value as Record<string, unknown>;
  if (!isAnswerVaultCategory(input.category) ||
      typeof input.questionKey !== "string" ||
      typeof input.value !== "string" ||
      !Array.isArray(input.scopeDomains) ||
      !input.scopeDomains.every((domain) => typeof domain === "string") ||
      !(input.expiresAt === undefined || input.expiresAt === null ||
        typeof input.expiresAt === "string")) {
    throw new Error("Answer Vault approval payload 无效");
  }
  return {
    category: input.category,
    questionKey: input.questionKey,
    value: input.value,
    scopeDomains: input.scopeDomains as string[],
    ...(input.expiresAt === undefined ? {} : { expiresAt: input.expiresAt as string | null }),
  };
}
