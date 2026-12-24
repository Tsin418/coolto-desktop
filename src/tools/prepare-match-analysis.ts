import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { ExperienceReader, JdReader } from "../api/types.js";
import { JOB_WITHOUT_TEXT } from "../jd/job-without-text.js";
import type { MatchReportExperienceReference } from "../match/types.js";
import { buildMatchReport } from "../match/report-builder.js";
import { jdRequirementsHash } from "../match/report-freshness.js";
import { MatchReportStore } from "../match/report-store.js";
import { bindMatchToRequirements } from "../match/requirement-binding.js";
import type { DimensionInput } from "../match/scorer.js";
import {
  MATCH_SCORER_VERSION,
  presentMatchResult,
  resolveHostCoverage,
} from "../match/score-trust.js";
import { validateMatchEvidence } from "./match-highlight-evidence.js";

const dimensionKeySchema = Type.Union([
  Type.Literal("skills"),
  Type.Literal("experience"),
  Type.Literal("education"),
  Type.Literal("overallImpression"),
]);

const severitySchema = Type.Union([
  Type.Literal("must_have"),
  Type.Literal("preferred"),
  Type.Literal("optional"),
]);

/** The host fills in the JD's own text and importance, so the model may leave them out. */
const requirementTextSchema = Type.Optional(Type.String({
  maxLength: 2000,
  description: "可省略；报告始终显示该 requirementId 在 JD 中的原文。",
}));
/** prepare_jd_import saves up to 50 requirements; a report must be able to name all of them. */
const MAX_REQUIREMENTS = 50;

const evidenceSchema = Type.Object({
  experienceId: Type.String({ minLength: 1 }),
  revisionId: Type.String({ minLength: 1 }),
  revisionContentHash: Type.String({ minLength: 1 }),
  sourceQuote: Type.String({ minLength: 1, maxLength: 1000 }),
});

const dimensionSchema = Type.Object({
  dimension: dimensionKeySchema,
  score: Type.Number({ minimum: 0, maximum: 100 }),
  rationale: Type.String({ minLength: 1, maxLength: 500 }),
});

const highlightSchema = Type.Object({
  requirementId: Type.String({ minLength: 1 }),
  requirementText: requirementTextSchema,
  summary: Type.String({ minLength: 1, maxLength: 500 }),
  evidence: Type.Array(evidenceSchema, { minItems: 1, maxItems: 10 }),
});

const gapSchema = Type.Object({
  requirementId: Type.String({ minLength: 1 }),
  requirementText: requirementTextSchema,
  severity: Type.Optional(severitySchema),
  explanation: Type.String({ minLength: 1, maxLength: 500 }),
  suggestion: Type.String({ minLength: 1, maxLength: 500 }),
});

const usedExperienceSchema = Type.Object({
  experienceId: Type.String({ minLength: 1 }),
  revisionId: Type.String({ minLength: 1 }),
  contentHash: Type.String({ minLength: 1 }),
});

const parameters = Type.Object({
  jdId: Type.String({
    minLength: 1,
    description: "目标 JD 的 ID，必须来自已保存的 JD（search_jds / get_jd 返回值）。",
  }),
  dimensions: Type.Array(dimensionSchema, {
    minItems: 4,
    maxItems: 4,
    description: "必须包含全部 4 个维度：skills、experience、education、overallImpression。分数 0–100，必须如实评分，不得虚高。",
  }),
  highlights: Type.Array(highlightSchema, {
    minItems: 0,
    maxItems: MAX_REQUIREMENTS,
    description:
      "强匹配项，每条必须有至少一条原文引用证据；证据的经历与版本必须已列入 usedExperiences，sourceQuote 必须逐字摘自该版本正文。没有满足的要求时传空数组。",
  }),
  gaps: Type.Array(gapSchema, {
    minItems: 0,
    maxItems: MAX_REQUIREMENTS,
    description:
      "未满足或不足的岗位要求。JD 的每个必须项都要出现在 highlights 或 gaps 中，否则宿主拒绝；" +
      "severity 以 JD 为准，可省略。没有缺口时传空数组。",
  }),
  usedExperiences: Type.Array(usedExperienceSchema, {
    minItems: 0,
    maxItems: 50,
    description: "本次分析中读取过的经历 ID 和版本，用于失效检测。",
  }),
  coverageRatio: Type.Number({
    minimum: 0,
    maximum: 1,
    description:
      "岗位要求覆盖比例（0–1）自评。宿主会按 highlights 与 JD requirementIds 重算，且不会采用高于宿主结果的声称值。",
  }),
  evidenceCompleteness: Type.Number({
    minimum: 0,
    maximum: 1,
    description:
      "证据完整度（0–1）自评。宿主按带原文引用的亮点占比重算，且不会采用高于宿主结果的声称值；信息不足时不得虚报高精度。",
  }),
});

export interface PrepareMatchAnalysisOptions {
  /**
   * Local BYO model id / config name recorded on the report (no secrets). A conversation
   * outlives changes in Settings, so the desktop app passes a reader.
   */
  modelId?: string | (() => string);
}

export function createPrepareMatchAnalysisTool(
  jdReader: JdReader,
  experienceReader: ExperienceReader,
  matchReportStore: MatchReportStore,
  options: PrepareMatchAnalysisOptions = {},
): AgentTool<typeof parameters> {
  const currentModelId = () =>
    (typeof options.modelId === "function" ? options.modelId() : options.modelId)?.trim() || "local-byo";

  return {
    name: "prepare_match_analysis",
    label: "生成匹配分析报告",
    description:
      "用户要求将简历与 JD 比对时调用。必须先用 get_jd 确认 jdId，并用 get_experience 读取相关经历后再调用本工具。" +
      "所有 highlights 必须有原文引用，不得编造。分数须如实评分，不得虚高。" +
      "匹配分为相对参考、非录用概率；信息不足时不得虚报覆盖率或高精度。" +
      "宿主会重算 coverageRatio / evidenceCompleteness，并记录本机模型名与规则版本。",
    parameters,
    execute: async (_toolCallId, params, signal) => {
      const jd = await jdReader.getJd(params.jdId, signal);
      if (!jd.requirements.length && !jd.rawText.trim()) throw new Error(JOB_WITHOUT_TEXT);

      const jdRef = {
        jdId: jd.id,
        jdHash: jd.jdHash,
        requirementsHash: jdRequirementsHash(jd.requirements),
        requirementIds: jd.requirements.map((r) => r.id),
      };

      const experienceRefs: MatchReportExperienceReference[] =
        params.usedExperiences.map((e) => ({
          experienceId: e.experienceId,
          revisionId: e.revisionId,
          contentHash: e.contentHash,
        }));

      const dimensionInputs: DimensionInput[] = params.dimensions.map((d) => ({
        dimension: d.dimension,
        score: d.score,
        rationale: d.rationale,
      }));

      const { highlights, gaps } = bindMatchToRequirements(
        jd.requirements, params.highlights, params.gaps,
      );
      await validateMatchEvidence(experienceReader, experienceRefs, highlights, signal);

      const hostCoverage = resolveHostCoverage({
        requirementIds: jdRef.requirementIds,
        highlights,
        claimedCoverageRatio: params.coverageRatio,
        claimedEvidenceCompleteness: params.evidenceCompleteness,
      });

      const report = buildMatchReport(
        {
          dimensions: dimensionInputs,
          highlights,
          gaps,
          coverageRatio: hostCoverage.coverageRatio,
          evidenceCompleteness: hostCoverage.evidenceCompleteness,
        },
        jdRef,
        experienceRefs,
        {
          modelId: currentModelId(),
          scorerVersion: MATCH_SCORER_VERSION,
          generatedAt: new Date().toISOString(),
        },
      );

      matchReportStore.add(report, jd.title, jd.company);

      // Same rounding and tier as the card, so the reply cannot quote a different score.
      const shown = presentMatchResult(report.finalScore, report.evidenceCompleteness);
      const summary = {
        reportId: report.id,
        jdTitle: jd.title,
        jdCompany: jd.company,
        displayScore: shown.displayScore,
        scoreConfidence: shown.confidence,
        tier: shown.tier,
        highlightsCount: report.highlights.length,
        gapsCount: report.gaps.length,
        coverageRatio: report.coverageRatio,
        evidenceCompleteness: report.evidenceCompleteness,
        scorerVersion: report.meta.scorerVersion,
        modelId: report.meta.modelId,
        disclaimer: "相对参考，非录用概率",
        instruction:
          "宿主已收到匹配报告，卡片显示在你这条回复的下方，不要说成“上方”。请用 1–2 句话概括主要结论，明确说明分数为相对参考、非录用概率；不要重复罗列所有亮点和缺口。信息不足时说明置信度有限。",
      };

      return {
        content: [{ type: "text", text: JSON.stringify(summary) }],
        details: summary,
      };
    },
  };
}
