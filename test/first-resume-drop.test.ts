// A resume dropped into the first chat waited for a second click, which sent a question about what the file was.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ref } from "vue";

import { firstResumeKind, keepAttachedOriginal } from "../src/desktop/main/attachments/first-resume.js";
import { looksLikeJobPosting } from "../src/files/resume-recognition.js";
import { SelectedFileRegistry } from "../src/files/selected-file-registry.js";
import { pdfOf, RESUME_LINES, textPage } from "./support/small-pdf.js";

const sends = () => calls.filter((call) => call.startsWith("send")).length;
const state = { experiences: 0, originals: 0, written: 0, kind: "resume" as string | undefined, key: true };
const calls: string[] = [];
(globalThis as unknown as { window: unknown }).window = { coolto: {
  aiProvider: { get: async () => ({ hasApiKey: state.key, baseUrl: "https://api.example.test/v1", model: "m" }) },
  experiences: { search: async () => ({ items: Array(state.experiences).fill({}) }) },
  deliveryResumeFiles: { list: async () => Array(state.originals).fill({}) },
  library: { list: async () => Array(state.written).fill({}) },
  attachments: {
    resumeKind: async () => state.kind,
    keepOriginal: async () => { calls.push("keep"); return { title: "王小明" }; },
  },
} };
// Renderer modules; the variable keeps them out of the Node program of the type check.
const renderer = "../src/desktop/renderer/src/";
const { useHomeActions } = await import(`${renderer}app/home-actions.js`);

function home(shell: object = {}) {
  calls.length = 0;
  return useHomeActions({
    current: ref({ id: "chat-1" }),
    conversationAttachment: {
      attachment: ref({ id: "file-1", filename: "简历.pdf" }), takeOff: async () => { calls.push("take off"); },
    },
    send: async (text: string) => { calls.push(`send ${text.slice(0, 8)}`); },
    ...shell,
  } as never, { nextJob: () => undefined, refresh: async () => { calls.push("refresh"); } });
}

test("the first resume handed over is sorted at once, or kept when no model is connected", async () => {
  await home().takeDropped();
  assert.deepEqual(calls, ["keep", "refresh", "send 请把这份材料尽可"], "the file is kept before the card that may get lost");

  state.key = false;
  const without = home();
  await without.takeDropped();
  assert.deepEqual(calls, ["keep", "take off", "refresh"]);
  assert.match(without.notice.value.text, /已保存《王小明》/u);
  state.key = true;
});

test("a posting, or a file for somebody who has a resume already, stays attached and nothing happens", async () => {
  for (const [change, back] of [
    [{ kind: "job" }, { kind: "resume" }], [{ experiences: 1 }, { experiences: 0 }],
    [{ originals: 1, key: false }, { originals: 0, key: true }], [{ written: 1 }, { written: 0 }],
  ]) {
    Object.assign(state, change);
    await home().takeDropped();
    assert.deepEqual(calls, [], JSON.stringify(change));
    Object.assign(state, back);
  }
});

test("a kept file that was never organised does not stop the next one, and is not kept twice", async () => {
  state.originals = 1;
  await home().takeDropped();
  assert.deepEqual(calls, ["send 请把这份材料尽可"]);
  state.originals = 0;
});

test("a second resume handed over before the first is confirmed is not sent for organising again", async () => {
  const api = (globalThis as unknown as { window: { coolto: Record<string, unknown> } }).window.coolto;
  let waiting = 0;
  api.agent = { pendingApprovals: async () => Array(waiting).fill({}) };
  const actions = home();
  await actions.takeDropped();
  assert.equal(sends(), 1);
  waiting = 1;
  await actions.takeDropped();
  assert.equal(sends(), 1, "sent again while its card waited");
  // Refused or answered without saving anything: the next file is the first one again.
  waiting = 0;
  await actions.takeDropped();
  assert.equal(sends(), 2);
});

test("nor while the answer about the first one is still being written", async () => {
  let answered = () => {};
  const actions = home({ send: () => { calls.push("send"); return new Promise<void>((resolve) => { answered = resolve; }); } });
  const first = actions.takeDropped();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await actions.takeDropped();
  assert.equal(sends(), 1);
  answered();
  await first;
});

test("a job description is not taken for a resume", () => {
  assert.equal(looksLikeJobPosting("后端开发工程师\n岗位职责\n1、负责订单系统\n任职要求\n1、熟悉 Go"), true);
  assert.equal(looksLikeJobPosting("Data Engineer\nWe are hiring.\nRequirements\nSQL and Python"), true);
  assert.equal(looksLikeJobPosting("招聘：产品经理，上海，20-30K，有意者发简历到 hr@example.com"), true);
  assert.equal(looksLikeJobPosting(RESUME_LINES.join("\n")), false);
  // Unusual headings, but the user's own time line: not a posting.
  assert.equal(looksLikeJobPosting("王小明\n实习\n2023.06 - 2023.09 某公司 负责招聘系统，岗位职责包括接口开发"), false);
});

test("a PDF on this computer is told apart and kept by its bytes", async () => {
  const folder = await mkdtemp(join(tmpdir(), "coolto-first-resume-"));
  try {
    await writeFile(join(folder, "cv.pdf"), pdfOf([textPage(RESUME_LINES)]));
    await writeFile(join(folder, "jd.pdf"), pdfOf([textPage(["Data Engineer", "Requirements", "SQL and Python"])]));
    await writeFile(join(folder, "notes.txt"), "notes");
    const files = new SelectedFileRegistry();
    const [cv, jd, notes] = await files.registerPaths(["cv.pdf", "jd.pdf", "notes.txt"].map((name) => join(folder, name)));
    assert.equal(await firstResumeKind(files, cv!.id), "resume");
    assert.equal(await firstResumeKind(files, jd!.id), "job");
    assert.equal(await firstResumeKind(files, notes!.id), undefined);
    assert.equal(await firstResumeKind(files, 7), undefined);
    const saved: string[] = [];
    const kept = await keepAttachedOriginal(files, cv!.id, { importContent: async (name, content) => {
      saved.push(`${name} ${content.length > 0}`); return { title: "cv" } as never; } });
    assert.deepEqual([kept, saved], [{ title: "cv" }, ["cv.pdf true"]]);
    await assert.rejects(keepAttachedOriginal(files, "gone", {} as never), /已经不在/u);
  } finally { await rm(folder, { recursive: true, force: true }); }
});
