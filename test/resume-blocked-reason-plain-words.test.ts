import assert from "node:assert/strict";
import test from "node:test";

import type { ResumeGenerationBlockerCode } from "../src/resume/workspace/generation-readiness-types.js";
import { resumeBlockedReason } from "../src/resume/workspace/blocked-reason.js";
import { ResumeManualEditor } from "../src/resume/draft/manual-editor.js";
import { resumeGenerationReadiness } from "../src/resume/workspace/generation-readiness.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";
import { FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";
import { loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

// Save and Export stay disabled below the quality bar. The only reason given was the first host
// blocker in the button's tooltip, e.g. "版面尚未达标：page_underfilled", and no next step.
registerSfc(["ArtifactPanel", "ResumeToolbar"]);
const { setLocale } = await import("../src/desktop/renderer/src/i18n/locale.js");

const BLOCKER_CODES: Record<ResumeGenerationBlockerCode, true> = {
  layout_not_current: true, layout_not_qualified: true, item_tier_missing: true, bullet_count_too_low: true,
  item_empty: true, item_line_budget_shortfall: true, item_line_allocation_stale: true, work_unit_map_missing: true,
  work_unit_ownership_missing: true, work_unit_split_across_bullets: true, evidence_outside_work_unit: true,
  bullet_provenance_missing: true, grounded_evidence_missing: true, augmented_confirmation_pending: true,
  sentence_punctuation: true, bullet_content_padding: true, critical_skill_evidence_missing: true,
  reuse_adaptation_pending: true, supplemental_evidence_not_integrated: true,
};
const VIOLATION_CODES = ["multiple_pages", "page_overflow", "page_underfilled", "page_overfilled",
  "bullet_tail_too_short", "font_unavailable", "invalid_page_geometry"];

function draft(input: { blockers?: string[]; violations?: string[]; pendingChange?: boolean }): any {
  const blockers = (input.blockers ?? []).map((code) => ({ code, message: `internal ${code} WorkUnit` }));
  return {
    artifactId: "a", revision: 1, title: "简历", workspaceStatus: "needs_user_decision", checkpoints: [],
    cloudState: "local_only", structure: { sections: [] },
    compileResult: { pageCount: 1, usageRatio: 0.6, violations: (input.violations ?? []).map((code) => ({ code, message: code })) },
    generationReadiness: { ready: blockers.length === 0, blockers, warnings: [] },
    quality: { pageUsageRatio: 0.6, minimumBulletTailRatio: 0.8, minimumBulletTailTargetRatio: 0.66, factIntegrity: "passed", jdCoverage: null },
    pendingChange: input.pendingChange ? { id: "p", summary: "s", changedBulletIds: [], createdAt: "2026-07-01T00:00:00Z" } : null,
  };
}
const thin = () => draft({ blockers: ["item_line_budget_shortfall", "layout_not_qualified"], violations: ["page_underfilled"] });

async function panelText(value: any): Promise<string> {
  const { root, unmount } = mountSfc(await loadComponent("ArtifactPanel"), {
    draft: value, localSaveState: "idle", lineSpacingPercent: 100,
  });
  const text = root.byClass("artifact-local-state")[0]!.text;
  unmount();
  return text;
}
/** What a screen reader hears; the tooltip says the same about a button that is off. */
async function buttonLabels(value: any): Promise<string[]> {
  const { root, unmount } = mountSfc(await loadComponent("ResumeToolbar"), {
    resumeDraft: value, lineSpacingPercent: 100, lineSpacingMaximum: 135, textSizePercent: 100, textSizeMaximum: 100, textSizeLimit: 130,
  });
  const labels = root.byClass("resume-tool-button").map(({ props }) => String(props["aria-label"]));
  unmount();
  return labels;
}

test("every blocker has a reason and a next step without internal words", () => {
  for (const blocker of Object.keys(BLOCKER_CODES)) {
    for (const violation of VIOLATION_CODES) {
      const found = resumeBlockedReason({ blockers: [{ code: blocker }], violations: [{ code: violation }], pendingChange: false });
      assert.ok(found?.reason && found.nextStep, `${blocker}/${violation}`);
      assert.doesNotMatch(`${found.reason}${found.nextStep}`, /[a-z]+_[a-z]+|bullet|evidence|WorkUnit|尾行|门槛|占用率/u, blocker);
    }
  }
  assert.equal(resumeBlockedReason({ blockers: [], violations: [], pendingChange: false }), undefined);
});

// "The page is not full yet" was shown while the button was disabled by an entry without any bullet:
// a page that is not full may be exported after a confirmation, so the reason was not the true one.
test("the reason names what really blocks, not a shortfall the user could confirm", () => {
  for (const [blocker, reason] of [["item_empty", "有经历还没写出要点"], ["bullet_content_padding", "有要点写得太空泛"],
    ["grounded_evidence_missing", "有要点缺少可核对的事实"], ["augmented_confirmation_pending", "有 AI 补写的内容等你确认"]]) {
    const found = resumeBlockedReason({ pendingChange: false,
      blockers: [{ code: "layout_not_qualified" }, { code: "item_line_budget_shortfall" }, { code: blocker! }],
      violations: [{ code: "page_underfilled" }, { code: "bullet_tail_too_short" }] });
    assert.equal(found!.reason, reason);
  }
});

test("someone who already said there is nothing more is not told to say it again", () => {
  for (const code of ["critical_skill_evidence_missing", "page_underfilled", "item_empty"]) {
    const input = { blockers: [{ code }], violations: [], pendingChange: false };
    assert.match(resumeBlockedReason(input)!.nextStep, /没有更多材料/u);
    assert.doesNotMatch(resumeBlockedReason({ ...input, noMoreMaterial: true })!.nextStep, /没有更多材料/u);
  }
});

test("more line spacing opens the gate once the page meets the unchanged 92% rule", async () => {
  const { store } = await createReadySaveFixture();
  const compiler = new FixtureResumeCompiler();
  const draftWithBullets = store.latest()!;
  const compileAt = (usageRatio: number) => new ResumeManualEditor({
    compile: async (structure) => {
      const measured = await compiler.compile(structure);
      const qualified = usageRatio >= measured.effectiveTargetBand.minimum;
      return { ...measured, usageRatio, qualified, pageCount: 1, overflowPx: 0,
        violations: qualified ? [] : [{ code: "page_underfilled", message: "" }] };
    },
  }).setLineSpacing(draftWithBullets, 120);
  const below = resumeGenerationReadiness(await compileAt(0.91));
  assert.ok(below.blockers.some(({ code }) => code === "layout_not_qualified"));
  assert.deepEqual(resumeGenerationReadiness(await compileAt(0.93)).blockers, []);
});

test("a draft with too little content says so on the screen, without hovering", async () => {
  setLocale("zh-CN");
  assert.match(await panelText(thin()), /^内容还没写满一页 · /u);
  assert.match(await panelText(draft({ blockers: ["layout_not_qualified"], violations: ["page_overflow"] })), /^内容超出一页 · /u);
  assert.doesNotMatch(await panelText(draft({})), /没写满|超出/u);
});

test("the disabled buttons give the reason and the ways forward", async () => {
  setLocale("zh-CN");
  const labels = await buttonLabels(thin());
  assert.equal(labels.length, 2);
  for (const label of labels) {
    assert.match(label, /内容还没写满一页，暂时不能使用/u);
    assert.match(label, /补充真实经历.*没有更多材料.*修改要点.*适应页面/u);
    assert.doesNotMatch(label, /page_underfilled|internal/u);
  }
  for (const label of await buttonLabels(draft({ pendingChange: true }))) assert.match(label, /接受或拒绝/u);
  assert.deepEqual(await buttonLabels({ ...draft({}), deliveryManifest: { consumer: "preview" } }), ["保存", "导出 PDF"]);
});

test("a resume without a phone number says so, whatever else it lacks", async () => {
  const contact = { name: "林", email: "lin@example.com" };
  const [save] = await buttonLabels({ ...thin(), structure: { sections: [], contact } });
  assert.match(save!, /缺少姓名、电话或邮箱，暂时不能使用。请先在个人信息里补全/u);
  assert.match((await buttonLabels({ ...thin(), structure: { sections: [], contact: { ...contact, phone: "13800000000" } } }))[0]!, /内容还没写满一页/u);
});

test("the English interface explains it in English", async (t) => {
  setLocale("en-US");
  t.after(() => setLocale("zh-CN"));
  assert.doesNotMatch(await panelText(thin()), /\p{Script=Han}/u);
  for (const label of await buttonLabels(thin())) assert.doesNotMatch(label, /\p{Script=Han}/u);
  for (const code of Object.keys(BLOCKER_CODES)) {
    for (const violation of VIOLATION_CODES) {
      for (const label of await buttonLabels(draft({ blockers: [code], violations: [violation] }))) {
        assert.doesNotMatch(label, /\p{Script=Han}/u, `${code}/${violation}`);
      }
    }
  }
});
