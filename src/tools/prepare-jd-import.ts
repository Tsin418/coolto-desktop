import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { JdReader } from "../api/types.js";
import { ApprovalManager } from "../approvals/approval-manager.js";
import {
  createJdSaveApprovalDraft,
  createJdSaveApprovalPayload,
  JD_SAVE_ACTION_TYPE,
} from "../jd/approval-draft.js";
import { findDuplicateJd } from "../jd/duplicates.js";
import { JdProposalStore } from "../jd/proposal-store.js";
import type { JdProposal, JdProposalRequirement } from "../jd/types.js";
import { normalizeJdSourceUrl } from "../jd/source.js";

const importanceSchema = Type.Union([
  Type.Literal("low"),
  Type.Literal("medium"),
  Type.Literal("high"),
]);

const v2ImportanceSchema = Type.Union([
  Type.Literal("must_have"),
  Type.Literal("preferred"),
  Type.Literal("optional"),
]);

const v2CategorySchema = Type.Union(
  [
    Type.Literal("qualification"),
    Type.Literal("responsibility"),
    Type.Literal("technology"),
    Type.Literal("domain"),
    Type.Literal("soft_skill"),
  ],
  {
    description:
      "要求的 v2 分类，只能取以下之一：qualification（资质门槛）、" +
      "responsibility（职责）、technology（技术栈）、domain（业务领域）、" +
      "soft_skill（软技能）。无法归类时省略本字段。",
  },
);

const requirementSchema = Type.Object({
  text: Type.String({
    minLength: 1,
    maxLength: 2000,
    description: "必须从原文提取或归纳，禁止编造原文不存在的要求。",
  }),
  category: Type.String({
    minLength: 1,
    maxLength: 100,
    description: "要求分类，如 skill、experience、education、language 等。",
  }),
  importance: importanceSchema,
  keywords: Type.Array(Type.String({ minLength: 1, maxLength: 100 }), {
    maxItems: 20,
  }),
  v2Importance: Type.Optional(v2ImportanceSchema),
  v2Category: Type.Optional(v2CategorySchema),
});

const sourceKindSchema = Type.Union([
  Type.Literal("manual"),
  Type.Literal("pasted"),
  Type.Literal("browser"),
  Type.Literal("imported"),
]);

const parameters = Type.Object({
  rawText: Type.String({
    minLength: 1,
    maxLength: 50_000,
    description: "用户粘贴的 JD 原文，不要修改或截断。",
  }),
  title: Type.String({
    minLength: 1,
    maxLength: 300,
    description: "岗位名称。从原文提取；不确定时使用最接近的描述。",
  }),
  company: Type.Optional(
    Type.String({
      maxLength: 300,
      description: "公司名称。原文中没有时省略，不要猜测。",
    }),
  ),
  targetRole: Type.Optional(
    Type.String({
      maxLength: 300,
      description: "目标角色。原文中没有时省略。",
    }),
  ),
  location: Type.Optional(
    Type.String({
      maxLength: 300,
      description: "工作地点。原文中没有时省略。",
    }),
  ),
  sourceKind: Type.Optional(sourceKindSchema),
  sourceUrl: Type.Optional(Type.String({ maxLength: 4096 })),
  requirements: Type.Array(requirementSchema, {
    maxItems: 50,
    description: "从原文提取的全部岗位要求。原文没有写任何要求时传空数组，不要自己补。",
  }),
});

export function createPrepareJdImportTool(
  proposalStore: JdProposalStore,
  approvalManager: ApprovalManager,
  jobs?: Pick<JdReader, "listJds">,
): AgentTool<typeof parameters> {
  return {
    name: "prepare_jd_import",
    label: "准备保存岗位描述",
    description:
      "用户粘贴 JD 或要求保存岗位描述时，提取结构化信息后必须调用本工具。" +
      "本工具创建预览卡片供用户确认，用户接受前不会写入本机 JD 库。" +
      "所有 requirements 必须来自原文，禁止编造。company 和 targetRole 不确定时省略。" +
      "粘贴内容用 sourceKind=pasted；从当前浏览器页面提取时用 browser 并逐字传入页面 HTTP(S) URL；" +
      "只给公开 HTTPS 链接、经 fetch_public_https_text 抓取时用 imported 并原样传入 sourceUrl；" +
      "文件导入用 imported。没有可靠 URL 时省略 sourceUrl。" +
      "用户要求修改时，用修正后的完整参数再调用一次本工具。" +
      "一段内容里有几个岗位时，逐个岗位调用本工具，rawText 只放该岗位自己的原文；" +
      "不用等用户确认前一个，宿主会按顺序逐张显示卡片。",
    parameters,
    execute: async (_toolCallId, params, signal) => {
      const requirements: JdProposalRequirement[] =
        params.requirements.map((r, i) => ({
          clientId: `req-${i + 1}`,
          text: r.text,
          category: r.category,
          importance: r.importance,
          keywords: r.keywords,
          v2Importance: r.v2Importance ?? null,
          v2Category: r.v2Category ?? null,
        }));

      const sourceUrl = normalizeJdSourceUrl(params.sourceUrl);
      const candidate = {
        title: params.title, company: params.company ?? null, rawText: params.rawText, sourceUrl,
      };
      const saved = await jobs?.listJds({ limit: 500, includeArchived: true }, signal);
      const duplicate = findDuplicateJd(candidate, saved?.items ?? []);
      const job: Parameters<JdProposalStore["create"]> = [
        params.rawText,
        params.title,
        params.company ?? null,
        params.targetRole ?? null,
        requirements,
        {
          kind: params.sourceKind ?? "pasted",
          url: sourceUrl,
        },
        { location: params.location?.trim() || null, duplicate },
      ];
      const same = (item: JdProposal) => isSameJob(item, { ...params, requirements });
      const corrected = proposalStore.getWaiting().find(same);
      const onCard = approvalManager.listPending().some(({ actionType }) => actionType === JD_SAVE_ACTION_TYPE)
        ? proposalStore.getActive() : undefined;
      // One job at a time is on the card. Another one waits; the host shows it afterwards.
      const waits = onCard !== undefined && !same(onCard);
      if (!waits && corrected) proposalStore.clear(corrected.id);
      const proposal = waits ? proposalStore.wait(job, corrected?.id) : proposalStore.create(...job);
      const approval = waits ? undefined : await approvalManager.request(
        createJdSaveApprovalDraft(proposal, proposalStore.getWaiting().map(({ title }) => title)),
        createJdSaveApprovalPayload(proposal),
      );

      const summary = {
        proposalId: proposal.id,
        title: proposal.title,
        company: proposal.company,
        sourceKind: proposal.sourceKind,
        sourceUrl: proposal.sourceUrl,
        requirementsCount: proposal.requirements.length,
        ...(approval ? { approvalRequestId: approval.id } : { waitingForEarlierCard: true }),
        ...(duplicate ? { existingJob: duplicate } : {}),
        instruction:
          (duplicate
            ? "这个岗位看起来已保存过（见 existingJob）：请告诉用户，并说明接受会另存一份，拒绝则继续用已有的那份。"
            : "") +
          (requirements.length ? "" : "原文没有写岗位要求：请如实告诉用户，匹配前最好补充完整的岗位描述。") +
          (waits
            ? `这个岗位已排队，尚未保存：用户决定「${onCard.title}」的卡片后，宿主会自动显示它的卡片，重启后也会。` +
              "不要为它再次调用本工具。还有别的岗位就继续逐个准备，然后说明共有几个岗位，请用户逐张决定。"
            : "宿主已显示接受、拒绝和自定义回答的待决策卡片。" +
              "请简要说明提取结果并等待用户通过卡片决定，不要要求用户输入确认短语。"),
      };
      return {
        content: [{ type: "text", text: JSON.stringify(summary) }],
        details: summary,
      };
    },
  };
}

/**
 * A correction takes the place of its first version, and what is replaced is gone. So one needs more
 * than a common title ("产品经理", twice, without a company) or one requirement every job has: the
 * posting text is the same, or most requirements are. One text can hold several jobs.
 */
function isSameJob(
  left: JdProposal,
  right: { rawText: string; title: string; company?: string; requirements: JdProposalRequirement[] },
): boolean {
  const text = (value: string) => value.replace(/\s+/gu, "");
  const alike = (a: string, b: string) => text(a).includes(text(b)) || text(b).includes(text(a));
  const shared = left.requirements.filter((mine) =>
    right.requirements.some((other) => text(mine.text) === text(other.text))).length;
  const fewer = Math.min(left.requirements.length, right.requirements.length);
  const sameText = alike(left.rawText, right.rawText);
  if (left.title.trim() === right.title.trim() && left.company === (right.company ?? null)) {
    return sameText || shared * 2 > fewer || (fewer === 0 && left.company !== null);
  }
  return sameText && (fewer === 0 ? alike(left.title, right.title) : shared * 2 > fewer);
}
