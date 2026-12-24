import assert from "node:assert/strict";
import test from "node:test";

import { PictureTextReader } from "../src/material/picture-text.js";
import { oneOcrAtATime } from "../src/material/ocr-turns.js";
import type { MaterialOcrRequest, MaterialOcrResult } from "../src/material/material-ocr-service.js";
import { knownTexts } from "../src/desktop/renderer/src/i18n/locale.js";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const result = (text: string): MaterialOcrResult =>
  ({ text, overallConfidence: 0.9, segments: [], engine: { name: "t", version: "1" } });

function worker(answer: (request: MaterialOcrRequest) => Promise<MaterialOcrResult>) {
  const requests: MaterialOcrRequest[] = [];
  return { requests, port: {
    process: (request: MaterialOcrRequest) => { requests.push(request); return answer(request); },
    cancel: async () => undefined, close: async () => undefined,
  } };
}

// A pasted screenshot of a job only got the answer that the chat cannot read pictures.
test("the text of a picture is recognized without storing the picture", async () => {
  const { requests, port } = worker(async () => result("后端开发工程师\n\n熟悉 Go"));
  const reader = new PictureTextReader(port);
  assert.equal(await reader.read(PNG), "后端开发工程师\n\n熟悉 Go");
  assert.equal(await reader.read(JPG), "后端开发工程师\n\n熟悉 Go");
  assert.deepEqual(requests.map((request) => request.mediaKind), ["png", "jpeg"]);
  const [request] = requests;
  assert.match(request!.contentHash, /^[0-9a-f]{64}$/u);
  assert.notEqual(requests[0]!.jobId, requests[1]!.jobId);
  assert.ok(Date.parse(request!.deadlineAt) > Date.now());
});

test("what cannot be recognized is said in words the user can act on", async () => {
  const silent = new PictureTextReader(worker(async () => result("  \n")).port);
  await assert.rejects(silent.read(PNG), /没有识别出文字/u);
  await assert.rejects(silent.read(Uint8Array.from([0x47, 0x49, 0x46])), /PNG 和 JPG/u);
  await assert.rejects(silent.read(new Uint8Array(20 * 1024 * 1024 + 1)), /20 MB/u);
  await assert.rejects(silent.read("C:/secret.png" as never), /PNG 和 JPG/u);
  const broken = new PictureTextReader(worker(async () => { throw new Error("ENOENT: C:\\Users\\me\\x"); }).port);
  await assert.rejects(broken.read(PNG), (error: Error) => {
    assert.doesNotMatch(error.message, /Users/u);
    return true;
  });
  for (const text of ["图片里没有识别出文字，请换一张更清楚的截图", "对话只能识别 PNG 和 JPG 图片，请截图后粘贴，或另存为 PNG 再添加",
    "图片超过 20 MB，请缩小或截取需要的部分", "正在识别图片里的文字…", "已识别图片里的文字。可能有错字，请先核对再发送。", "取消识别"]) {
    assert.ok(knownTexts()[text], `not translated: ${text}`);
  }
});

test("a picture waits for the scan that is being recognized, and still gets its full time", async () => {
  const running: string[] = [];
  let most = 0;
  const finish: Array<() => void> = [];
  const { requests, port } = worker((request) => new Promise((resolve) => {
    running.push(request.jobId); most = Math.max(most, running.length);
    finish.push(() => { running.splice(running.indexOf(request.jobId), 1); resolve(result("文字")); });
  }));
  const turns = oneOcrAtATime(port);
  const scan = turns.process({ jobId: "scan", deadlineAt: new Date(Date.now() + 600_000).toISOString() } as MaterialOcrRequest);
  const picture = turns.process({ jobId: "picture", deadlineAt: new Date(Date.now() + 1_000).toISOString() } as MaterialOcrRequest);
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.deepEqual(running, ["scan"]);
  finish.shift()!();
  await scan;
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(running, ["picture"]);
  assert.ok(Date.parse(requests[1]!.deadlineAt) - Date.now() > 960, "waiting does not use up its time");
  finish.shift()!();
  await picture;
  assert.equal(most, 1);
});

test("a failed or closed worker does not block the pictures after it", async () => {
  let calls = 0;
  const turns = oneOcrAtATime(worker(async () => {
    calls += 1;
    if (calls === 1) throw new Error("文字识别意外中断，请重试");
    return result("好");
  }).port);
  const reader = new PictureTextReader(turns);
  const [first, second] = await Promise.allSettled([reader.read(PNG), reader.read(PNG)]);
  assert.equal(first!.status, "rejected");
  assert.equal(second!.status, "fulfilled");
});

// Non-literal specifiers keep renderer modules out of the Node type check.
const renderer = "../src/desktop/renderer/src";
const answers: Array<{ resolve: (text: string) => void; reject: (error: Error) => void }> = [];
const stopped: string[] = [];
(globalThis as any).window = { coolto: { material: {
  readPicture: () => new Promise((resolve, reject) => { answers.push({ resolve, reject }); }),
  cancelReadPicture: async (id: string) => { stopped.push(id); },
} } };
const { ref, effectScope, nextTick } = await import("vue");
const { isPictureFile, usePictureText } = await import(`${renderer}/chat/use-picture-text.js`);
const { subscribeComposerDraft } = await import(`${renderer}/chat/composer-draft-channel.js`);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the recognized text goes into the message box to be checked, never straight to the agent", async () => {
  const drafts: Array<[string, unknown]> = [];
  const stop = subscribeComposerDraft((text: string, options: unknown) => { drafts.push([text, options]); });
  const chat = ref("c-1");
  const scope = effectScope();
  const pictures = scope.run(() => usePictureText(() => chat.value));
  const shot = new File([PNG], "image.png", { type: "image/png" });
  assert.equal(isPictureFile(shot), true);
  assert.equal(isPictureFile(new File([], "a.webp", { type: "image/webp" })), false);

  void pictures.read(shot); await settle();
  assert.equal(pictures.reading.value, true);
  answers.shift()!.resolve("后端开发工程师"); await settle();
  assert.deepEqual(drafts, [["后端开发工程师", { append: true }]], "what was typed already stays");
  assert.match(pictures.notice.value, /先核对/u);

  // Stopped, or another chat opened: the text must not turn up later or somewhere else.
  void pictures.read(shot); await settle();
  pictures.cancel();
  assert.equal(pictures.reading.value, false);
  void pictures.read(shot); await settle();
  chat.value = "c-2"; await nextTick();
  assert.equal(stopped.length, 2, "the host is told to stop both");
  for (const answer of answers.splice(0)) answer.resolve("迟到的文字");
  await settle();
  assert.equal(drafts.length, 1);

  void pictures.read(shot, 2); await settle();
  answers.shift()!.reject(new Error("Error invoking remote method 'material:read-picture': Error: 图片里没有识别出文字，请换一张更清楚的截图"));
  await settle();
  assert.equal(pictures.error.value, "图片里没有识别出文字，请换一张更清楚的截图");
  void pictures.read({ size: 21 * 1024 * 1024, name: "big.png" } as File); await settle();
  assert.match(pictures.error.value, /20 MB/u);
  assert.equal(answers.length, 0);
  scope.stop(); stop();
});

test("a picture picked in the file dialog is read like a pasted one, a document is attached", async () => {
  const { mkdtemp, mkdir, rm, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { chosenPicture } = await import("../src/desktop/main/attachments/chosen-picture.js");
  const folder = await mkdtemp(join(tmpdir(), "coolto-chosen-picture-"));
  try {
    await writeFile(join(folder, "岗位.PNG"), PNG);
    await writeFile(join(folder, "photo.jpeg"), JPG);
    await mkdir(join(folder, "folder.png"));
    const picked = await chosenPicture(join(folder, "岗位.PNG"));
    assert.deepEqual([picked?.filename, picked?.type, picked && [...picked.picture]], ["岗位.PNG", "image/png", [...PNG]]);
    assert.equal((await chosenPicture(join(folder, "photo.jpeg")))?.type, "image/jpeg");
    assert.equal(await chosenPicture(join(folder, "简历.pdf")), undefined, "documents go the usual way");
    await assert.rejects(chosenPicture(join(folder, "folder.png")), /已失效的附件/u);
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test("a picture added while another is read, or a message sent meanwhile, does not vanish without a word", async () => {
  const drafts: string[] = [];
  const stop = subscribeComposerDraft((text: string) => { drafts.push(text); });
  const scope = effectScope();
  const pictures = scope.run(() => usePictureText(() => "c-1"));
  const shot = (name: string) => new File([PNG], name, { type: "image/png" });
  void pictures.read(shot("first.png")); await settle();
  void pictures.read(shot("second.png")); await settle();
  assert.equal(answers.length, 1);
  answers.shift()!.resolve("第一张"); await settle();
  assert.match(pictures.error.value ?? "", /一次只能识别一张图片，这次识别了“first.png”/u);

  void pictures.read(shot("third.png")); await settle();
  assert.equal(pictures.error.value, undefined);
  pictures.moveOn();
  assert.equal(pictures.reading.value, true, "the picture was not part of the message");
  answers.shift()!.resolve("第三张"); await settle();
  assert.deepEqual(drafts, ["第一张", "第三张"]);
  assert.equal(pictures.error.value, undefined, "the picture skipped before is told once");
  pictures.moveOn();
  assert.equal(pictures.notice.value, undefined);
  scope.stop(); stop();
});
