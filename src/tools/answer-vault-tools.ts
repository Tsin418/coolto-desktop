import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ApprovalManager } from "../approvals/approval-manager.js";
import {
  createAnswerVaultApprovalDraft, createAnswerVaultRemovalDraft,
} from "../agent-task/answer-vault-approval.js";
import { COPY_ONLY_REFUSED, isCopyOnlyAnswer } from "../agent-task/answer-vault-copy-only.js";
import { forAssistant, type AnswerVaultStore } from "../agent-task/answer-vault-store.js";
import {
  ANSWER_QUESTION_LIMIT, ANSWER_TEXT_LIMIT, ANSWER_VAULT_CATEGORIES, type AnswerVaultEntryV1,
} from "../agent-task/answer-vault-types.js";

/** Without a category every answer is listed, and long ones only begin there. */
const LISTED_ANSWER_CHARS = 300;

const category = Type.Union(
  ANSWER_VAULT_CATEGORIES.map((value) => Type.Literal(value)),
);
const readParameters = Type.Object({
  category: Type.Optional(category),
  domain: Type.Optional(Type.String({ minLength: 1, maxLength: 253 })),
});
const prepareParameters = Type.Object({
  category,
  questionKey: Type.String({ minLength: 1, maxLength: ANSWER_QUESTION_LIMIT }),
  value: Type.String({ minLength: 1, maxLength: ANSWER_TEXT_LIMIT }),
  scopeDomains: Type.Array(Type.String({ minLength: 1, maxLength: 253 }), {
    maxItems: 100,
  }),
  expiresAt: Type.Optional(Type.Union([
    Type.String({ minLength: 1, maxLength: 100 }), Type.Null(),
  ])),
});
const removeParameters = Type.Object({ answerId: Type.String({ minLength: 1, maxLength: 100 }) });

export function createAnswerVaultTools(input: {
  store: AnswerVaultStore;
  approvals?: ApprovalManager;
}): AgentTool[] {
  const tools: AgentTool[] = [createReadTool(input.store)];
  if (input.approvals) {
    tools.push(createPrepareTool(input.store, input.approvals),
      createRemovalTool(input.store, input.approvals));
  }
  return tools;
}

function createReadTool(store: AnswerVaultStore): AgentTool<typeof readParameters> {
  return {
    name: "get_answer_vault",
    label: "读取常用回答",
    description:
      "读取用户已确认的常用网申回答：自我介绍、为什么加入、优势、职业规划、作品链接、到岗时间、期望薪资等。填表前先读，" +
      "有对应回答就用用户的原话。传入当前页面域名才会返回只用于该站点的回答；不传 category 时长回答只返回开头，传 category 读全文。",
    parameters: readParameters,
    execute: async (_id, value) => {
      const entries = await store.list({
        ...(value.category ? { category: value.category } : {}),
        ...(value.domain ? { domain: value.domain } : {}),
      });
      const answers = entries.map((entry) => modelView(entry, value.category !== undefined));
      return {
        content: [{ type: "text", text: JSON.stringify({ answers }) }],
        details: { entries },
      };
    },
  };
}

/** What the model needs to fill in a form; the bookkeeping of the record only costs tokens. */
function modelView(entry: AnswerVaultEntryV1, whole: boolean) {
  const cut = !whole && entry.value.length > LISTED_ANSWER_CHARS;
  return {
    id: entry.id, category: entry.category, question: entry.questionKey,
    answer: cut ? entry.value.slice(0, LISTED_ANSWER_CHARS) : entry.value,
    ...(cut ? { answerCut: true } : {}),
    ...(entry.scopeDomains.length ? { onlyFor: entry.scopeDomains } : {}),
  };
}

function createPrepareTool(
  store: AnswerVaultStore,
  approvals: ApprovalManager,
): AgentTool<typeof prepareParameters> {
  return {
    name: "prepare_answer_vault_entry",
    label: "准备保存常用回答",
    description:
      "请用户把一条网申回答存为常用。用户要求以后复用时使用；填表后用户改写了你填的开放题、或亲自给出了常见问题的答案时，" +
      "也可以准备一次。questionKey 写题目，value 写用户的最终原文。同一问题会替换旧回答，接受前不会写入。" +
      "证件、性别、生日、婚育、民族、宗教、残障、健康和疾病、现薪资、法律声明、密码和验证码不能保存。" +
      "籍贯、户口、政治面貌、年龄、紧急联系人只能由用户自己在常用回答页填写，不要代为保存。",
    parameters: prepareParameters,
    executionMode: "sequential",
    execute: async (_id, value) => {
      const payload = {
        category: value.category,
        questionKey: value.questionKey,
        value: value.value,
        scopeDomains: value.scopeDomains,
        ...(value.expiresAt === undefined ? {} : { expiresAt: value.expiresAt }),
      };
      if (isCopyOnlyAnswer({ question: value.questionKey, answer: value.value })) throw new Error(COPY_ONLY_REFUSED);
      const replaced = await store.validate(payload);
      const approval = await approvals.request(
        createAnswerVaultApprovalDraft(payload, replaced), payload,
      );
      return {
        content: [{ type: "text", text: JSON.stringify({
          approvalRequestId: approval.id,
          instruction: "审批卡已显示；接受前不会保存。",
        }) }],
        details: { approvalRequestId: approval.id },
      };
    },
  };
}

function createRemovalTool(
  store: AnswerVaultStore,
  approvals: ApprovalManager,
): AgentTool<typeof removeParameters> {
  return {
    name: "prepare_answer_vault_removal",
    label: "准备删除常用回答",
    description:
      "用户要求删除已保存的常用回答时使用：先用 get_answer_vault 找到那一条，传入它的 id。" +
      "接受前不会删除。修改答案用 prepare_answer_vault_entry 以相同问题重新保存，不要先删除。",
    parameters: removeParameters,
    executionMode: "sequential",
    execute: async (_id, value) => {
      const entry = (await store.all()).filter(forAssistant).find(({ id }) => id === value.answerId);
      if (!entry) throw new Error("没有找到这条常用回答，请先重新读取");
      const approval = await approvals.request(
        createAnswerVaultRemovalDraft(entry), { answerId: entry.id },
      );
      return {
        content: [{ type: "text", text: JSON.stringify({
          approvalRequestId: approval.id,
          instruction: "审批卡已显示；接受前不会删除。",
        }) }],
        details: { approvalRequestId: approval.id },
      };
    },
  };
}
