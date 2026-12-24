import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { FakeNode, loadComponent, mountSfc, registerSfc, stubs } from "./support/tracker-sfc.js";

// A below-standard resume can be saved and exported, but only after a dialog that names the
// reasons, and every place where the saved copy can be chosen says "未达标".
registerSfc(["ArtifactPanel", "ChatHeader", "ResumeBelowStandardDialog", "ResumePickerPopup",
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
    compileResult: { pageCount: 1, usageRatio: 0.4, violations: codes.map((code) => ({ code, message: code })) },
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

async function headerButtons(value: any, props: Record<string, unknown> = {}) {
  const { unmount } = mountSfc(await loadComponent("ChatHeader"), {
    title: "t", sidebarOpen: true, artifactOpen: true, browserOpen: false, resumeDraft: value,
    lineSpacingPercent: 100, lineSpacingMaximum: 135, ...props,
  });
  const buttons = stubs("IconButton").filter((button) =>
    /保存到简历库|导出到本地文件|resume library|local file/iu.test(String(button.label)))
    .map((button) => ({ label: String(button.label), disabled: Boolean(button.disabled) }));
  unmount();
  return buttons;
}

test("the panel says 未达标 and every reason, without hovering", async () => {
  const panel = async (value: any) => {
    const { root, unmount } = mountSfc(await loadComponent("ArtifactPanel"), {
      draft: value, localSaveState: "idle", lineSpacingPercent: 100 });
    const text = root.byClass("artifact-local-state")[0]!.text;
    unmount();
    return text;
  };
  assert.equal(await panel(draft()), "未达标：内容还没写满一页、有要点的最后一行太短 · 已自动保存到本地");
  assert.match(await panel(draft(SHORTFALLS, { cloudState: "synced" })), /^未达标：.* · 已加入简历库$/u);
  assert.doesNotMatch(await panel(draft([], { deliveryManifest: manifest() })), /未达标/u);
});

test("save and export are available below standard and say that a confirmation follows", async () => {
  for (const { label, disabled } of await headerButtons(draft())) {
    assert.equal(disabled, false, label);
    assert.match(label, /未达标.*内容还没写满一页、有要点的最后一行太短.*确认/u);
  }
  for (const { label, disabled } of await headerButtons(draft(), { generating: true })) {
    assert.equal(disabled, true, label);
    assert.match(label, /正在生成/u);
  }
  assert.ok((await headerButtons(draft(SHORTFALLS, { pendingChange: { id: "p" } }))).every(({ disabled }) => disabled));
  assert.ok((await headerButtons(draft(SHORTFALLS, { deliveryManifest: undefined }))).every(({ disabled }) => disabled));
  assert.deepEqual(await headerButtons(draft([], { deliveryManifest: manifest() }), { generating: true }), [
    { label: "保存到简历库", disabled: false }, { label: "导出到本地文件", disabled: false },
  ]);
});

test("nothing is saved or exported before the reasons were confirmed", async () => {
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  for (const [action, channel] of [["saveActiveDraft", "save"], ["exportActiveDraft", "export"]] as const) {
    await workspace[action]();
    assert.equal(calls.length, 0, action);
    assert.equal(workspace.deliveryConfirmation.value.action, channel);
    assert.deepEqual(workspace.deliveryConfirmation.value.shortfalls, SHORTFALLS);
    workspace.cancelDelivery();
    assert.equal(workspace.deliveryConfirmation.value, undefined);
    assert.equal(calls.length, 0, action);

    await workspace[action]();
    await workspace.confirmDelivery();
    assert.equal(calls.length, 1, action);
    assert.equal(calls[0]!.channel, channel);
    assert.deepEqual(calls[0]!.input.confirmedShortfalls, SHORTFALLS);
    assert.deepEqual(calls[0]!.input.deliveryManifest, manifest(SHORTFALLS));
    assert.equal(workspace.deliveryConfirmation.value, undefined);
    calls.length = 0;
  }
});

test("a draft that changed while the dialog was open is not delivered under the old yes", async () => {
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  await workspace.saveActiveDraft();
  current = draft(["page_underfilled"], { revision: 5, deliveryManifest: manifest(["page_underfilled"], 5) });
  await workspace.openDraft("a");
  await workspace.confirmDelivery();
  assert.equal(calls.length, 0);
  assert.deepEqual(workspace.deliveryConfirmation.value.shortfalls, ["page_underfilled"]);
});

test("a qualified resume is saved and exported without a dialog, as before", async () => {
  current = draft([], { deliveryManifest: manifest() });
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  await workspace.saveActiveDraft();
  await workspace.exportActiveDraft();
  assert.deepEqual(calls.map(({ channel }) => channel), ["save", "export"]);
  assert.ok(calls.every(({ input }) => !("confirmedShortfalls" in input)));
});

async function dialog(props: Record<string, unknown>) {
  const events: string[] = [];
  const { root, unmount } = mountSfc(await loadComponent("ResumeBelowStandardDialog"), {
    confirmation: { action: "save", shortfalls: SHORTFALLS, revision: 4, replaces: false }, ...props,
    onClose: () => events.push("close"), onConfirm: () => events.push("confirm") });
  return { root, unmount, events };
}

test("the dialog names the reasons, what helps, and what the mark means", async () => {
  const save = await dialog({});
  const text = save.root.text;
  assert.match(text, /未达标/u);
  assert.match(text, /内容还没写满一页/u);
  assert.match(text, /有要点的最后一行太短/u);
  assert.match(text, /补充真实经历/u);
  const [cancel, confirm] = save.root.byTag("button");
  assert.equal(cancel!.props["data-loop-initial-focus"] !== undefined, true, "Enter must not confirm by accident");
  cancel!.props.onClick();
  confirm!.props.onClick();
  assert.deepEqual(save.events, ["close", "confirm"]);
  save.unmount();
  const replace = await dialog({ confirmation: { action: "save", shortfalls: SHORTFALLS, revision: 4, replaces: true } });
  assert.match(replace.root.text, /替换/u);
  replace.unmount();
  const exported = await dialog({ confirmation: { action: "export", shortfalls: ["page_underfilled"], revision: 4, replaces: false } });
  assert.match(exported.root.text, /PDF/u);
  assert.doesNotMatch(exported.root.text, /最后一行太短/u);
  exported.unmount();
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
  assert.match(await list(marked()), /未达标/u);
  assert.match(await detail(marked()), /未达标：内容还没写满一页/u);
  assert.doesNotMatch(await list(entry("passed")) + await detail(entry("passed")), /未达标/u);
});

test("the resume picker shows the mark before the resume is chosen", async () => {
  library = [marked(), { ...entry("passed"), entryId: "cloud:other" }];
  const { root, unmount } = mountSfc(await loadComponent("ResumePickerPopup"), {});
  await new Promise((resolve) => setImmediate(resolve));
  const metas = root.byClass("resume-picker-item-meta").map((node) => node.text);
  unmount();
  assert.deepEqual(metas, ["已保存 · 未达标", "已保存"]);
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
  assert.deepEqual(resumes.map(resumeOptionLabel), ["a · 通用简历 · 未达标", "b · 通用简历"]);
});

test("the English interface has no Chinese left in any of it", async (t) => {
  setLocale("en-US");
  t.after(() => setLocale("zh-CN"));
  const { translate, translateFormat } = await import("../src/desktop/renderer/src/i18n/locale.js");
  for (const { label } of await headerButtons(draft())) assert.doesNotMatch(label, /\p{Script=Han}/u);
  for (const { label } of await headerButtons(draft(), { generating: true })) assert.doesNotMatch(label, /\p{Script=Han}/u);
  const labels = "../src/desktop/renderer/src/resume-workspace/resume-quality-mark.js";
  const { belowStandardReasons, belowStandardSummary } = await import(labels);
  assert.doesNotMatch(belowStandardSummary(belowStandardReasons(marked().cloud)), /\p{Script=Han}/u);
  for (const key of ["未达标", "这份简历未达标", "仍要保存", "仍要导出", "取消"]) {
    assert.doesNotMatch(translate(key), /\p{Script=Han}/u, key);
  }
  assert.doesNotMatch(translateFormat("未达标：{reasons}", { reasons: "x" }), /\p{Script=Han}/u);
});

test("a below-standard resume that is in the library does not look unfinished", async () => {
  const { resumeDraftProgressLabel } = await import(
    "../src/desktop/renderer/src/resume-workspace/resume-draft-status.js");
  const draft = { workspaceStatus: "needs_user_decision" as const, generationReady: false };
  assert.equal(resumeDraftProgressLabel({ ...draft, cloudState: "synced" }), "未达标，已加入简历库");
  assert.equal(resumeDraftProgressLabel({ ...draft, cloudState: "local_changes" }), "等待补充材料");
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
  const buttons = await headerButtons(draft(), { exporting: true, savingToLibrary: true });
  for (const name of ["保存到简历库", "导出到本地文件"]) {
    const button = buttons.find((entry: any) => String(entry.label).startsWith(name));
    assert.equal(Boolean(button?.disabled), false, name);
  }
});

test("a resume made for a job does not say on that job's page that it has no target", async () => {
  const resume = repositoryResume(entry("passed"));
  const { root, unmount } = mountSfc(await loadComponent("JobRepositoryJdDetail"), {
    jd: { id: "jd-1", title: "后端开发工程师", company: "星河科技", targetRole: null, requirements: [], applications: [],
      targetedResumeEntryIds: [resume.entry.entryId], otherUsedResumes: [], applicationSummary: { total: 0, latest: null }, salary: null, delivery: { email: null, mailSubject: null, attachmentName: null, deadline: null }, sourceKind: "pasted", syncStatus: "synced" },
    resumes: [resume],
  });
  const row = root.text;
  assert.doesNotMatch(row, /未填写目标岗位/u);
  assert.match(row, /针对本岗位/u);
  unmount();
});
