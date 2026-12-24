import { isDeepStrictEqual } from "node:util";

import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { JdReader } from "../api/types.js";
import { ApprovalManager } from "../approvals/approval-manager.js";
import { jdSaveCard } from "../jd/approval-draft.js";
import { findDuplicateJd } from "../jd/duplicates.js";
import { jobRequirements, type ClassifiedRequirement } from "../jd/job-requirements.js";
import { JdProposalStore } from "../jd/proposal-store.js";
import { correctedJob } from "../jd/same-job.js";
import { normalizeJdSourceUrl } from "../jd/source.js";
import type { JdProposal } from "../jd/types.js";
import { hostJobTexts, type HostJobText, type JobTextSources } from "./jd-import-source.js";

const requirementSchema = Type.Object({
  text: Type.String({ minLength: 1, maxLength: 2000, description: "原文里的那一条。写开头十来个字即可，宿主补全整条" }),
  category: Type.Optional(Type.String({
    maxLength: 100,
    description: "qualification 资质门槛 / responsibility 职责 / technology 技术 / domain 业务领域 / soft_skill 软技能",
  })),
  importance: Type.Optional(Type.Union([Type.Literal("low"), Type.Literal("medium"), Type.Literal("high")])),
  keywords: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 100 }), { maxItems: 20 })),
});

const parameters = Type.Object({
  proposalId: Type.Optional(Type.String({
    maxLength: 100, description: "只在修改卡片上已有的一个岗位时传，用之前返回的值；正文沿用，其余参数只写要改的",
  })),
  source: Type.Optional(Type.Union([Type.Literal("message"), Type.Literal("page"), Type.Literal("link")], {
    description: "正文在哪里，由宿主原样取出：message 用户发来的文字，page 内置浏览器当前网页，link 用户给的公开 HTTPS 链接",
  })),
  sourceUrl: Type.Optional(Type.String({ maxLength: 4096, description: "source=link 时的链接" })),
  title: Type.Optional(Type.String({
    minLength: 1, maxLength: 300,
    description: "岗位名称，照抄原文。一段文字里有几个岗位时，不传就准备全部",
  })),
  company: Type.Optional(Type.String({ maxLength: 300, description: "原文没有写就省略" })),
  location: Type.Optional(Type.String({ maxLength: 300, description: "原文没有写就省略" })),
  requirements: Type.Optional(Type.Array(requirementSchema, {
    maxItems: 50, description: "对原文要求的分类，可以省略；不要写原文没有的要求",
  })),
  rawText: Type.Optional(Type.String({
    maxLength: 50_000, description: "只在正文来自附件或图片时传，逐字照抄；其他情况用 source",
  })),
  sourceKind: Type.Optional(Type.Union(
    [Type.Literal("manual"), Type.Literal("pasted"), Type.Literal("browser"), Type.Literal("imported")],
    { description: "只和 rawText 一起用；附件用 imported" },
  )),
});

export function createPrepareJdImportTool(
  proposalStore: JdProposalStore,
  approvalManager: ApprovalManager,
  jobs?: Pick<JdReader, "listJds">,
  sources: JobTextSources = {},
): AgentTool<typeof parameters> {
  return {
    name: "prepare_jd_import",
    label: "准备保存岗位描述",
    description:
      "用户给出岗位描述或链接，要保存、匹配或据此写简历时调用。" +
      "正文由宿主从 source 指明的地方取，不要抄进参数；你只补充名称、公司和分类，没把握就省略，宿主会从原文识别。" +
      "宿主显示一张确认卡片，用户接受前不会写入本机 JD 库；几个岗位在同一张卡片上，由用户勾选。" +
      "要修改卡片上的岗位时传它的 proposalId 和改好的 title、company 等，会替换原来那条。",
    parameters,
    execute: async (_toolCallId, params, signal) => {
      const before = proposalStore.undecided();
      const edited = params.proposalId ? before.find(({ id }) => id === params.proposalId) : undefined;
      if (params.proposalId && !edited) {
        throw new Error("这个岗位已经不在卡片上了。用户还要保存它时，不传 proposalId 重新准备");
      }
      const texts = params.rawText?.trim()
        ? [givenText(params.rawText, params.sourceKind, params.sourceUrl)]
        : edited ? [textOf(edited)] : await hostJobTexts({
          source: params.source ?? "message", title: params.title, company: params.company, sourceUrl: params.sourceUrl,
        }, sources, signal);
      const saved = (await jobs?.listJds({ limit: 500, includeArchived: true }, signal))?.items ?? [];
      // Names and classes the model gave belong to one job, not to each of several.
      const own = texts.length === 1 ? { ...params, requirements: params.requirements ?? edited?.requirements } : {};
      const drafts = texts.map((text) => draftOf(text, own));
      // The jobs of one call are different jobs, however alike: each corrects another one, or none.
      const open = [...before];
      const prepared = drafts.map((draft) => {
        const corrected = edited ?? correctedJob(open, draft);
        if (corrected) open.splice(open.findIndex(({ id }) => id === corrected.id), 1);
        const duplicate = findDuplicateJd(draft, saved);
        return { ...keep(proposalStore, draft, duplicate, corrected), notice: draft.notice };
      });
      const onCard = proposalStore.undecided();
      const approval = await approvalManager.request(...jdSaveCard(onCard));
      const results = prepared.map(resultOf);
      const summary = {
        ...(results.length === 1 ? results[0] : { jobs: results }),
        approvalRequestId: approval.id,
        jobsOnCard: onCard.length,
        instruction: instructionFor(prepared, onCard.length),
      };
      return { content: [{ type: "text", text: JSON.stringify(summary) }], details: summary };
    },
  };
}

type Draft = Omit<HostJobText, "kind" | "title" | "company" | "location"> & Pick<HostJobText, "kind"> & {
  title: string; company: string | null; location: string | null; requirements: JdProposal["requirements"];
};

function givenText(rawText: string, kind: HostJobText["kind"] | undefined, sourceUrl: string | undefined): HostJobText {
  return { rawText, kind: kind ?? "pasted", sourceUrl: normalizeJdSourceUrl(sourceUrl) };
}

function textOf({ rawText, title, company, location, sourceKind, sourceUrl }: JdProposal): HostJobText {
  return { rawText, title, kind: sourceKind, sourceUrl, ...(company ? { company } : {}), ...(location ? { location } : {}) };
}

function draftOf(
  text: HostJobText,
  given: { title?: string; company?: string; location?: string; requirements?: ClassifiedRequirement[] | undefined },
): Draft {
  const title = given.title?.trim() || text.title;
  if (!title) throw new Error("没有认出岗位名称。请照抄原文里的名称传入 title；原文没有写就问用户");
  return {
    ...text, title, company: given.company?.trim() || text.company || null,
    location: given.location?.trim() || text.location || null,
    requirements: jobRequirements(text.rawText, given.requirements),
  };
}

/** A correction takes the place of the job it corrects; everything else joins the card. */
function keep(
  store: JdProposalStore, draft: Draft, duplicate: JdProposal["duplicate"], corrected: JdProposal | undefined,
): JdProposal {
  if (corrected && isUnchanged(corrected, draft, duplicate)) return corrected;
  const undecided = store.undecided();
  const job: Parameters<JdProposalStore["create"]> = [
    draft.rawText, draft.title, draft.company, null, draft.requirements,
    { kind: draft.kind, url: draft.sourceUrl }, { location: draft.location, duplicate: duplicate ?? null },
  ];
  const first = undecided.length === 0 || corrected?.id === undecided[0]!.id;
  return first ? store.create(...job) : store.wait(job, corrected?.id);
}

/** Prepared once more as it is: it stays the same job, and unticked if the user has unticked it. */
function isUnchanged(job: JdProposal, draft: Draft, duplicate: JdProposal["duplicate"]): boolean {
  const { rawText, title, company, location, requirements } = draft;
  return isDeepStrictEqual(
    [job.rawText, job.title, job.company, job.location, job.requirements, job.sourceKind, job.sourceUrl, job.duplicate],
    [rawText, title, company, location, requirements, draft.kind, draft.sourceUrl ?? null, duplicate ?? null],
  );
}

function resultOf({ notice, ...job }: JdProposal & { notice?: string | undefined }) {
  return {
    proposalId: job.id, title: job.title, company: job.company, location: job.location,
    sourceKind: job.sourceKind, sourceUrl: job.sourceUrl, requirementsCount: job.requirements.length,
    ...(job.duplicate ? { existingJob: job.duplicate } : {}), ...(notice ? { notice } : {}),
  };
}

function instructionFor(jobs: Array<JdProposal & { notice?: string | undefined }>, onCard: number): string {
  return (jobs.some(({ duplicate }) => duplicate?.withoutText)
    ? "已有的那份（existingJob.withoutText）是记投递时建的，还没有岗位描述：请用户在「找岗位 → 我的岗位」打开它，点「编辑岗位」把描述贴进去，这样投递记录才会用上；接受会另存一份，投递记录仍然连着空的那份。" : "") +
    (jobs.some(({ duplicate }) => duplicate && !duplicate.withoutText)
    ? "有岗位看起来已保存过（见 existingJob）：请告诉用户，接受会另存一份，不需要就继续用已有的那份。" : "") +
    (jobs.some(({ requirements }) => !requirements.length)
      ? "原文没有写岗位要求的，请如实告诉用户，匹配前最好补充完整的岗位描述。" : "") +
    (jobs.some(({ notice }) => notice) ? "notice 里的话要如实告诉用户。" : "") +
    (onCard > 1
      ? `卡片上现在有 ${onCard} 个岗位，用户勾选后一次保存，尚未保存。还有别的岗位就继续准备，会加到同一张卡片。`
      : "宿主已显示确认卡片，尚未保存。") +
    "请用一两句话说明识别到的岗位，等用户在卡片上决定，不要要求用户输入确认短语。";
}
