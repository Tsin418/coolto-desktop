import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";

import { ConversationSelectedFiles } from "../src/desktop/main/conversation-selected-files.js";
import { ExperienceMaterialIngestionStore } from "../src/experience/material-ingestion-store.js";
import type { ScannedPageReader } from "../src/files/selected-document.js";
import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import { PictureTextReader } from "../src/material/picture-text.js";
import type { MaterialOcrRequest } from "../src/material/material-ocr-service.js";
import { createSelectedFileTools } from "../src/tools/selected-files.js";
import { pdfOf, RESUME_LINES, SCANNED_PAGE, textPage } from "./support/small-pdf.js";

const RESUME_TEXT = RESUME_LINES.join("\n");

async function attach(context: TestContext, pages: readonly string[], scans?: ScannedPageReader) {
  const directory = await mkdtemp(join(tmpdir(), "coolto-scan-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "resume.pdf");
  await writeFile(path, pdfOf(pages));
  const files = new SelectedFileRegistry(scans);
  const [file] = await files.registerPaths([path]);
  const [, parse] = createSelectedFileTools(files);
  return { files, path, fileId: file!.id, parse: (signal?: AbortSignal) => parse!.execute("p", { fileId: file!.id }, signal) };
}

function scansWith(texts: Record<number, string>) {
  const asked: number[][] = [];
  const reader: ScannedPageReader = { readPages: async (_pdf, pages) => {
    asked.push([...pages]);
    return pages.map((page) => texts[page] ?? "");
  } };
  return { asked, reader };
}

const answerOf = (result: { content: Array<{ type: string; text?: string }> }) =>
  JSON.parse(result.content[0]!.text!) as { kind: string; next: string; note?: string; text: string };

// The chat sent the user to another page to recognize the scan and paste its text back.
test("a scanned resume is read in the chat, once, and says that it was recognized", async (context) => {
  const { asked, reader } = scansWith({ 1: RESUME_TEXT });
  const { files, fileId, parse } = await attach(context, [SCANNED_PAGE], reader);
  assert.equal(await (await files.reading(fileId)).kind(), "scan");
  assert.deepEqual(asked, [], "knowing that it is a scan must not start the recognition");
  const answer = answerOf(await parse());
  assert.equal(answer.text, RESUME_TEXT);
  assert.equal(answer.kind, "resume");
  assert.match(answer.next, /prepare_experience_import/u);
  assert.match(answer.note!, /第 1 页的文字由本机识别.*核对姓名、电话/u);
  await parse();
  assert.deepEqual(asked, [[1]]);
});

test("only the pages without text are recognized, and they stay in their place", async (context) => {
  const { asked, reader } = scansWith({ 2: "from the scan" });
  const { parse } = await attach(context, [textPage(["first page"]), SCANNED_PAGE, textPage(["third page"]), SCANNED_PAGE], reader);
  const answer = answerOf(await parse());
  assert.deepEqual(asked, [[2, 4]]);
  assert.equal(answer.text, "first page\n\nfrom the scan\n\nthird page");
  assert.equal(answer.kind, "material");
  assert.match(answer.note!, /第 2 页的文字由本机识别/u);
  assert.match(answer.note!, /第 4 页是图片，没有识别出文字/u);
});

test("a scan that cannot be read says what to do, and is tried again when asked again", async (context) => {
  let calls = 0;
  const { parse } = await attach(context, [SCANNED_PAGE], { readPages: async () => {
    calls += 1;
    throw new Error("文字识别意外中断，请重试");
  } });
  for (const _ of [1, 2]) {
    await assert.rejects(parse(), (error: Error) => {
      assert.match(error.message, /“resume\.pdf”是图片或扫描件，本机识别没有成功：文字识别意外中断.*直接粘贴到对话/u);
      assert.doesNotMatch(error.message, /「附件与材料」/u);
      return true;
    });
  }
  assert.equal(calls, 2);
  const empty = await attach(context, [SCANNED_PAGE], scansWith({}).reader);
  await assert.rejects(empty.parse(), /没有识别出文字.*直接粘贴到对话/u);
  // The readable pages of a file are not lost with the others.
  const mixed = await attach(context, [textPage(["first page"]), SCANNED_PAGE], { readPages: async () => { throw new Error("x"); } });
  assert.equal(answerOf(await mixed.parse()).text, "first page");
});

test("stopping the answer ends the wait for the recognition, not the recognition", async (context) => {
  let finish = (_texts: string[]) => {};
  const { parse } = await attach(context, [SCANNED_PAGE], { readPages: () => new Promise((resolve) => { finish = resolve; }) });
  const stop = new AbortController();
  const waiting = parse(stop.signal);
  await new Promise((resolve) => setTimeout(resolve, 300));
  stop.abort(new Error("stopped"));
  await assert.rejects(waiting, /stopped/u);
  finish(["recognized"]);
  assert.equal(answerOf(await parse()).text, "recognized");
});

test("recognized material goes into an experience under a name that says so", async (context) => {
  const labels: string[] = [];
  const { files, fileId } = await attach(context, [SCANNED_PAGE], scansWith({ 1: "Built a crawler." }).reader);
  const store = new ExperienceMaterialIngestionStore(files, { commit: async (input) => {
    labels.push(input.sourceLabel);
    return { experienceId: "e-1", experienceTitle: "t", revisionId: "r-1", deduplicated: false, sectionCount: 1 } as never;
  } });
  const { sessionId, chunks } = await store.begin({ kind: "file", fileId, selectedTexts: [] } as never,
    { kind: "existing", experienceId: "e-1" } as never);
  await store.record({ sessionId, chunks: [{ chunkId: chunks[0]!.chunkId, detailedText: "Built a crawler." }] });
  assert.deepEqual(labels, ["resume.pdf（本机识别，请核对）"]);
});

test("the kind of each attachment is known before the message is sent", async (context) => {
  const { path } = await attach(context, [textPage(RESUME_LINES)]);
  const chats = new ConversationSelectedFiles();
  const file = await chats.replace("c-1", path);
  assert.deepEqual([...await chats.kinds("c-1")], [[file.id, "resume"]]);
  assert.deepEqual([...await chats.kinds("other")], []);
});

test("the worker is asked for the pages, within the time it accepts", async () => {
  const requests: MaterialOcrRequest[] = [];
  const reader = new PictureTextReader({ process: async (request) => {
    requests.push(request);
    return { text: "a", pageTexts: ["a", ""], overallConfidence: 1, segments: [], engine: { name: "t", version: "1" } };
  }, cancel: async () => undefined });
  assert.deepEqual(await reader.readPages(pdfOf([SCANNED_PAGE]), [1, 3]), ["a", ""]);
  assert.deepEqual([requests[0]!.mediaKind, requests[0]!.pages], ["scanned_pdf", [1, 3]]);
  await reader.readPages(pdfOf([SCANNED_PAGE]), Array.from({ length: 50 }, (_, index) => index + 1));
  assert.ok(Date.parse(requests[1]!.deadlineAt) <= Date.now() + 600_000);
});

test("stopping the answer stops the recognition of the scan in the host", async () => {
  const started: string[] = [];
  const stopped: string[] = [];
  let fail = (): void => undefined;
  const reader = new PictureTextReader({
    process: (request) => new Promise((_resolve, reject) => {
      started.push(request.jobId);
      fail = () => reject(new Error("已取消识别"));
    }),
    cancel: async (jobId) => { stopped.push(jobId); fail(); },
  });
  const stop = new AbortController();
  const reading = assert.rejects(reader.readPages(pdfOf([SCANNED_PAGE]), [1], stop.signal), /已取消识别/u);
  stop.abort();
  await reading;
  assert.deepEqual(stopped, started);
  await assert.rejects(reader.readPages(pdfOf([SCANNED_PAGE]), [1], stop.signal), { name: "AbortError" });
  assert.equal(started.length, 1, "nothing starts for an answer already stopped");

  // A picture given up in the message box or the notice box is named by its request.
  const picture = assert.rejects(reader.read(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]), "request-1"), /已取消识别/u);
  await reader.cancel("request-1");
  await picture;
  assert.equal(stopped.at(-1), "picture-request-1");
  await reader.cancel("../not an id");
  assert.equal(stopped.length, 2);
});

test("a sent file leaves the message box, but the next answer can still read it", async (context) => {
  const { path } = await attach(context, [textPage(RESUME_LINES)]);
  const chats = new ConversationSelectedFiles();
  const first = await chats.replace("c-1", path);
  await chats.kinds("c-1"); // asked for when the message is sent
  chats.remove("c-1", first.id);
  assert.deepEqual(chats.list("c-1"), []);
  const registry = chats.forConversation("c-1");
  const [, parse] = createSelectedFileTools(registry);
  assert.equal(answerOf(await parse!.execute("p", { fileId: first.id })).kind, "resume");
  assert.throws(() => chats.remove("c-1", first.id), /未找到/u);
  // Only the last one: a chat does not collect the files of all its messages.
  const second = await chats.replace("c-1", path);
  await chats.kinds("c-1");
  chats.remove("c-1", second.id);
  await assert.rejects(registry.read(first.id), /未找到/u);
  await assert.rejects(chats.forConversation("c-2").read(second.id), /未找到/u);
  chats.release("c-1");
  await assert.rejects(registry.read(second.id), /未找到/u);
});

test("a file the user takes out before sending it cannot be read any more", async (context) => {
  const { path } = await attach(context, [textPage(RESUME_LINES)]);
  const chats = new ConversationSelectedFiles();
  const file = await chats.replace("c-1", path);
  chats.remove("c-1", file.id);
  await assert.rejects(chats.forConversation("c-1").read(file.id), /未找到/u);
});
