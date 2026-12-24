import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";

import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import type { ExperienceCreateInput } from "../src/api/types.js";
import { DeliveryResumeFileRepository } from "../src/delivery-resume-files/file-repository.js";
import { buildAttachmentNotice } from "../src/desktop/main/attachment-notice.js";
import { handedOverFileUnused } from "../src/desktop/main/handed-over-file.js";
import { translateSentences } from "../src/desktop/renderer/src/i18n/host-sentences.js";
import { setLocale, translateFormat } from "../src/desktop/renderer/src/i18n/locale.js";
import type { ScannedPageReader } from "../src/files/selected-document.js";
import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";
import {
  mergeExperienceImportResult, parseExperienceImportResult, type ExperienceImportResultDetails,
} from "../src/import/result-artifact.js";
import { presentExperienceImportResult } from "../src/import/result-presentation.js";
import { createToolRegistry } from "../src/tools/registry.js";
import { pdfOf, RESUME_LINES, SCANNED_PAGE, textPage } from "./support/small-pdf.js";

// The renderer resolves its imports without extensions, so the Node type check must not follow this one.
const renderer = "../src/desktop/renderer/src/app/approval-field-value.js";
const { approvalFieldValue } = await import(renderer) as { approvalFieldValue(field: { label: string; value: string }): string };

const plain = {
  encodeText: (value: string) => Buffer.from(value, "utf8"), decodeText: (value: Uint8Array) => Buffer.from(value).toString("utf8"),
  encodeBytes: (value: Uint8Array) => value, decodeBytes: (value: Uint8Array) => value,
};
const CANDIDATES = [
  { category: "work", title: "Software Engineer", organization: "Example Inc.", content: "Built the billing service for 2M users." },
  { category: "education", title: "Example University", content: "Example University" },
];

async function chatWith(context: TestContext, pdf: Buffer, options: { scans?: ScannedPageReader; known?: string[]; refuse?: string[] } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "coolto-import-original-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "Alice 简历.pdf");
  await writeFile(path, pdf);
  const attached = new SelectedFileRegistry(options.scans);
  const [file] = await attached.registerPaths([path]);
  const originals = new DeliveryResumeFileRepository("owner", join(directory, "originals"), plain);
  const written: ExperienceCreateInput[] = [];
  const importProposalStore = new ExperienceImportProposalStore();
  const results: ExperienceImportResultDetails[] = [];
  const approvals = createActionApprovalManager({
    importProposalStore, originalResumes: originals,
    experienceWriter: { createExperience: async (input: ExperienceCreateInput) => {
      if (options.refuse?.includes(input.title)) throw new Error("磁盘空间不足，没有存成");
      written.push(input);
      return { id: `e-${written.length}` } as never;
    } } as never,
  });
  approvals.subscribe((event) => {
    if (event.type === "approval.completed") results.push(parseExperienceImportResult(event.details)!);
  });
  const known = (options.known ?? []).map((title, index) => ({
    id: `known-${index}`, title, category: "work", organization: "Example Inc.", role: null, startDate: null, endDate: null, tags: [],
  }));
  const tools = createToolRegistry({
    experienceReader: { searchExperiences: async () => ({ items: known, nextCursor: null }), getExperience: async () => { throw new Error("unused"); } } as never,
    importProposalStore, approvalManager: approvals, selectedFileRegistry: attached, deliveryResumeFiles: originals,
    userProfileReader: { getUserProfile: async () => ({ fullName: null, phone: null, contactEmail: null, location: null,
      linkedinUrl: null, githubUrl: null, personalWebsite: null }) } as never,
  });
  const prepare = async (over: object = {}) => {
    await tools.find((tool) => tool.name === "prepare_experience_import")!.execute("i", {
      sourceType: "file", fileId: file!.id, candidates: CANDIDATES, ...over,
    } as never);
    return approvals.listPending().at(-1)!;
  };
  const answer = async (over: object = {}) => {
    const result = await tools.find((tool) => tool.name === "prepare_experience_import")!.execute("i", {
      sourceType: "file", fileId: file!.id, candidates: CANDIDATES, ...over,
    } as never);
    return (result.content[0] as { text: string }).text;
  };
  return { answer, attached, approvals, file: file!, originals, prepare, results, written };
}

const originalLine = (request: { preview: { summary: Array<{ label: string; value: string }> } }) =>
  request.preview.summary.find((field) => field.label === "原件")?.value;

test("one card puts in the resume file and every experience", async (context) => {
  const pdf = pdfOf([textPage(RESUME_LINES)]);
  const chat = await chatWith(context, pdf);
  const card = await chat.prepare();
  assert.equal(originalLine(card), "保存为原始简历");
  assert.equal(card.preview.summary.find((field) => field.label === "来源")?.value, "Alice 简历.pdf");
  assert.deepEqual(await chat.originals.list(), [], "nothing is stored before the user agrees");
  assert.doesNotMatch(JSON.stringify(card), /"content":\{/u);

  await chat.approvals.resolve(card.id, { type: "accept" });
  const [stored, ...others] = await chat.originals.list();
  assert.equal(others.length, 0);
  assert.equal(stored!.originalFilename, "Alice 简历.pdf");
  assert.deepEqual(Buffer.from(await chat.originals.content(stored!.id)), pdf);
  assert.equal(chat.written.length, 2);
  const artifact = mergeExperienceImportResult(undefined, chat.results[0]!);
  assert.deepEqual(artifact.originalFile, { fileId: stored!.id, title: stored!.title });
  assert.match(presentExperienceImportResult(artifact).summary, /已入库 2 条 · 原件已存为原始简历/u);
});

test("the same file is stored once, and a card for a known resume says so", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(RESUME_LINES)]));
  await chat.approvals.resolve((await chat.prepare()).id, { type: "accept" });
  const again = await chat.prepare();
  assert.equal(originalLine(again), "已在原始简历里，不重复保存");
  await chat.approvals.resolve(again.id, { type: "accept" });
  assert.equal((await chat.originals.list()).length, 1);
  assert.ok(chat.results[1]!.originalFile, "the user can still go on and apply with it");
});

test("a card the user asks to change still keeps the file, though the attachment is gone", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(RESUME_LINES)]));
  const first = await chat.prepare();
  chat.attached.clear();
  await chat.approvals.resolve(first.id, { type: "custom", text: "去掉教育经历" });
  const revised = await chat.prepare({ candidates: CANDIDATES.slice(0, 1) });
  assert.equal(originalLine(revised), "保存为原始简历");
  await chat.approvals.resolve(revised.id, { type: "accept" });
  assert.equal((await chat.originals.list()).length, 1);
  assert.equal(chat.written.length, 1);
});

// "看看这份简历" and then "导入吧": the attachment leaves the message box once the first one is sent.
test("a resume read in one message and imported in the next keeps its file", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(RESUME_LINES)]));
  await chat.attached.reading(chat.file.id);
  chat.attached.markSent();
  chat.attached.remove(chat.file.id);
  assert.deepEqual(chat.attached.list(), []);
  const card = await chat.prepare();
  assert.equal(originalLine(card), "保存为原始简历");
  await chat.approvals.resolve(card.id, { type: "accept" });
  assert.equal((await chat.originals.list()).length, 1);
});

test("the answer says so when the file is no longer there", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(RESUME_LINES)]));
  chat.attached.clear();
  assert.match(await chat.answer(), /fileNotKept.*重新添加文件/u);
  assert.equal(originalLine(chat.approvals.listPending().at(-1)!), undefined);
});

test("a resume with unusual headings is kept when the import holds the contact data in it", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(["Alice Chen", "alice@example.test", "Where I worked", "Example Inc. 2M users"])]));
  assert.equal(originalLine(await chat.prepare()), undefined);
  const card = await chat.prepare({ profile: { fullName: { value: "Alice Chen" }, contactEmail: { value: "alice@example.test" } } });
  assert.equal(originalLine(card), "保存为原始简历");
  assert.equal(originalLine(await chat.prepare({ profile: { contactEmail: { value: "bob@example.test" } } })), undefined);
});

// What is saved here is what a later resume may state; the long way for materials checks it as well.
test("figures and dates that are not in the file are named on the card and to the model", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(RESUME_LINES)]));
  assert.doesNotMatch(await chat.answer(), /原文件里没有/u);
  assert.equal(chat.approvals.listPending().at(-1)!.preview.warnings, undefined);
  const changed = [{ ...CANDIDATES[0]!, content: "Built the billing service for 3M users, 40% faster.", startDate: "2020-05" }, CANDIDATES[1]!];
  assert.match(await chat.answer({ candidates: changed }), /原文件里没有的数字或日期/u);
  const [warning, ...others] = chat.approvals.listPending().at(-1)!.preview.warnings!;
  assert.equal(others.length, 0);
  assert.match(warning!, /“Software Engineer”.*请核对：.*40.*2020-05/u);
  // The warning stands above the buttons, below all the texts; the first rows say it as well.
  const row = chat.approvals.listPending().at(-1)!.preview.summary.find(({ label }) => label === "数字和日期");
  assert.equal(row?.value, "有的不在原文件里，请核对");
  setLocale("en-US");
  try { assert.doesNotMatch(translateSentences(warning!), /\p{Script=Han}/u); } finally { setLocale("zh-CN"); }
});

test("the card for what is still to be retried does not offer to keep the file again", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(RESUME_LINES)]), { refuse: ["Example University"] });
  await chat.approvals.resolve((await chat.prepare()).id, { type: "accept" });
  const retry = chat.approvals.listPending().at(-1)!;
  assert.equal(originalLine(retry), "已在原始简历里，不重复保存");
  assert.equal(retry.preview.items!.length, 1);
  assert.equal((await chat.originals.list()).length, 1);
});

test("the card names only what it saves", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(RESUME_LINES)]));
  const profile = { fullName: { value: "Alice Chen" } };
  assert.match((await chat.prepare({ profile })).description, /：原件、个人信息和经历。/u);
  assert.match((await chat.prepare()).description, /：原件和经历。/u);
  const again = await chatWith(context, pdfOf([textPage(RESUME_LINES)]), { known: ["Software Engineer"] });
  const card = await again.prepare({ profile, candidates: CANDIDATES.slice(0, 1) });
  assert.match(card.description, /：原件和个人信息。/u);
  assert.equal(card.title, "导入个人资料");
});

test("a refused card stores nothing", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(RESUME_LINES)]));
  await chat.approvals.resolve((await chat.prepare()).id, { type: "reject" });
  assert.deepEqual(await chat.originals.list(), []);
  assert.deepEqual(chat.written, []);
});

test("only a resume is kept as an original resume", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(["Project report", "Conversion rose by 12 percent"])]));
  const card = await chat.prepare();
  assert.equal(originalLine(card), undefined);
  await chat.approvals.resolve(card.id, { type: "accept" });
  assert.deepEqual(await chat.originals.list(), []);
  assert.equal(chat.results[0]!.originalFile, undefined);
});

test("with nothing new but the file, the card asks for the file", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(RESUME_LINES)]), { known: ["Software Engineer"] });
  const card = await chat.prepare({ candidates: CANDIDATES.slice(0, 1) });
  assert.equal(card.title, "保存原始简历");
  await chat.approvals.resolve(card.id, { type: "accept" });
  assert.equal((await chat.originals.list()).length, 1);
  const artifact = mergeExperienceImportResult(undefined, chat.results[0]!);
  assert.equal(presentExperienceImportResult(artifact).title, "原始简历已保存");
});

test("a full store does not stop the import, and the card says it before", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(RESUME_LINES)]));
  for (let index = 0; index < 10; index += 1) {
    await chat.originals.importContent(`r${index}.pdf`, pdfOf([textPage([`resume ${index}`])]));
  }
  const card = await chat.prepare();
  assert.equal(originalLine(card), "原始简历已满 10 份，这次不保存");
  await chat.approvals.resolve(card.id, { type: "accept" });
  assert.equal(chat.written.length, 2);
  assert.equal((await chat.originals.list()).length, 10);
});

test("a file that could not be kept is named on the result, and the rest is imported", async (context) => {
  const chat = await chatWith(context, pdfOf([textPage(RESUME_LINES)]));
  const card = await chat.prepare();
  chat.originals.importContent = async () => { throw new Error("磁盘空间不足，没有存成"); };
  await chat.approvals.resolve(card.id, { type: "accept" });
  assert.equal(chat.written.length, 2);
  assert.equal(chat.results[0]!.originalFileError, "磁盘空间不足，没有存成");
});

test("a recognized resume warns about mistakes before it is saved", async (context) => {
  const chat = await chatWith(context, pdfOf([SCANNED_PAGE, SCANNED_PAGE]), {
    scans: { readPages: async () => [RESUME_LINES.join("\n"), ""] },
  });
  const card = await chat.prepare();
  assert.equal(originalLine(card), "保存为原始简历");
  assert.equal(card.preview.warnings?.length, 2);
  // The first lines say it as well: the warning is below the text of every experience.
  const recognized = card.preview.summary.find((field) => field.label === "文字")!;
  assert.equal(recognized.value, "本机识别，请核对");
  setLocale("en-US");
  try {
    for (const text of [card.title, card.description, ...card.preview.warnings!, approvalFieldValue({ label: "原件", value: originalLine(card)! }), approvalFieldValue(recognized)]) {
      assert.doesNotMatch(translateSentences(text), /\p{Script=Han}/u, text);
    }
    const summary = presentExperienceImportResult({ saved: [], failedCount: 0, skippedDuplicateCount: 0, proposalId: "p",
      sourceLabel: null, createdAt: "", updatedAt: "", originalFile: { fileId: "f", title: "t" } }, translateFormat);
    assert.doesNotMatch(`${summary.title}${summary.summary}`, /\p{Script=Han}/u);
  } finally { setLocale("zh-CN"); }
});

test("the message tells the model what to do with a resume, and keeps the parts for long material", () => {
  const resume = { fileId: "attachment-a", filename: "简历.pdf", type: "pdf" as const, sizeBytes: 1, status: "pending" as const };
  const known = buildAttachmentNotice([resume], new Map([["attachment-a", "resume"]]));
  assert.match(known, /宿主已识别这是一份简历.*prepare_experience_import/u);
  assert.match(known, /fileId：attachment-a/u);
  assert.doesNotMatch(known, /再用 begin_experience_material_ingestion/u);
  const material = buildAttachmentNotice([resume], new Map([["attachment-a", "material"]]));
  assert.match(material, /begin_experience_material_ingestion/u);
  assert.doesNotMatch(material, /是不是简历/u);
  for (const kind of ["scan", undefined] as const) {
    const notice = buildAttachmentNotice([resume], new Map(kind ? [["attachment-a", kind]] : []));
    assert.match(notice, /结果里的 kind/u);
    assert.equal(/在本机识别文字/u.test(notice), kind === "scan");
  }
});

test("an imported resume counts as used, so the chat does not say that nothing came of the file", () => {
  const user = { role: "user", content: `<attachment_notice>x</attachment_notice>`, timestamp: 1 } as never;
  const imported = { role: "toolResult", toolName: "prepare_experience_import", toolCallId: "1", isError: false, content: [], timestamp: 2 } as never;
  assert.equal(handedOverFileUnused([user, imported], "这是我的简历"), false);
});
