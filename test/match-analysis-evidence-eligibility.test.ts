import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import type {
  ExperienceDetail,
  ExperienceReader,
  JdReader,
} from "../src/api/types.js";
import { MatchReportStore } from "../src/match/report-store.js";
import { createPrepareMatchAnalysisTool } from "../src/tools/prepare-match-analysis.js";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const contents: Record<string, string> = {
  "exp-active": "负责前端组件开发，主导 React 组件库建设",
  "exp-pending": "本地新增：完成 TypeScript 严格模式迁移",
  "exp-archived": "旧项目：主导 React 平台重构",
  "exp-conflict": "冲突版本：带领 React 团队",
  "exp-wide": "使用ＲＥＡＣＴ　开发组件库",
};

function experience(id: string): ExperienceDetail {
  const content = contents[id]!;
  return {
    id, category: "work", title: id, organization: null, role: null,
    location: null, startDate: null, endDate: null, tags: [],
    status: id === "exp-archived" ? "archived" : "active",
    currentRevisionId: `rev-${id}`,
    currentRevision: {
      id: `rev-${id}`, experienceId: id, content, source: "manual",
      revisionHash: hash(content), factBankStatus: "not_applicable",
      createdAt: "2026-07-24T00:00:00Z",
    },
    revisions: [], createdAt: "2026-07-24T00:00:00Z",
    updatedAt: "2026-07-24T00:00:00Z", entityVersion: 1, deletedAt: null,
    syncStatus: id === "exp-conflict" ? "conflict"
      : id === "exp-pending" ? "pending" : "clean",
  } as ExperienceDetail;
}

const experiences: ExperienceReader = {
  searchExperiences: async () => ({ items: [], nextCursor: null }),
  getExperience: async (id) => experience(id),
};

const jds: JdReader = {
  listJds: async () => ({ items: [], nextCursor: null }),
  getJd: async () => ({
    id: "jd-1", title: "前端", company: null, targetRole: null,
    sourceKind: "pasted", sourceUrl: null, rawText: "React",
    requirements: [{
      id: "req-1", text: "React", category: "skill", importance: "high",
      keywords: [], weight: null, v2Importance: "must_have", v2Category: null,
    }],
    jdHash: "h", requirementMapId: null, requirementsOrigin: "extracted",
    sourceThreadId: null, createdAt: "", updatedAt: "", entityVersion: 1,
    deletedAt: null,
  }),
};

const used = (id: string) => ({
  experienceId: id, revisionId: `rev-${id}`, contentHash: hash(contents[id]!),
});
const cite = (id: string, sourceQuote: string) => ({
  experienceId: id, revisionId: `rev-${id}`,
  revisionContentHash: hash(contents[id]!), sourceQuote,
});

function params(
  evidence: ReturnType<typeof cite>[],
  usedExperiences: ReturnType<typeof used>[],
) {
  return {
    jdId: "jd-1",
    dimensions: (["skills", "experience", "education", "overallImpression"] as const)
      .map((dimension) => ({ dimension, score: 90, rationale: "r" })),
    highlights: [{
      requirementId: "req-1", requirementText: "React", summary: "React 经验",
      evidence,
    }],
    gaps: [],
    usedExperiences,
    coverageRatio: 1,
    evidenceCompleteness: 1,
  };
}

function run(evidence: ReturnType<typeof cite>[], usedExperiences = [used("exp-active")]) {
  const store = new MatchReportStore();
  const tool = createPrepareMatchAnalysisTool(jds, experiences, store);
  return { store, result: tool.execute("call", params(evidence, usedExperiences)) };
}

test("evidence citing an archived experience missing from usedExperiences is rejected", async () => {
  const { store, result } = run([cite("exp-archived", "主导 React 平台重构")]);
  await assert.rejects(result, /highlights\[0\]\.evidence\[0\].*usedExperiences/u);
  assert.equal(store.size(), 0);
});

test("evidence citing a conflict experience is rejected even when listed as used", async () => {
  const { store, result } = run(
    [cite("exp-conflict", "带领 React 团队")],
    [used("exp-active"), used("exp-conflict")],
  );
  await assert.rejects(result, /conflict/u);
  assert.equal(store.size(), 0);
});

test("evidence quote invented outside the cited revision is rejected", async () => {
  const { store, result } = run([cite("exp-active", "带领 20 人团队完成 React 迁移")]);
  await assert.rejects(result, /highlights\[0\]\.evidence\[0\].*sourceQuote/u);
  assert.equal(store.size(), 0);
});

test("evidence revision must match the frozen usedExperiences revision and hash", async () => {
  const staleHash = { ...cite("exp-active", "主导 React 组件库建设"), revisionContentHash: hash("旧正文") };
  const staleRevision = { ...cite("exp-active", "主导 React 组件库建设"), revisionId: "rev-old" };
  for (const evidence of [staleHash, staleRevision]) {
    const { store, result } = run([evidence]);
    await assert.rejects(result, /highlights\[0\]\.evidence\[0\].*usedExperiences/u);
    assert.equal(store.size(), 0);
  }
});

test("verbatim quotes from active and pending revisions are accepted", async () => {
  const { store, result } = run(
    [cite("exp-active", "  主导 React 组件库建设 "), cite("exp-pending", "TypeScript 严格模式迁移")],
    [used("exp-active"), used("exp-pending")],
  );
  await result;
  assert.equal(store.size(), 1);
  assert.equal(store.getLatest()?.report.evidenceCompleteness, 1);
});

test("quotes match after the same NFKC normalization as education coursework", async () => {
  const { store, result } = run([cite("exp-wide", "使用REACT 开发组件库")], [used("exp-wide")]);
  await result;
  assert.equal(store.size(), 1);
});
