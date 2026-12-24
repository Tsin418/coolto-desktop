import assert from "node:assert/strict";
import test from "node:test";

import { applicationRecord, interviewRecord } from "./support/tracker-sfc.js";

const store: { applications: any[]; interviews: any[]; notes: any[] } = { applications: [], interviews: [], notes: [] };
const detail = (id?: string) => ({
  statusEvents: [], reminders: [],
  interviews: store.interviews.filter((item) => !id || item.applicationId === id),
  notes: store.notes.filter((item) => !id || item.applicationId === id),
});
(globalThis as any).window = { coolto: {
  applications: {
    list: async () => ({ items: store.applications, nextCursor: null }),
    get: async (id: string) => store.applications.find((item) => item.id === id),
  },
  tracker: { overview: async () => detail(), detail: async (id: string) => detail(id) },
} };

const at = (path: string) => import(`../src/desktop/renderer/src/${path}`);
const { followUpRequest, interviewPrepRequest } = await at("today/today-chat-requests.js");
const { setLocale } = await at("i18n/locale.js");
const { meetingLink, meetingNumber } = await at("today/meeting-link.js");

const days = (count: number) => new Date(Date.now() + count * 86_400_000).toISOString();
const note = (applicationId: string, interviewRoundId: string | null, content: string, noteType = "interview") =>
  ({ id: content, applicationId, interviewRoundId, noteType, content, createdAt: days(-2) });

function fill(): void {
  store.applications = [
    applicationRecord("a", { companyName: "星河科技", jdTitleSnapshot: "前端工程师", resumeTitleSnapshot: "前端-2026 版", appliedAt: "2026-12-01T04:00:00.000Z" }),
    applicationRecord("b", { companyName: "星河科技 ", roleName: "数据分析" }),
    applicationRecord("c", { companyName: "云帆" }),
  ];
  store.interviews = [
    interviewRecord("first", { applicationId: "a", scheduledAt: days(-3), status: "completed", interviewType: "technical", interviewer: "王工" }),
    interviewRecord("second", { applicationId: "a", roundNumber: 2, scheduledAt: days(1), interviewType: "hr", interviewer: "李敏", durationMinutes: 45 }),
  ];
  store.notes = [note("a", "first", "问了缓存一致性"), note("b", null, "他们很看重 SQL"), note("c", null, "别家的面试"),
    note("a", null, "普通记录", "general"), note("a", "second", "这一轮自己的准备")];
}

test("preparing an interview brings everything the tracker knows, and asks for a note of that round", async () => {
  fill();
  const text: string = await interviewPrepRequest("a", "second");
  assert.match(text, /^请根据我的经历和「星河科技」的岗位「前端工程师」，帮我准备面试问题与作答要点。\n/u);
  assert.match(text, /这场面试：第 2 轮 · HR 面试 · \d{4}\/.+ \(.+\) · 45 分钟/u);
  assert.match(text, /面试官：李敏/u);
  assert.match(text, /投递用的简历：「前端-2026 版」/u);
  assert.match(text, /- 第 1 轮 · 技术面试 · \d{4}-\d\d-\d\d\n问了缓存一致性/u);
  assert.match(text, /- 数据分析 · .+\n他们很看重 SQL/u, "another job at the same company counts");
  for (const other of ["别家的面试", "普通记录", "这一轮自己的准备"]) assert.ok(!text.includes(other), other);
  assert.match(text, /prepare_application_note.*这一轮的面试笔记/u);
  assert.equal(await interviewPrepRequest("a"), text, "the next interview when none is named");
});

test("without an interview it asks for questions only", async () => {
  fill();
  store.interviews = [];
  store.notes = [];
  assert.equal(await interviewPrepRequest("c"), "请根据我的经历和「云帆」的岗位「BE」，帮我准备面试问题与作答要点。");
});

test("a follow-up brings the facts and asks for two wordings, with no task and no sending", async () => {
  fill();
  const text: string = await followUpRequest("a");
  assert.match(text, /「星河科技」写一句跟进.*「前端工程师」/u);
  assert.match(text, /投递日期：2026-12-01/u);
  assert.match(text, /现在的阶段：面试\n/u);
  assert.match(text, /最近一次面试：第 1 轮 · 技术面试，/u);
  assert.match(text, /面试官：王工/u);
  assert.match(text, /微信短句.*邮件.*不用建后台任务.*我自己发/u);
});

test("in English only what the user wrote stays Chinese", async () => {
  fill();
  setLocale("en-US");
  try {
    const own = /[「“][^」”]*[」”]|问了缓存一致性|他们很看重 SQL|数据分析|李敏|王工/gu;
    for (const text of [await interviewPrepRequest("a", "second"), await followUpRequest("a")]) {
      assert.doesNotMatch(text.replace(own, ""), /\p{Script=Han}/u, text);
    }
  } finally { setLocale("zh-CN"); }
});

test("only an https address opens as a meeting, and a bare meeting number can be copied", () => {
  assert.equal(meetingLink("飞书会议：https://vc.feishu.cn/j/123456789，准时进入"), "https://vc.feishu.cn/j/123456789");
  assert.equal(meetingLink("https://zoom.us/j/99887766?pwd=ab_c."), "https://zoom.us/j/99887766?pwd=ab_c");
  for (const text of [null, "", "http://a.example/x", "javascript:alert(1)", "深圳南山 A 座 12 层", "https://localhost"]) {
    assert.equal(meetingLink(text), undefined, String(text));
  }
  assert.equal(meetingNumber("腾讯会议：123-456-789"), "123-456-789");
  assert.equal(meetingNumber("Zoom meeting 998 8776 6554"), "998 8776 6554");
  assert.equal(meetingNumber("深圳南山 A 座，电话 13800001111"), undefined);
  assert.equal(meetingNumber("会议 https://meeting.tencent.com/dm/123456789"), undefined);
});
