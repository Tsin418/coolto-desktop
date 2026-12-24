import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { FakeNode, loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

// One complete, correct page can be used. What it still lacks is one line on the preview, not a
// "未达标" and not a dialog before every save; the saved copy keeps the reasons.
registerSfc(["ArtifactPanel", "ResumeFitNotice", "ResumeToolbar", "ResumePickerPopup",
  "JobRepositoryAssetList", "JobRepositoryResumeDetail", "JobRepositoryJdDetail"]);
const { setLocale } = await import("../src/desktop/renderer/src/i18n/locale.js");
const { translateSentences } = await import("../src/desktop/renderer/src/i18n/host-sentences.js");

const SHORTFALLS = ["page_underfilled", "bullet_tail_too_short"];
const calls: Array<{ channel: string; input: any }> = [];
let library: any[] = [];
let exportResult: any;

function manifest(shortfalls?: string[], revision = 4) {
  return { consumer: "preview", candidateId: "c", revision, observedRevision: revision,
    sourceFingerprint: "f", structureHash: "a".repeat(64), compileHash: "b".repeat(64),
    ...(shortfalls ? { shortfalls } : {}) };
}
function draft(shortfalls: string[] | undefined = SHORTFALLS, extra: Record<string, unknown> = {}): any {
  const codes = shortfalls ?? [];
  return {
    artifactId: "a", revision: 4, title: "通用简历", workspaceStatus: "needs_revision", checkpoints: [],
    cloudState: "local_only", cloudResumeId: null, structure: { sections: [], layout_tuning: {} },
    compileResult: { pageCount: 1, usageRatio: 0.4, bullets: [{}], violations: codes.map((code) => ({ code, message: code })) },
    generationReadiness: { ready: !codes.length, warnings: [],
      blockers: codes.length ? [{ code: "layout_not_qualified", message: "x" }] : [] },
    quality: { pageUsageRatio: 0.4, minimumBulletTailRatio: 0.3, minimumBulletTailTargetRatio: 0.66,
      factIntegrity: "passed", jdCoverage: null },
    pendingChange: null, deliveryManifest: manifest(shortfalls), ...extra,
  };
}
let current = draft();
(globalThis as any).window = {
  addEventListener: () => undefined, removeEventListener: () => undefined,
  coolto: {
    library: { list: async () => library },
    resumeDrafts: {
      list: async () => [], get: async () => current,
      exportPdf: async (input: any) => { calls.push({ channel: "export", input }); return exportResult ?? { status: "exported", filename: "a.pdf" }; },
      save: async (input: any) => { calls.push({ channel: "save", input }); return { ...current, cloudState: "synced" }; },
    },
  },
};
// Focus handling of the dialogs, which these tests do not judge.
(globalThis as any).HTMLElement ??= class {};
(FakeNode.prototype as any).querySelector ??= () => null;
const workspaceModule = "../src/desktop/renderer/src/resume-workspace/use-resume-workspace.js";
const { useResumeWorkspace } = (await import(workspaceModule)) as { useResumeWorkspace(): any };

beforeEach(() => { calls.length = 0; current = draft(); setLocale("zh-CN"); });

async function toolbar(value: any, props: Record<string, unknown> = {}, press = false) {
  const events: unknown[][] = [];
  const { root, unmount } = mountSfc(await loadComponent("ResumeToolbar"), {
    resumeDraft: value, lineSpacingPercent: 100, lineSpacingMaximum: 135, textSizePercent: 100, textSizeMaximum: 100,
    textSizeLimit: 130, onSaveResume: () => events.push(["save"]), onExportResume: () => events.push(["export"]),
    onPolishResume: () => events.push(["polish"]), onApply: (jdId: string) => events.push(["apply", jdId]), ...props });
  const buttons = root.byClass("resume-tool-button").map((node) => ({ text: node.text.trim(),
    title: String(node.props.title), disabled: Boolean(node.props.disabled), click: node.props.onClick }));
  if (press) buttons.forEach(({ click }) => click());
  unmount();
  return { buttons, events };
}
const names = ({ buttons }: Awaited<ReturnType<typeof toolbar>>) => buttons.map(({ text }) => text);

test("the panel says that the resume can be used, and what it lacks in one line", async () => {
  const panel = async (value: any) => {
    const { root, unmount } = mountSfc(await loadComponent("ArtifactPanel"), {
      draft: value, localSaveState: "idle", lineSpacingPercent: 100 });
    const said = [root.byClass("artifact-local-state")[0]!.text,
      root.byClass("resume-fit-notice")[0]?.byTag("span")[0]?.text];
    unmount();
    return said;
  };
  assert.deepEqual(await panel(draft()), ["可以使用 · 已自动保存到本地", "版面还空着约 60%，有一条要点的最后一行偏短。"]);
  assert.equal((await panel(draft(SHORTFALLS, { cloudState: "synced" })))[0], "可以使用 · 已加入简历库");
  assert.deepEqual((await panel(draft(["bullet_tail_too_short"])))[1], "有一条要点的最后一行偏短。");
  assert.deepEqual((await panel(draft(["critical_skill_evidence_missing"])))[1], "岗位要求的部分技能，经历里没有写到。");
  const [state, note] = await panel(draft([], { deliveryManifest: manifest() }));
  assert.doesNotMatch(String(state), /可以使用|未达标/u);
  assert.equal(note, undefined);
  assert.equal((await panel(draft(SHORTFALLS, { pendingChange: { id: "p" } })))[1], undefined, "nothing about it while a change waits");
});

test("the buttons above the preview carry words, and only those that do something are there", async () => {
  const usable = await toolbar(draft(SHORTFALLS, { jdId: "jd-1" }), {}, true);
  assert.deepEqual(names(usable), ["继续排版", "保存", "导出 PDF", "去投递"]);
  assert.ok(usable.buttons.every(({ disabled }) => !disabled));
  assert.deepEqual(usable.events, [["polish"], ["save"], ["export"], ["apply", "jd-1"]]);
  assert.deepEqual(names(await toolbar(draft(SHORTFALLS, { jdId: null }))), ["继续排版", "保存", "导出 PDF"], "no job, no 去投递");
  assert.deepEqual(names(await toolbar(draft([], { deliveryManifest: manifest() }))), ["保存", "导出 PDF"], "nothing left to improve");
  assert.deepEqual(names(await toolbar(draft(["critical_skill_evidence_missing"]))), ["保存", "导出 PDF"], "no layout adds a skill");
});

test("the buttons are off while the text may still change, and say why", async () => {
  for (const { title, disabled } of (await toolbar(draft(), { generating: true })).buttons) {
    assert.equal(disabled, true);
    assert.match(title, /正在生成/u);
  }
  for (const extra of [{ pendingChange: { id: "p" } }, { deliveryManifest: undefined }]) {
    const { buttons } = await toolbar(draft(SHORTFALLS, extra));
    assert.deepEqual(buttons.map(({ text, disabled }) => [text, disabled]), [["保存", true], ["导出 PDF", true]]);
    assert.ok(buttons.every(({ title }) => /[。…]$/u.test(title)));
  }
  assert.ok((await toolbar(draft([], { deliveryManifest: manifest() }), { generating: true })).buttons.every(({ disabled }) => !disabled));
});

test("a usable resume is saved and exported at once, with the reasons on screen", async () => {
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  await workspace.saveActiveDraft();
  await workspace.openDraft("a");
  await workspace.exportActiveDraft();
  assert.deepEqual(calls.map(({ channel }) => channel), ["save", "export"]);
  for (const { input } of calls) {
    assert.deepEqual(input.confirmedShortfalls, SHORTFALLS);
    assert.deepEqual(input.deliveryManifest, manifest(SHORTFALLS), "the host still compares both with the draft");
  }
});

test("a qualified resume is saved and exported without any reason", async () => {
  current = draft([], { deliveryManifest: manifest() });
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  await workspace.saveActiveDraft();
  await workspace.exportActiveDraft();
  assert.deepEqual(calls.map(({ channel }) => channel), ["save", "export"]);
  assert.ok(calls.every(({ input }) => !("confirmedShortfalls" in input)));
});

function entry(qualityStatus: string, qualityIssues: unknown[] = []) {
  return { entryId: "cloud:r", displayTitle: "通用简历", local: null, syncStatus: "synced", availableOperations: [],
    cloud: { resumeId: "r", title: "通用简历", targetRole: null, jdId: null, status: "active", qualityStatus,
      contentHash: "h", updatedAt: "2026-07-01T00:00:00Z", ...(qualityIssues.length ? { qualityIssues } : {}) } };
}
const marked = () => entry("needs_revision", [{ code: "page_underfilled", message: "内容还没写满一页" }]);
const repositoryResume = (value: any) => ({ entry: value, resumeId: "r", kind: "generic", appliedJds: [], applications: [],
  primaryJd: { state: "empty", id: null, title: "" }, applicationSummary: { total: 0, latest: null } });

test("the library shows the mark in the list and the reasons in the detail", async () => {
  const list = async (value: any) => {
    const { root, unmount } = mountSfc(await loadComponent("JobRepositoryAssetList"), {
      view: "resumes", jds: [], resumes: [repositoryResume(value)], deliveryResumeFiles: [], selectedId: undefined });
    const text = root.text;
    unmount();
    return text;
  };
  const detail = async (value: any) => {
    const { root, unmount } = mountSfc(await loadComponent("JobRepositoryResumeDetail"), { resume: repositoryResume(value) });
    const text = root.text;
    unmount();
    return text;
  };
  assert.match(await list(marked()), /还可以完善/u);
  assert.match(await detail(marked()), /可以使用，还可以完善：内容还没写满一页/u);
  assert.doesNotMatch(await list(entry("passed")) + await detail(entry("passed")), /还可以完善/u);
});

test("the resume picker shows the mark before the resume is chosen", async () => {
  library = [marked(), { ...entry("passed"), entryId: "cloud:other" }];
  const { root, unmount } = mountSfc(await loadComponent("ResumePickerPopup"), {});
  await new Promise((resolve) => setImmediate(resolve));
  const metas = root.byClass("resume-picker-item-meta").map((node) => node.text);
  unmount();
  assert.deepEqual(metas, ["已保存 · 还可以完善", "已保存"]);
});

test("the application form offers a saved resume with its mark", async () => {
  const { ApplicationAssets } = await import("../src/desktop/main/application-library/application-assets.js");
  const saved = (id: string, qualityStatus: string) => ({ entityId: id, operation: "update", localVersion: 1,
    payload: { title: id, qualityStatus, jdId: null } });
  const entities = [saved("a", "needs_revision"), saved("b", "passed")];
  const { resumes } = await new ApplicationAssets({
    listEntities: (type: string) => type === "resume" ? entities : [],
    getEntity: (_type: string, id: string) => entities.find((item) => item.entityId === id),
  } as never).options();
  const labels = "../src/desktop/renderer/src/job-assets/job-repository-labels.js";
  const { resumeOptionLabel } = await import(labels);
  assert.deepEqual(resumes.map(resumeOptionLabel), ["a · 通用简历 · 还可以完善", "b · 通用简历"]);
});

test("the English interface has no Chinese left in any of it", async (t) => {
  setLocale("en-US");
  t.after(() => setLocale("zh-CN"));
  for (const props of [{}, { generating: true }]) {
    for (const { text, title } of (await toolbar(draft(SHORTFALLS, { jdId: "jd-1" }), props)).buttons) {
      assert.doesNotMatch(text + title, /\p{Script=Han}/u);
    }
  }
  const { belowStandardReasons, belowStandardSummary } = await import(
    "../src/desktop/renderer/src/resume-workspace/resume-quality-mark.js" as string);
  assert.doesNotMatch(belowStandardSummary(belowStandardReasons(marked().cloud)), /\p{Script=Han}/u);
  const { resumeUsableNote } = await import("../src/desktop/renderer/src/resume-workspace/resume-usable-note.js" as string);
  assert.doesNotMatch(resumeUsableNote(draft([...SHORTFALLS, "critical_skill_evidence_missing"])), /\p{Script=Han}/u);
});

test("a usable resume does not look unfinished in the lists", async () => {
  const { resumeDraftProgressLabel } = await import(
    "../src/desktop/renderer/src/resume-workspace/resume-draft-status.js");
  const draft = { workspaceStatus: "needs_user_decision" as const, generationReady: false };
  assert.equal(resumeDraftProgressLabel({ ...draft, cloudState: "synced" }), "可以使用，已加入简历库");
  assert.equal(resumeDraftProgressLabel({ ...draft, usable: true, cloudState: "local_changes" }), "可以使用");
  assert.equal(resumeDraftProgressLabel({ ...draft, cloudState: "local_changes" }), "等待补充材料", "one that cannot be used");
  assert.equal(resumeDraftProgressLabel({ generationReady: true, cloudState: "synced" }), "");
});

// The panel showed "ResumeWorkspaceError: Every candidate bullet must have exactly one …".
test("a refused change is explained in the user's language, never with an internal message", async () => {
  const { resumeErrorMessage } = await import("../src/desktop/renderer/src/resume-workspace/resume-error-message.js");
  const wrapped = (text: string) => new Error(`Error invoking remote method 'resume-drafts:edit': ${text}`);
  assert.equal(resumeErrorMessage(wrapped("ResumeWorkspaceError: Every candidate bullet must have exactly one evidence binding.")),
    "操作未完成，请重新打开当前内容后再试。");
  assert.equal(resumeErrorMessage(wrapped("ResumeWorkspaceError: 继续增大字号或行间距将超过一页，已保持原来的版面")),
    "继续增大字号或行间距将超过一页，已保持原来的版面");
  const error = "“97”在你的经历里没有出处，这处修改没有保存。请先在聊天中补充这条事实，或换成经历里已有的数字。";
  setLocale("en-US");
  const { root, unmount } = mountSfc(await loadComponent("ArtifactPanel"), {
    draft: current, busy: false, error, localSaveState: "error" });
  assert.match(root.text, /“97” is not in your experience/u);
  unmount();
  setLocale("zh-CN");
});

test("a re-measured draft is shown again and the user is asked to look at it before exporting", async () => {
  current = draft([], { deliveryManifest: manifest() });
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  exportResult = { status: "remeasured" };
  current = draft([], { revision: 5, deliveryManifest: manifest(undefined, 5) });
  await workspace.exportActiveDraft();
  exportResult = undefined;
  assert.equal(workspace.activeDraft.value.revision, 5);
  assert.match(workspace.error.value, /重新测量.*内容没有改动.*再导出一次/u);
  setLocale("en-US");
  assert.doesNotMatch(translateSentences(workspace.error.value), /\p{Script=Han}/u);
});

test("a failed export is reported, and opening a draft or leaving it takes the report away", async () => {
  current = draft([], { deliveryManifest: manifest() });
  const workspace = useResumeWorkspace();
  const fail = async () => {
    await workspace.openDraft("a");
    exportResult = Promise.reject(new Error("Error invoking remote method 'x': Error: EBUSY: resource busy"));
    await workspace.exportActiveDraft();
    exportResult = undefined;
    assert.equal(workspace.error.value, "操作未完成，请重新打开当前内容后再试。");
  };
  await fail();
  await workspace.openDraft("a");
  assert.equal(workspace.error.value, undefined);
  await fail();
  workspace.clear();
  assert.equal(workspace.error.value, undefined);
});

// A button that is switched off loses the keyboard focus: after an export the next Tab started at the
// top of the window. A second click while it works is ignored by use-resume-delivery anyway.
test("the save and export buttons keep the focus while they work", async () => {
  const { buttons } = await toolbar(draft(), { exporting: true, savingToLibrary: true });
  assert.ok(buttons.every(({ disabled }) => !disabled));
});

test("a resume made for a job does not say on that job's page that it has no target", async () => {
  const resume = repositoryResume(entry("passed"));
  const { root, unmount } = mountSfc(await loadComponent("JobRepositoryJdDetail"), {
    jd: { id: "jd-1", title: "后端开发工程师", company: "星河科技", targetRole: null, rawText: "负责后端服务", requirements: [], applications: [],
      targetedResumeEntryIds: [resume.entry.entryId], otherUsedResumes: [], applicationSummary: { total: 0, latest: null }, salary: null, delivery: { email: null, mailSubject: null, attachmentName: null, deadline: null }, sourceKind: "pasted", syncStatus: "synced" },
    resumes: [resume],
  });
  const row = root.text;
  assert.doesNotMatch(row, /未填写目标岗位/u);
  assert.match(row, /针对本岗位/u);
  unmount();
});
