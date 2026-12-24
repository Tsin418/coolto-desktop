// Found while looking over the shorter steps: each of these did the wrong thing for an ordinary input.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ref } from "vue";

import { looksLikeJobPosting } from "../src/files/resume-recognition.js";
import { isStreetAddress } from "../src/inbox-signals/notice-place.js";
import { companyBesideFacts } from "../src/jd/page/company-card-facts.js";
import { answerableEarly } from "../src/tracker/interview-reminders.js";

const state = { picture: [] as Array<(text: string) => void>, reads: 0, cancelled: 0 };
(globalThis as unknown as { window: unknown }).window = { coolto: {
  aiProvider: { get: async () => ({ hasApiKey: true, baseUrl: "https://api.example.test/v1", model: "m" }) },
  experiences: { search: async () => ({ items: [] }) },
  deliveryResumeFiles: { list: async () => [] },
  library: { list: async () => [] },
  attachments: { resumeKind: async () => "resume" },
} };
// Renderer modules; the variable keeps them out of the Node program of the type check.
const renderer = "../src/desktop/renderer/src/";
const { useHomeActions } = await import(`${renderer}app/home-actions.js`);
const { useNoticePicture } = await import(`${renderer}mail/use-notice-picture.js`);
const { approvalAcceptLabel } = await import(`${renderer}components/approval-accept-label.js`);

test("a posting with its own dates is still a posting", () => {
  assert.equal(looksLikeJobPosting("数据分析师\n岗位职责：分析数据\n任职要求：本科\n毕业时间：2025年9月-2026年8月"), true);
  assert.equal(looksLikeJobPosting("Data Engineer\nRequirements\nSQL\nThe internship runs 2026 - 2027"), true);
});

test("benefits and labels above a headcount are no employer", () => {
  const isName = () => true;
  for (const card of [["团队规模", "3-5人"], ["弹性工作", "20-99人"], ["五险一金", "0-20人"], ["带薪年假", "战略投资"]]) {
    assert.equal(companyBesideFacts(card, isName), undefined, card.join(" "));
  }
  assert.equal(companyBesideFacts(["华为", "民营公司", "10000人以上"], isName), "华为");
});

test("a meeting room at a street address is on site; an online meeting is not", () => {
  assert.equal(isStreetAddress("浦东新区张江路88号3楼会议室"), true);
  assert.equal(isStreetAddress("腾讯会议 123 456 789"), false);
  assert.equal(isStreetAddress("飞书会议，链接另发"), false);
});

test("a result is not offered ahead of time once the application has ended", () => {
  const round = { id: "i", applicationId: "a", roundNumber: 1, scheduledAt: null, durationMinutes: null, status: "scheduled" as const, updatedAt: "2026-12-01T00:00:00Z" };
  assert.equal(answerableEarly(round, [round], "interviewing"), true);
  for (const status of ["offer", "rejected", "no_response"] as const) assert.equal(answerableEarly(round, [round], status), false, status);
  assert.equal(answerableEarly(round, [round, { ...round, id: "j", roundNumber: 2 }], "interviewing"), false);
});

test("the button on a submission card does not sound as if the app submits or opens anything", () => {
  assert.equal(approvalAcceptLabel({ actionType: "browser.submission_confirm", risk: "external", preview: {} }), "我自己去提交");
});

test("a resume is not sent when the user has started on something else while it was read", async () => {
  const sent: string[] = [];
  const home = useHomeActions({
    current: ref({ id: "chat-1" }),
    conversationAttachment: { attachment: ref({ id: "file-1", filename: "cv.pdf" }) },
    send: async (text: string) => { sent.push(text); },
  } as never, { nextJob: () => undefined, refresh: async () => undefined });
  await home.takeDropped(() => false);
  assert.equal(sent.length, 0);
  await home.takeDropped(() => true);
  assert.equal(sent.length, 1);
});

test("screenshots pasted one after another are all read, in that order", async () => {
  const text = ref("");
  const api = { material: {
    readPicture: () => new Promise<string>((done) => { state.reads += 1; state.picture.push(done); }),
    cancelReadPicture: async () => { state.cancelled += 1; },
  } };
  const pictures = useNoticePicture(api as never, text, true);
  const shot = (name: string) => [{ name, type: "image/png", size: 10, arrayBuffer: async () => new ArrayBuffer(10) }] as never;
  const tick = () => new Promise((done) => setTimeout(done, 5));
  pictures.take(shot("1.png"));
  await tick();
  pictures.take(shot("2.png"));
  pictures.take(shot("3.png"));
  await tick();
  assert.equal(state.cancelled, 0);
  for (const words of ["one", "two", "three"]) { state.picture.shift()!(words); await tick(); }
  assert.equal(text.value, "one\ntwo\nthree");
  // Taking the picture away gives up the ones waiting behind it too.
  pictures.take(shot("4.png"));
  await tick();
  pictures.take(shot("5.png"));
  pictures.clear();
  state.picture.shift()!("four");
  await tick();
  assert.equal(state.reads, 4);
  assert.equal(text.value, "one\ntwo\nthree");
});

test("jobs saved in one go from a page that was read say it was a link", async () => {
  const kinds: unknown[] = [];
  Object.assign((globalThis as unknown as { window: { coolto: object } }).window.coolto, { jobAssets: {
    prepareJdCreate: async (input: { sourceKind?: string }) => { kinds.push(input.sourceKind); return { id: "p", duplicate: null }; },
    executeJdProposal: async () => ({ jdId: `jd-${kinds.length}` }),
  } });
  const { useSavePostings } = await import(`${renderer}job-assets/use-save-postings.js`);
  const part = { title: "测试工程师", company: "青橙软件", text: "岗位职责：写用例\n任职要求：熟悉接口测试" };
  await useSavePostings().save([{ ...part, sourceUrl: "https://jobs.example.test/1" }, part]);
  assert.deepEqual(kinds, ["imported", "pasted"]);
});

test("the three things to do after a pass keep their words whole in a narrow window", () => {
  const styles = readFileSync(new URL("../src/desktop/renderer/src/today/today.css", import.meta.url), "utf8");
  assert.match(styles, /\.today-done button \{[^}]*white-space: nowrap/u);
});
