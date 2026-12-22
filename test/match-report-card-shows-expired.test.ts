import assert from "node:assert/strict";
import test from "node:test";

import { loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

registerSfc(["MatchReportCard"]);

const report = (expired: boolean) => ({
  reportId: "r1", jdId: "jd-1", jdTitle: "后端开发工程师", jdCompany: "星河科技", finalScore: 82, displayScore: 82,
  tier: "good", scoreConfidence: "high", dimensions: [], highlights: [], gaps: [],
  coverageRatio: 1, evidenceCompleteness: 1, modelId: "m", scorerVersion: "1",
  generatedAt: "2026-12-22T13:30:00.000Z", expired,
});

// The panel marked an outdated report, but the card in the chat kept showing its score as current.
test("the match card in the chat marks an outdated report like the panel does", async () => {
  const card = await loadComponent("MatchReportCard");
  const outdated = mountSfc(card, { report: report(true) }).root;
  assert.deepEqual(outdated.byClass("match-expired-badge").map((node) => node.text), ["已失效"]);
  assert.match(outdated.text, /后端开发工程师/u);
  const current = mountSfc(card, { report: report(false) }).root;
  assert.deepEqual(current.byClass("match-expired-badge"), []);
  assert.doesNotMatch(current.text, /已失效/u);
});
