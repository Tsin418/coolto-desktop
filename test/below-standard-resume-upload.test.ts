import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test, { type TestContext } from "node:test";

import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import type { BrowserPageOperator } from "../src/browser/types.js";
import { ManagedResumeUploadService } from "../src/desktop/main/agent-task/managed-resume-upload-service.js";
import { knownTexts } from "../src/desktop/renderer/src/i18n/locale.js";
import { verifyResumePdfIntegrity } from "../src/resume/export/pdf-integrity.js";
import type { ResumeStructure } from "../src/resume/types.js";
import { createResumeUploadTools } from "../src/tools/browser/browser-upload-resume.js";
import { pdfOf, textPage } from "./support/small-pdf.js";

const saved = {
  id: "resume-1", title: "Backend", status: "active", qualityStatus: "needs_revision", contentHash: "a".repeat(64),
  qualityIssues: [{ code: "page_underfilled", message: "old words" }, { code: "bullet_count_too_low", message: "x" }],
  structured: { language: "en", contact: null, sections: [] },
};
const measured = { qualified: false, pageCount: 1, violations: [{ code: "page_underfilled", message: "" }] };

async function build(context: TestContext, over: { resume?: object; result?: object; pages?: number; broken?: boolean } = {}) {
  const root = await mkdtemp(join(tmpdir(), "coolto-below-standard-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const resume = { ...saved, ...over.resume };
  const uploads: string[] = [];
  const names: string[] = [];
  const prints: unknown[][] = [];
  const operator = {
    checkWriteAccess: () => ({ ok: true as const }), isReviewing: () => false,
    activeWriteTarget: () => ({ tabId: "tab-1", origin: "https://jobs.example" }),
    readFileFieldLabel: async () => "Resume",
    uploadFile: async (_fillId: string, paths?: readonly string[]) => {
      names.push(basename(paths![0]!));
      uploads.push((await readFile(paths![0]!)).toString());
      return { cancelled: false as const, filenames: ["x.pdf"], fileCount: 1 };
    },
  } as unknown as BrowserPageOperator;
  const checked: unknown[] = [];
  const service = new ManagedResumeUploadService(join(root, "managed"), "https://qa.example", "owner", {} as never,
    { getResume: async () => ({ ...resume }) } as never,
    { compileForPdf: async (...input: unknown[]) => {
      prints.push(input);
      return { result: { ...measured, ...over.result }, pdf: Buffer.from("%PDF as it is") };
    } } as never,
    operator, { verifyIntegrity: async (_pdf, _structure, options) => {
      checked.push(options);
      if (over.broken) throw new Error("text missing");
      return { pageCount: over.pages ?? 1 } as never;
    } });
  const sources = { library: service.chosenResumes() };
  const approvals = createActionApprovalManager({
    experienceWriter: {} as never, importProposalStore: {} as never, browserPageOperator: operator, chosenResumes: sources,
  });
  const upload = () => createResumeUploadTools(operator, approvals, sources)[0]!
    .execute("u", { resumeId: "resume-1", fillId: "f" } as never);
  return { approvals, checked, names, prints, resume, upload, uploads };
}

const rows = (card: { preview: { summary: Array<{ label: string; value: string }> } }) =>
  Object.fromEntries(card.preview.summary.map((field) => [field.label, field.value]));

// A resume the user had confirmed and saved could not be sent to a site at all.
test("a below-standard resume goes to the page after a card that names pages and reasons", async (context) => {
  const app = await build(context);
  const result = await app.upload();
  const card = app.approvals.listPending()[0]!;
  assert.equal(rows(card)["页数"], "1");
  assert.equal(rows(card)["未达标原因"], "内容还没写满一页、有的经历写得太少");
  assert.match(card.preview.warnings![0]!, /未达标/u);
  assert.match(JSON.stringify(result), /belowStandard/u);
  assert.equal(app.uploads.length, 0);
  await app.approvals.resolve(card.id, { type: "accept" });
  assert.deepEqual(app.uploads, ["%PDF as it is"]);
  assert.equal(app.prints.length, 1, "the site gets the very file the card was made for");
  assert.equal(app.prints[0]![3], true);
  for (const text of [...card.preview.warnings!, "未达标原因", "没有通过质量检查"]) assert.ok(knownTexts()[text], text);
});

test("a resume of two pages may go when the user accepts its card", async (context) => {
  const app = await build(context, { pages: 2, resume: { qualityStatus: "passed", qualityIssues: [] },
    result: { pageCount: 2, violations: [{ code: "multiple_pages", message: "" }, { code: "page_overflow", message: "" }] } });
  await app.upload();
  const card = app.approvals.listPending()[0]!;
  assert.equal(rows(card)["页数"], "2");
  assert.equal(rows(card)["未达标原因"], "内容超出一页");
  assert.deepEqual(app.checked, [{ anyPageCount: true }]);
  await app.approvals.resolve(card.id, { type: "accept" });
  assert.equal(app.uploads.length, 1);
});

test("a qualified resume gets no warning about its quality", async (context) => {
  const app = await build(context, { resume: { qualityStatus: "passed", qualityIssues: [] }, result: { qualified: true, violations: [] } });
  await app.upload();
  const card = app.approvals.listPending()[0]!;
  assert.equal(rows(card)["未达标原因"], undefined);
  assert.equal(card.preview.warnings!.length, 1);
});

test("archived, broken and incomplete resumes never get a card", async (context) => {
  const refused = [
    [await build(context, { resume: { status: "archived" } }), /已归档/u],
    [await build(context, { result: { violations: [{ code: "font_unavailable", message: "" }] } }), /不能生成完整的 PDF/u],
    [await build(context, { broken: true }), /缺少文字或字体/u],
  ] as const;
  for (const [app, reason] of refused) {
    await assert.rejects(app.upload(), (error: Error) => {
      assert.match(error.message, reason);
      assert.ok(knownTexts()[error.message], error.message);
      return true;
    });
    assert.equal(app.approvals.listPending().length, 0);
    assert.equal(app.uploads.length, 0);
  }
});

test("a resume archived while the card waited is not uploaded", async (context) => {
  const app = await build(context);
  await app.upload();
  app.resume.status = "archived";
  await app.approvals.resolve(app.approvals.listPending()[0]!.id, { type: "accept" }).catch(() => undefined);
  assert.equal(app.uploads.length, 0);
});

test("a resume renamed while its card waited is not uploaded under a name the user never saw", async (context) => {
  const app = await build(context);
  await app.upload();
  const card = app.approvals.listPending()[0]!;
  app.resume.title = "Backend for the other company";
  await app.approvals.resolve(card.id, { type: "accept" }).catch(() => undefined);
  assert.deepEqual(app.names, []);
});

test("a resume that was renamed after an upload goes out under the name on its card", async (context) => {
  const app = await build(context);
  for (const title of ["Backend", "Backend Berlin"]) {
    app.resume.title = title;
    await app.upload();
    const card = app.approvals.listPending()[0]!;
    await app.approvals.resolve(card.id, { type: "accept" });
    assert.equal(app.names.at(-1), rows(card)["文件"]);
  }
  assert.equal(new Set(app.names).size, 2);
});

test("the uploaded file carries the person's name, as the exported one does", async (context) => {
  const app = await build(context, { resume: { structured: { language: "zh", contact: { name: "陈小雨" }, sections: [] } } });
  await app.upload();
  const card = app.approvals.listPending()[0]!;
  await app.approvals.resolve(card.id, { type: "accept" });
  assert.equal(rows(card)["文件"], "陈小雨-Backend.pdf");
  assert.deepEqual(app.names, ["陈小雨-Backend.pdf"]);
});

test("the text of every page is checked, not only of the first", async () => {
  const structure = (name: string) => ({ language: "en", contact: { name, email: null, phone: null, location: null }, sections: [] }) as ResumeStructure;
  const pdf = pdfOf([textPage(["first"]), textPage(["Alice Chen"])]);
  const reasons = async (name: string, options?: { anyPageCount?: boolean }) =>
    verifyResumePdfIntegrity(pdf, structure(name), options).then(() => "", (error: Error) => error.message);
  // The font and size of this small file never pass; the page count and the text are what counts here.
  assert.match(await reasons("Alice Chen"), /pdf_page_count/u);
  assert.doesNotMatch(await reasons("Alice Chen", { anyPageCount: true }), /pdf_page_count|pdf_text_missing/u);
  assert.match(await reasons("Bob", { anyPageCount: true }), /pdf_text_missing:Bob/u);
});
