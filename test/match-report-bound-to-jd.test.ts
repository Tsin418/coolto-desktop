import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import type { ExperienceReader, JdReader, JdRecord, JdRequirement } from "../src/api/types.js";
import { createMatchEmitter } from "../src/desktop/main/match-emitter.js";
import { MatchReportStore } from "../src/match/report-store.js";
import { scoreToTier } from "../src/match/scorer.js";
import { createPrepareMatchAnalysisTool } from "../src/tools/prepare-match-analysis.js";

const content = "主导 React 组件开发";
const hash = createHash("sha256").update(content).digest("hex");

function requirement(id: string, text: string, overrides: Partial<JdRequirement>): JdRequirement {
  return {
    id, text, category: "skill", importance: "high", keywords: [], weight: null,
    v2Importance: "must_have", v2Category: null, ...overrides,
  };
}

const DEFAULT_REQUIREMENTS = [
  requirement("req-1", "5年前端经验", {}),
  requirement("req-2", "精通 React", { v2Importance: "preferred" }),
];

function setup(requirements: JdRequirement[] = DEFAULT_REQUIREMENTS) {
  const jd = {
    id: "jd-1", title: "前端工程师", company: "A", jdHash: "h", requirements,
  } as JdRecord;
  const jds = { getJd: async () => jd } as unknown as JdReader;
  const experiences = {
    getExperience: async (id: string) => ({
      id, status: "active", syncStatus: "clean", deletedAt: null, currentRevisionId: "rev-1",
      currentRevision: { id: "rev-1", experienceId: id, content, revisionHash: hash },
    }),
  } as unknown as ExperienceReader;
  const store = new MatchReportStore();
  const tool = createPrepareMatchAnalysisTool(jds, experiences, store);
  const run = (overrides: Record<string, unknown>) =>
    tool.execute("call", { ...BASE, ...overrides } as never);
  return { store, run, report: () => store.getLatest()!.report };
}

const highlight = (requirementId: string, requirementText = "x") => ({
  requirementId, requirementText, summary: "s",
  evidence: [{
    experienceId: "exp-1", revisionId: "rev-1", revisionContentHash: hash, sourceQuote: content,
  }],
});
const gap = (requirementId: string, severity = "optional", requirementText = "x") => ({
  requirementId, requirementText, severity, explanation: "e", suggestion: "s",
});
const dimensions = (skills: number, others: number) => [
  { dimension: "skills", score: skills, rationale: "r" },
  { dimension: "experience", score: others, rationale: "r" },
  { dimension: "education", score: others, rationale: "r" },
  { dimension: "overallImpression", score: others, rationale: "r" },
];
const BASE = {
  jdId: "jd-1", dimensions: dimensions(80, 70),
  highlights: [highlight("req-2")], gaps: [gap("req-1")],
  usedExperiences: [{ experienceId: "exp-1", revisionId: "rev-1", contentHash: hash }],
  coverageRatio: 1, evidenceCompleteness: 1,
};

test("the report shows the JD's own requirement text, not the model's wording", async () => {
  const { run, report } = setup();
  await run({
    highlights: [highlight("req-2", "精通 Rust 与 Kubernetes")],
    gaps: [gap("req-1", "must_have", "10年后端经验")],
  });
  assert.equal(report().highlights[0]!.requirementText, "精通 React");
  assert.equal(report().gaps[0]!.requirementText, "5年前端经验");
});

test("requirement text and severity may be left to the host", async () => {
  const { run, report } = setup();
  const { requirementText: _h, ...bareHighlight } = highlight("req-2");
  const { requirementText: _g, severity: _s, ...bareGap } = gap("req-1");
  await run({ highlights: [bareHighlight], gaps: [bareGap] });
  assert.equal(report().highlights[0]!.requirementText, "精通 React");
  assert.equal(report().gaps[0]!.severity, "must_have");
});

test("gap severity follows the JD, including JDs that only store the older importance", async () => {
  const { run, report } = setup([
    requirement("req-1", "A", {}),
    requirement("req-2", "B", { v2Importance: null, importance: "medium" }),
    requirement("req-3", "C", { v2Importance: null, importance: "low" }),
    requirement("req-4", "D", { v2Importance: null, importance: "high" }),
  ]);
  await run({ highlights: [], gaps: [
    gap("req-1", "optional"), gap("req-2", "must_have"), gap("req-3", "must_have"), gap("req-4"),
  ] });
  assert.deepEqual(report().gaps.map((item) => item.severity),
    ["must_have", "preferred", "optional", "must_have"]);
});

test("requirements the JD does not contain are refused", async () => {
  for (const overrides of [
    { highlights: [highlight("req-2"), highlight("req-other-jd")] },
    { gaps: [gap("req-1"), gap("made-up")] },
  ]) {
    const { store, run } = setup();
    await assert.rejects(run(overrides), /req-other-jd|made-up/u);
    assert.equal(store.size(), 0);
  }
});

test("a must-have requirement cannot be silently left out", async () => {
  const { store, run } = setup();
  await assert.rejects(run({ gaps: [] }), /5年前端经验/u);
  assert.equal(store.size(), 0);
});

test("a JD with many must-have requirements can still be reported in full", () => {
  const tool = createPrepareMatchAnalysisTool(
    {} as JdReader, {} as ExperienceReader, new MatchReportStore(),
  );
  const properties = tool.parameters.properties as Record<string, { maxItems?: number }>;
  // prepare_jd_import accepts up to 50 requirements.
  assert.ok((properties.gaps?.maxItems ?? 0) >= 50);
  assert.ok((properties.highlights?.maxItems ?? 0) >= 50);
});

function shownCard(store: MatchReportStore) {
  let data: { displayScore: number; tier: string } | undefined;
  createMatchEmitter({
    isDestroyed: () => false,
    send: (_channel: string, payload: { event: { data: typeof data } }) => {
      data = payload.event.data;
    },
  } as never, store, { matchReports: { add: async () => undefined } } as never)("conversation");
  return data!;
}

for (const [name, scores, evidenceCompleteness, displayed] of [
  ["low", dimensions(72, 65), 0.2, 70], // weighted 67.8
  ["medium", dimensions(92, 88), 0.5, 90], // weighted 89.6
] as const) {
  test(`tier matches the displayed score with ${name} evidence, on the card and in the reply`, async () => {
    const { store, run } = setup();
    const result = await run({ dimensions: scores, evidenceCompleteness });
    const card = shownCard(store);
    assert.equal(card.displayScore, displayed);
    assert.equal(card.tier, scoreToTier(displayed));
    const summary = result.details as { tier: string; displayScore: number; finalScore?: number };
    assert.equal(summary.displayScore, displayed);
    assert.equal(summary.tier, card.tier);
    assert.equal(summary.finalScore, undefined, "the model must not quote a second, different score");
  });
}
