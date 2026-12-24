import assert from "node:assert/strict";
import test from "node:test";

import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";
import { analysisArguments, localData } from "./support/match-report-fixture.js";
import { loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";
import { reportTime } from "../src/desktop/renderer/src/job-assets/match-report-labels.js";

// The card turned to 已失效, but the Agent went on quoting the old score, and neither the card
// nor the panel offered a way to a new report.
registerSfc(["MatchReportCard", "MatchReportPanel"]);
test.after(removeConversationRunFiles);

const { fauxToolCall } = await import("@earendil-works/pi-ai/providers/faux");
const { AgentContextFactory } = await import("../src/desktop/main/agent-context-factory.js");
const { MatchReportStore } = await import("../src/match/report-store.js");
const { resolveHostCoverage, presentMatchResult } = await import("../src/match/score-trust.js");
const { createPrepareMatchAnalysisTool } = await import("../src/tools/prepare-match-analysis.js");

type LocalData = ReturnType<typeof localData>;

/** One running app with a report in its only chat; `ask` returns what the model got last. */
async function chatWithReport(data: LocalData, reports = 1) {
  const store = newConversationStore();
  store.matchReports.connect(data);
  const matchReportStore = new MatchReportStore();
  let seen = "";
  const analysis = () => reply(
    fauxToolCall("prepare_match_analysis", analysisArguments(data)), { stopReason: "toolUse" },
  );
  const { faux, agent } = fauxAgent([], {
    tools: [createPrepareMatchAnalysisTool(data.jds, data.experiences, matchReportStore) as never],
  });
  const runtime = conversationRuntime(() => ({}), store);
  AgentContextFactory.prototype.create = function (this: unknown, id: string) {
    const context = contextFor(agent, { matchReportStore });
    (this as { dependencies: { events: { subscribe(id: string, context: object): void } } })
      .dependencies.events.subscribe(id, context);
    return context as never;
  };
  const { id } = await store.create();
  const match = async () => {
    faux.setResponses([await analysis()(), reply("匹配度中等。")] as never);
    await runtime.prompt({ conversationId: id, text: "帮我匹配这个岗位" });
  };
  for (let index = 0; index < reports; index += 1) await match();
  const ask = async (text: string) => {
    faux.setResponses([async (context: { messages: Array<{ role: string; content: unknown }> }) => {
      seen = JSON.stringify(context.messages.findLast(({ role }) => role === "user")!.content);
      return reply("好的。")();
    }] as never);
    const detail = await runtime.prompt({ conversationId: id, text });
    return { seen, detail };
  };
  return { ask, match, store, id };
}

const CHANGES: Record<string, { change: (data: LocalData) => void; reason: string; told: RegExp }> = {
  "an experience changed": {
    change: (data) => { data.rewrite(); }, reason: "experience_changed", told: /experience used in it was changed/u,
  },
  "the job changed": {
    change: (data) => { data.jd.requirementText = "精通 Svelte"; }, reason: "jd_changed", told: /job was changed/u,
  },
  "the job was deleted": {
    change: (data) => { data.failures.jd = new Error("JD jd-1 不存在"); }, reason: "jd_deleted", told: /job was deleted/u,
  },
};

for (const [name, { change, reason, told }] of Object.entries(CHANGES)) {
  test(`the Agent is told once that a report is outdated because ${name}`, async () => {
    const data = localData();
    const { ask, store, id } = await chatWithReport(data);
    assert.doesNotMatch((await ask("谢谢")).seen, /outdated_match_reports/u, "nothing to tell while it is current");
    change(data);
    const { seen, detail } = await ask("这个岗位我该投吗？");
    assert.match(seen, /outdated_match_reports/u);
    assert.match(seen, told);
    assert.match(seen, /前端工程师/u);
    assert.equal(detail.messages.findLast(({ role }) => role === "user")!.content, "这个岗位我该投吗？",
      "the user sees only what was typed");
    assert.equal((await store.get(id)).matchReports![0]!.expiredReason, reason);
    assert.doesNotMatch((await ask("好")).seen, /outdated_match_reports/u, "told once is enough");
  });
}

test("a report that already has a newer one for the same job is not mentioned", async () => {
  const data = localData();
  const { ask, match } = await chatWithReport(data);
  data.rewrite();
  await match();
  assert.doesNotMatch((await ask("谢谢")).seen, /outdated_match_reports/u);
});

const report = (overrides: object) => ({
  reportId: "r1", jdId: "jd-1", jdTitle: "后端开发工程师", jdCompany: "星河科技", finalScore: 82, displayScore: 82,
  tier: "good", scoreConfidence: "high", dimensions: [], highlights: [], gaps: [],
  coverageRatio: 1, evidenceCompleteness: 1, modelId: "m", scorerVersion: "1",
  generatedAt: "2026-12-22T13:30:00.000Z", expired: true, expiredReason: "jd_changed", ...overrides,
});

test("an outdated card says why and starts a new report without opening the old one", async () => {
  const calls: string[] = [];
  const listeners = {
    onOpen: (id: string) => calls.push(`open ${id}`), onRematch: () => calls.push("rematch"),
  };
  const card = await loadComponent("MatchReportCard");
  const { root } = mountSfc(card, { report: report({}), ...listeners });
  assert.match(root.text, /岗位内容已修改/u);
  const buttons = root.byTag("button");
  assert.deepEqual(buttons.flatMap((button) => button.byTag("button").slice(1)), [], "no button inside a button");
  buttons.find((button) => /重新匹配/u.test(button.text))!.props.onClick();
  buttons.find((button) => /后端开发工程师/u.test(button.text))!.props.onClick();
  assert.deepEqual(calls, ["rematch", "open r1"]);

  const deleted = mountSfc(card, { report: report({ expiredReason: "jd_deleted" }), ...listeners }).root;
  assert.match(deleted.text, /岗位已删除/u);
  assert.doesNotMatch(deleted.text, /重新匹配/u, "a deleted job cannot be matched again");
  const current = mountSfc(card, { report: report({ expired: false, expiredReason: undefined }), ...listeners }).root;
  assert.doesNotMatch(current.text, /重新匹配/u);
  const busy = mountSfc(card, { report: report({}), busy: true, ...listeners }).root;
  assert.equal(busy.byTag("button").find((button) => /重新匹配/u.test(button.text))!.props.disabled, true);
});

test("the panel offers a new report, and a resume only from a current one", async () => {
  const calls: string[] = [];
  const listeners = { onGenerate: () => calls.push("generate"), onRematch: () => calls.push("rematch"),
    onApply: () => calls.push("apply") };
  const panel = await loadComponent("MatchReportPanel");
  const labels = (root: { byTag(tag: string): Array<{ text: string }> }) =>
    root.byTag("button").map((button) => button.text.trim());
  const outdated = mountSfc(panel, { data: report({}), ...listeners }).root;
  assert.match(outdated.text, /岗位内容已修改/u);
  assert.deepEqual(labels(outdated), ["重新匹配"]);
  outdated.byTag("button")[0]!.props.onClick();
  const current = mountSfc(panel, { data: report({ expired: false, expiredReason: undefined }), ...listeners }).root;
  assert.deepEqual(labels(current), ["重新匹配", "基于此报告生成简历", "去投递"]);
  assert.match(current.text, /没有找到/u, "a report without any evidence says so");
  current.byTag("button")[1]!.props.onClick();
  current.byTag("button")[2]!.props.onClick();
  assert.deepEqual(calls, ["rematch", "generate", "apply"]);
  assert.deepEqual(labels(mountSfc(panel, { data: report({ expiredReason: "jd_deleted" }), ...listeners }).root), []);
});

test("a job without requirements never gives a report that looks precise", () => {
  const coverage = resolveHostCoverage({
    requirementIds: [], highlights: [], claimedCoverageRatio: 1, claimedEvidenceCompleteness: 1,
  });
  assert.equal(coverage.evidenceCompleteness, 0);
  assert.equal(presentMatchResult(87.3, coverage.evidenceCompleteness).confidence, "low");
});

test("the report shows its time on the user's clock, not in UTC", () => {
  const before = process.env.TZ;
  process.env.TZ = "Asia/Shanghai";
  try {
    assert.match(reportTime("2026-12-22T14:58:21.000Z"), /22:58/u);
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
});
