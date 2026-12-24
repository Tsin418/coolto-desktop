import assert from "node:assert/strict";
import test, { after } from "node:test";

import { requestResumeStrategyChoice } from "../src/resume/strategy/choice-approval.js";
import { terminalContinuationFor } from "../src/resume/workspace/runtime-acceptance-contract.js";
import { FakeNode, loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

// The body of the "Resume ready" card stayed Chinese in the English interface, and so did the
// names of local versions, the summary of a pending AI change and the default titles.
registerSfc(["ArtifactPanel", "ResumeArtifactCard", "JobRepositoryAssetList"]);
const { setLocale, translate } = await import("../src/desktop/renderer/src/i18n/locale.js");
setLocale("en-US");
after(() => setLocale("zh-CN"));
const HAN = /\p{Script=Han}/u;

test("every end-of-run card has an English body", () => {
  for (const kind of ["ready_for_approval", "usable", "needs_user_decision", "stopped", "failed"] as const) {
    const { text } = terminalContinuationFor(kind);
    assert.doesNotMatch(translate(text), HAN, `${kind}: ${text}`);
  }
});

test("cards saved by an earlier version are English too", () => {
  for (const text of ["当前简历已达到交付门槛，可以预览、保存和导出。",
    "当前简历还未达到交付门槛，请补充事实或选择停止。", "已停止追问并保留当前草稿。",
    "本次简历处理未完成，已保留最近一次有效草稿。",
    "简历还没达标。可以继续补充，也可以在预览上方确认原因后直接保存或导出。",
    "已停止追问，草稿已保留。它没有达标，但可以在预览上方确认原因后保存或导出。"]) assert.doesNotMatch(translate(text), HAN, text);
});

test("a usable draft is not told that it needs more facts, one that cannot be used says so", () => {
  assert.doesNotMatch(terminalContinuationFor("usable").text, /达标|补充|不能|确认/u);
  for (const kind of ["needs_user_decision", "stopped"] as const) {
    assert.doesNotMatch(terminalContinuationFor(kind).text, /保存或导出/u);
  }
});

test("the strategy card is English", async () => {
  const approvals = { request: async (draft: unknown) => draft };
  const card = await requestResumeStrategyChoice(approvals as never, { candidateId: "c", revision: 1 } as never, {
    mode: "choose_resume_strategy", options: ["use_general_resume", "stop_application"], reason: "x" }) as any;
  for (const text of [card.title, card.description]) assert.doesNotMatch(translate(text), HAN, text);
});

const draft = {
  artifactId: "a", revision: 1, title: "通用简历", workspaceStatus: "ready_for_approval", cloudState: "local_only",
  structure: { sections: [] }, compileResult: { pageCount: 1, usageRatio: 0.95, violations: [] },
  generationReadiness: { ready: true, blockers: [], warnings: [] },
  checkpoints: ["生成的初稿", "完成生成", "手动修改", "调整行间距", "接受 AI 修改", "恢复：手动修改", "恢复：恢复：完成生成", "恢复历史版本"]
    .map((label, index) => ({ id: String(index), label, reason: "generated", createdAt: "2026-07-01T00:00:00Z", revision: index })),
  pendingChange: { id: "p", summary: "AI 修改：通用简历", changedBulletIds: [], createdAt: "2026-07-01T00:00:00Z" },
};

test("version names, change summaries and default titles are English in the resume panel", async () => {
  const { root, unmount } = mountSfc(await loadComponent("ArtifactPanel"), {
    draft, localSaveState: "idle", lineSpacingPercent: 100 });
  const { stubs } = await import("./support/tracker-sfc.js");
  stubs("IconButton").at(-1)!.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  const names = root.byClass("resume-history-row").map((row) => row.byTag("strong")[0]!.text);
  const change = root.byClass("resume-change-actions")[0]!.byTag("strong")[0]!.text;
  const title = root.byClass("artifact-title")[0]!.text;
  unmount();
  assert.equal(names.length, draft.checkpoints.length);
  for (const text of [...names, change, title]) assert.doesNotMatch(text, HAN);
});

test("a title the user or the job gave is shown as it is", async () => {
  const card = async (title: string): Promise<string> => {
    const { root, unmount } = mountSfc(await loadComponent("ResumeArtifactCard"), {
      artifact: { artifactId: "a", title, generationReady: true }, cloudState: undefined });
    const text = (root as FakeNode).byTag("strong")[0]!.text;
    unmount();
    return text;
  };
  assert.equal(await card("产品经理"), "产品经理");
  assert.equal(await card("恢复"), "恢复");
  assert.equal(await card("通用简历"), "General resume");
});

test("the list of resumes names a resume without a title of its own in English", async () => {
  const mounted = async (title: string) => {
    const { root, unmount } = mountSfc(await loadComponent("JobRepositoryAssetList"), {
      view: "resumes", jds: [], deliveryResumeFiles: [], selectedId: undefined, resumes: [{
        kind: "generic", primaryJd: { state: "empty" }, applicationSummary: { total: 0 },
        entry: { entryId: "local:a", displayTitle: title, syncStatus: "local_only", cloud: null,
          local: { artifactId: "a", generationReady: true } },
      }] });
    const name = root.byClass("repository-asset-row")[0]!.byTag("strong")[0]!.text;
    unmount();
    return name;
  };
  assert.equal(await mounted("通用简历"), "General resume");
  assert.equal(await mounted("星河 后端"), "星河 后端");
});

test("the message box names a general resume saved by an earlier version in English", async () => {
  registerSfc(["ComposerResumeContext"]);
  const shown = async (label: string) => {
    const { root, unmount } = mountSfc(await loadComponent("ComposerResumeContext"), {
      reference: { artifactId: "a", targetType: "resume", targetId: "a", label, source: "local" }, context: true });
    const text = (root as FakeNode).byTag("strong")[0]!.text;
    unmount();
    return text;
  };
  assert.equal(await shown("通用简历"), "General resume");
  assert.equal(await shown("星河 后端"), "星河 后端");
});

test("the list of sent resumes says General resume once", async () => {
  const { resumeOptionLabel } = await import("../src/desktop/renderer/src/job-assets/job-repository-labels.js");
  const option = { id: "r", title: "通用简历" } as Parameters<typeof resumeOptionLabel>[0];
  assert.equal(resumeOptionLabel(option), "General resume");
});
