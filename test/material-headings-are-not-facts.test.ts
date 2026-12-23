import assert from "node:assert/strict";
import test from "node:test";

import { localDay } from "../src/desktop/main/experience-library/experience-material-committer.js";
import {
  offeredEvidenceCandidates, structuralEvidenceCandidates, writableEvidenceCandidates,
} from "../src/resume/quality/evidence-candidates.js";
import { workUnitGroupingAction } from "../src/resume/workspace/work-unit-map.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

const CONTENT = [
  "【亮点】搭建 1 个投放看板，覆盖 5 个渠道", "【我自己的小标题】", "",
  "【材料沉淀：我的简历。最终版 v2.pdf｜2026-12-22】", "", "【用户补充】",
  "每周和投放同学开 1 次复盘会，说明 5 个渠道的差异", "【获奖】投放周报被采纳 3 次", "", "【第 2 页】", "写了 12 份周报",
].join("\n");

async function source(evidenceSplit?: "sentences-v2" | "sentences-v3") {
  const { ready } = await createReadySaveFixture();
  const first = ready.sourceSnapshot.experiences[0]!;
  const snapshot = { ...ready.sourceSnapshot, evidenceSplit, experiences: [{ ...first, content: CONTENT }] };
  return { ready, snapshot: snapshot as never, experienceId: first.id };
}

// Facts given in a chat are kept below the experience, under headings of the app. The next resume
// got these headings as facts: they had to be grouped, and were printed as bullets, such as
// "【材料沉淀：对话补充材料｜2026-12-22】".
test("the headings the app puts above added material are not offered as facts for a resume", async () => {
  for (const split of ["sentences-v3", "sentences-v2", undefined] as const) {
    const { snapshot } = await source(split);
    const expected = ["【亮点】搭建 1 个投放看板，覆盖 5 个渠道", "【我自己的小标题】",
      "每周和投放同学开 1 次复盘会，说明 5 个渠道的差异", "【获奖】投放周报被采纳 3 次", "写了 12 份周报"];
    for (const read of [offeredEvidenceCandidates, writableEvidenceCandidates]) {
      assert.deepEqual(read(snapshot).map((entry) => entry.sourceQuote), expected);
    }
  }
});

test("they need no place in the grouping, and a draft that already cites one stays readable", async () => {
  const { ready, snapshot } = await source("sentences-v2");
  const items = ready.structure.sections.flatMap((section) => section.items);
  const action = workUnitGroupingAction({ ...ready, sourceSnapshot: snapshot,
    itemTiers: Object.fromEntries(items.map((item) => [item.id, "main"])),
    workUnitMap: { version: "work-units-v1", sourceFingerprint: "f", status: "pending", units: [] } } as never)!;
  const texts = action.itemTargets.flatMap((target) => target.evidence.map((entry) => entry.text)).join("\n");
  assert.match(texts, /写了 12 份周报/u);
  assert.doesNotMatch(texts, /材料沉淀|用户补充|第 2 页/u);
  assert.ok(structuralEvidenceCandidates(snapshot).some((entry) => entry.sourceQuote === "【用户补充】"));
});

// Shortly after midnight in China the heading named the day before.
test("the heading names the day of the user, not the day in Greenwich", () => {
  const at = new Date(2026, 11, 23, 0, 39);
  assert.equal(localDay(at.toISOString()), "2026-12-23");
});
