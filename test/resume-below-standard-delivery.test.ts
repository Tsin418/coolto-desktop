import assert from "node:assert/strict";
import test from "node:test";

import { registerResumeDraftIpc } from "../src/desktop/main/resume-drafts/resume-draft-ipc.js";
import { ResumePdfExportService } from "../src/desktop/main/resume-pdf-export-service.js";
import { buildLocalResume } from "../src/desktop/main/resume-library/resume-sync-mapping.js";
import { RESUME_LAYOUT_TOLERANCE_PX, type ResumeCompileResult } from "../src/resume/compiler-types.js";
import { createLocalResumeDraft } from "../src/resume/draft/projection.js";
import { buildLibraryEntries } from "../src/resume/library/projection.js";
import type { ResumeSaveApprovalPayload } from "../src/resume/save/types.js";
import { belowStandardShortfalls } from "../src/resume/workspace/below-standard-delivery.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// A thin but true profile used to end with a draft that could be neither saved nor exported.
// It may now be delivered, marked as below standard, after one confirmation that names the
// reasons. The host decides which shortfalls qualify; the gates themselves are unchanged.
type Violation = ResumeCompileResult["violations"][number]["code"];

function unqualified(source: ResumeWorkspace, codes: Violation[], usageRatio = 0.4): ResumeWorkspace {
  const workspace = structuredClone(source);
  workspace.compileResult = {
    ...workspace.compileResult, qualified: false, usageRatio,
    violations: codes.map((code) => ({ code, message: `internal ${code}` })),
  };
  workspace.status = "needs_revision";
  return workspace;
}
async function thin(codes: Violation[] = ["page_underfilled"]) {
  return unqualified((await createReadySaveFixture()).ready, codes);
}

test("only a page that is not full or has short last lines qualifies", async () => {
  const { ready } = await createReadySaveFixture();
  assert.equal(belowStandardShortfalls(ready), undefined, "a qualified resume is not below standard");
  assert.deepEqual(belowStandardShortfalls(await thin()), ["page_underfilled"]);
  assert.deepEqual(belowStandardShortfalls(await thin(["bullet_tail_too_short", "page_underfilled"])),
    ["page_underfilled", "bullet_tail_too_short"]);
});

test("overflow, extra pages, fonts and broken pages never qualify", async () => {
  const refused: Violation[] = ["multiple_pages", "page_overflow", "page_overfilled", "font_unavailable",
    "profile_mismatch", "missing_measurement_nodes", "invalid_page_geometry", "missing_bullet_id",
    "duplicate_bullet_id", "empty_bullet", "invalid_bullet_geometry", "text_width_calibration_failed"];
  for (const code of refused) {
    assert.equal(belowStandardShortfalls(await thin([code])), undefined, code);
    assert.equal(belowStandardShortfalls(await thin(["page_underfilled", code])), undefined, code);
  }
  assert.equal(belowStandardShortfalls(await thin([])), undefined, "a failure without a named reason");
  const change = async (edit: (result: ResumeCompileResult) => void) => {
    const workspace = await thin();
    edit(workspace.compileResult);
    return belowStandardShortfalls(workspace);
  };
  assert.equal(await change((result) => { result.pageCount = 2; }), undefined);
  assert.equal(await change((result) => { result.pageCount = 0; }), undefined);
  assert.equal(await change((result) => { result.overflowPx = RESUME_LAYOUT_TOLERANCE_PX + 0.01; }), undefined);
  assert.equal(await change((result) => { result.fontsReady = false; }), undefined);
});

test("unsupported facts, unconfirmed content, stale measurements and missing contact data never qualify", async () => {
  const change = async (edit: (workspace: ResumeWorkspace) => void) => {
    const workspace = await thin();
    edit(workspace);
    return belowStandardShortfalls(workspace);
  };
  const bullet = (workspace: ResumeWorkspace) => workspace.structure.sections
    .flatMap((section) => section.items).find((item) => item.bullets.length)!.bullets[0]!;
  assert.equal(await change((workspace) => { workspace.bindings = []; }), undefined, "no evidence");
  assert.equal(await change((workspace) => { workspace.revision += 1; }), undefined, "not measured");
  assert.equal(await change((workspace) => { bullet(workspace).text += "。"; }), undefined, "punctuation");
  assert.equal(await change((workspace) => { workspace.structure.contact!.phone = " "; }), undefined, "phone");
  assert.equal(await change((workspace) => { workspace.structure.contact!.email = null; }), undefined, "email");
  assert.equal(await change((workspace) => { workspace.structure.contact = null; }), undefined, "contact");
  assert.equal(await change((workspace) => {
    workspace.structure.sections = workspace.structure.sections.filter((section) => section.type === "education");
    workspace.compileResult.bullets = [];
  }), undefined, "nothing but education");
});

async function ipc(workspace: ResumeWorkspace, exportResult: "real" | "stub" = "stub", fresh = workspace.compileResult) {
  const draft = createLocalResumeDraft({ ownerId: "user-1", conversationId: "c-1", workspace,
    artifactId: "11111111-1111-4111-8111-111111111111" });
  const saved: ResumeSaveApprovalPayload[] = [];
  const written: string[] = [];
  const compiled: boolean[] = [];
  const exporter = new ResumePdfExportService({
    compile: async () => fresh,
    compileForPdf: async (_structure, _fixture, _screenshot, allowUnqualified) => {
      compiled.push(allowUnqualified === true);
      if (!fresh.qualified && !allowUnqualified) throw new Error("Refusing to print an unqualified resume candidate");
      return { result: structuredClone(fresh), pdf: Buffer.from("%PDF-1.7") };
    },
  }, { choosePath: async () => process.platform === "win32" ? "C:\\tmp\\r.pdf" : "/tmp/r.pdf" }, {
    verifyIntegrity: async () => ({ valid: true, pageCount: 1, embeddedFontNames: ["LiberationSerif"] }) as never,
    writer: { write: async (path) => { written.push(path); } },
  });
  const handlers = new Map<string, (...args: unknown[]) => Promise<any>>();
  registerResumeDraftIpc({ handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never,
    async () => ({
      resumeDrafts: { get: async () => structuredClone(draft),
        withArtifactOperationLock: (_id: string, task: () => Promise<unknown>) => task() },
      resumes: { publishNew: async (payload: ResumeSaveApprovalPayload) => { saved.push(payload); } },
      resumePdfExports: exportResult === "real" ? exporter
        : { exportPdf: async () => ({ status: "cancelled" }) },
    }) as never);
  const call = (channel: string, extra: Record<string, unknown> = {}) => handlers.get(channel)!({}, {
    artifactId: draft.artifactId, expectedRevision: workspace.revision, ...extra,
  });
  const detail = await handlers.get("resume-drafts:get")!({}, draft.artifactId);
  return { call, detail, saved, written, compiled };
}

test("the preview names the shortfalls and carries one frozen revision for save and export", async () => {
  const { detail } = await ipc(await thin(["page_underfilled", "bullet_tail_too_short"]));
  assert.equal(detail.generationReadiness.ready, false, "the gate itself does not open");
  assert.deepEqual(detail.deliveryManifest.shortfalls, ["page_underfilled", "bullet_tail_too_short"]);
  const { ready } = await createReadySaveFixture();
  assert.equal("shortfalls" in (await ipc(ready)).detail.deliveryManifest, false);
  assert.equal((await ipc(await thin(["page_overflow"]))).detail.deliveryManifest, undefined);
});

test("the host refuses a below-standard save or export that was not confirmed as such", async () => {
  const { call, detail, saved, written } = await ipc(await thin(["page_underfilled", "bullet_tail_too_short"]), "real");
  const { deliveryManifest } = detail;
  const { shortfalls: _hidden, ...claimsReady } = deliveryManifest;
  for (const channel of ["resume-drafts:save", "resume-drafts:export-pdf"]) {
    await assert.rejects(call(channel, { deliveryManifest }), /重新打开预览/u);
    await assert.rejects(call(channel, { deliveryManifest, confirmedShortfalls: ["page_underfilled"] }), /重新打开预览/u);
    await assert.rejects(call(channel, { deliveryManifest: claimsReady,
      confirmedShortfalls: ["page_underfilled", "bullet_tail_too_short"] }));
    await assert.rejects(call(channel, { deliveryManifest: claimsReady }));
  }
  assert.deepEqual([saved.length, written.length], [0, 0]);
});

test("the renderer cannot talk the host into delivering a page that does not qualify", async () => {
  const workspace = await thin(["page_underfilled"]);
  const { deliveryManifest } = (await ipc(workspace)).detail;
  workspace.compileResult.violations.push({ code: "page_overflow", message: "" });
  const { call, saved } = await ipc(workspace, "real");
  for (const channel of ["resume-drafts:save", "resume-drafts:export-pdf"]) {
    await assert.rejects(call(channel, { deliveryManifest, confirmedShortfalls: ["page_underfilled"] }));
    await assert.rejects(call(channel, { confirmedShortfalls: ["page_underfilled", "page_overflow"],
      deliveryManifest: { ...deliveryManifest, shortfalls: ["page_underfilled", "page_overflow"] } }));
  }
  assert.equal(saved.length, 0);
});

test("a confirmed below-standard resume is saved with its mark and its reasons", async () => {
  const { call, detail, saved } = await ipc(await thin(["page_underfilled", "bullet_tail_too_short"]));
  await call("resume-drafts:save", { deliveryManifest: detail.deliveryManifest,
    confirmedShortfalls: detail.deliveryManifest.shortfalls });
  const resume = buildLocalResume("resume-1", saved[0]!, undefined);
  assert.equal(resume.qualityStatus, "needs_revision");
  assert.deepEqual(resume.qualityIssues, [
    { code: "page_underfilled", message: "内容还没写满一页" },
    { code: "bullet_tail_too_short", message: "有要点的最后一行太短" },
  ]);
  const [entry] = buildLibraryEntries([resume], []);
  assert.equal(entry!.cloud!.qualityStatus, "needs_revision");
  assert.deepEqual(entry!.cloud!.qualityIssues, resume.qualityIssues);
});

test("a qualified resume is saved exactly as before", async () => {
  const { ready } = await createReadySaveFixture();
  const { call, detail, saved } = await ipc(ready);
  await call("resume-drafts:save", { deliveryManifest: detail.deliveryManifest });
  const resume = buildLocalResume("resume-1", saved[0]!, undefined);
  assert.deepEqual([resume.qualityStatus, resume.qualityIssues], ["passed", []]);
});

test("a confirmed below-standard resume is exported from the same revision", async () => {
  const { call, detail, written, compiled } = await ipc(await thin(), "real");
  const result = await call("resume-drafts:export-pdf", { deliveryManifest: detail.deliveryManifest,
    confirmedShortfalls: ["page_underfilled"] });
  assert.equal(result.status, "exported");
  assert.deepEqual([written.length, compiled], [1, [true]]);
  const { ready } = await createReadySaveFixture();
  const qualified = await ipc(ready, "real");
  await qualified.call("resume-drafts:export-pdf", { deliveryManifest: qualified.detail.deliveryManifest });
  assert.deepEqual(qualified.compiled, [false], "a qualified resume still refuses an unqualified page");
});

test("what was not confirmed still stops the export when the page is measured again", async () => {
  const workspace = await thin();
  const cases: Array<(result: ResumeCompileResult) => void> = [
    (result) => { result.pageCount = 2; },
    (result) => { result.overflowPx = RESUME_LAYOUT_TOLERANCE_PX + 1; },
    (result) => { result.fontsReady = false; },
    (result) => { result.violations.push({ code: "bullet_tail_too_short", message: "" }); },
    (result) => { result.violations = []; },
  ];
  for (const edit of cases) {
    const fresh = structuredClone(workspace.compileResult);
    fresh.viewport = { ...fresh.viewport, devicePixelRatio: fresh.viewport.devicePixelRatio + 0.5 };
    edit(fresh);
    const { call, detail, written } = await ipc(workspace, "real", fresh);
    await assert.rejects(call("resume-drafts:export-pdf", { deliveryManifest: detail.deliveryManifest,
      confirmedShortfalls: ["page_underfilled"] }), Error, edit.toString());
    assert.equal(written.length, 0, edit.toString());
  }
});
