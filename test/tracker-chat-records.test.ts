import assert from "node:assert/strict";
import test from "node:test";

import { ActionExecutorRegistry } from "../src/approvals/executor-registry.js";
import { lastReply } from "../src/desktop/main/mail-connections/conversation-tracker.js";
import {
  createChatNoteApprovalDraft, createChatReminderApprovalDraft, registerTrackerChatApproval, TRACKER_CHAT_RECORD_ACTION,
} from "../src/inbox-signals/tracker-chat-approval.js";
import { noticeTracker } from "./support/notice-tracker.js";

test("a reminder waits for its card and is saved with a date and time zone", async () => {
  const value = await noticeTracker(["周五下午三点提醒我给云海科技回邮件"]);
  const saved = await value.apply("云海科技");
  await value.service.search({});
  const input = { applicationRef: "app_1", title: "给 HR 回邮件", remindAt: "2026-12-25T15:00", timeQuote: "周五下午三点" };
  await assert.rejects(value.records.prepareReminder({ ...input, remindAt: "2026-12-26T15:00" }), /2026-12-25 15:00/u);
  const view = await value.records.prepareReminder(input);
  const rows = Object.fromEntries(createChatReminderApprovalDraft(view).preview.summary.map(({ label, value: text }) => [label, text]));
  assert.equal(rows["提醒时间"], "2026-12-25 15:00 (Asia/Shanghai)");
  assert.equal((await value.reminders.list(saved.id)).length, 0);

  const executors = new ActionExecutorRegistry();
  registerTrackerChatApproval(executors, value.records);
  const result = await executors.get(TRACKER_CHAT_RECORD_ACTION)!.execute({ payload: { proposalId: view.id }, decision: { type: "accept" } } as never);
  assert.equal(result.summary, "提醒已保存到「投递与面试」。");
  assert.equal((await value.reminders.list(saved.id))[0]!.remindAt, "2026-12-25T07:00:00.000Z");
  await assert.rejects(value.records.prepareReminder(input), /已经有这条提醒/u);
});

test("a day without a time means nine in the morning; a time gone by is refused", async () => {
  const value = await noticeTracker(["周五提醒我准备面试"]);
  await value.apply("云海科技");
  await value.service.search({});
  const view = await value.records.prepareReminder({ applicationRef: "app_1", title: "准备面试", remindAt: "2026-12-25", timeQuote: "周五" });
  assert.equal(view.remindText, "2026-12-25 09:00 (Asia/Shanghai)");
  await assert.rejects(value.records.prepareReminder({ applicationRef: "app_1", title: "准备面试", remindAt: "2026-12-23" }), /已经过去/u);
});

test("the answer just written is saved as it is, tied to its interview round", async () => {
  const answer = "可能会问的问题：\n1. 介绍一个你做过的数据项目\n2. 如何判断指标异常";
  const value = await noticeTracker(["把刚才的准备存下来"], { lastReply: answer });
  const saved = await value.apply("云海科技", "数据分析师", "interviewing");
  const round = await value.interview(saved.id, "2026-12-25T07:00:00.000Z");
  await value.service.search({});
  const view = await value.records.prepareNote({ applicationRef: "app_1", noteType: "interview", useLastReply: true, interviewRef: "round_1" });
  const draft = createChatNoteApprovalDraft(view);
  assert.equal(draft.preview.items![0]!.description, answer);
  assert.ok(draft.preview.summary.some(({ label, value: text }) => label === "面试轮次" && text === "1"));
  await value.records.execute(view.id);
  const [note] = await value.notes.list(saved.id);
  assert.deepEqual([note!.content, note!.noteType, note!.interviewRoundId], [answer, "interview", round.id]);
});

test("a note needs a text, and an interview of that application", async () => {
  const value = await noticeTracker(["记一下"]);
  await value.apply("云海科技");
  const other = await value.apply("字节跳动", "后端开发工程师", "interviewing");
  await value.interview(other.id, null);
  const found = await value.service.search({});
  const mine = found.items.find((item) => item.companyName === "云海科技")!.applicationRef;
  await assert.rejects(value.records.prepareNote({ applicationRef: mine, noteType: "general", useLastReply: true }), /没有可以保存的回答/u);
  await assert.rejects(value.records.prepareNote({ applicationRef: mine, noteType: "general" }), /content/u);
  await assert.rejects(value.records.prepareNote({ applicationRef: mine, noteType: "interview", content: "x", interviewRef: "round_1" }), /不属于/u);
});

test("the last reply is the newest real answer, not the words that announce saving it", () => {
  const long = "面试准备：".padEnd(120, "问");
  const reply = (text: string) => ({ role: "assistant", content: [{ type: "text", text }] });
  assert.equal(lastReply([reply("旧的回答".padEnd(100, "。")), reply(long), { role: "user", content: "存下来" }, reply("好的，我来保存。")] as never), long);
  assert.equal(lastReply([reply("好的。")] as never), undefined);
});

test("“这周有什么安排” lists every interview and open reminder by time, with what is overdue", async () => {
  const value = await noticeTracker(["我这周有什么安排"]);
  const first = await value.apply("云海科技", "数据分析师", "interviewing");
  const second = await value.apply("字节跳动", "后端开发工程师", "interviewing");
  const closed = await value.apply("星河科技", "测试工程师", "rejected");
  await value.interview(second.id, "2026-12-25T07:00:00.000Z");
  await value.interview(first.id, null);
  await value.interview(first.id, "2027-02-01T07:00:00.000Z", 2);
  await value.interview(closed.id, "2026-12-25T09:00:00.000Z");
  const remind = (id: string, title: string, remindAt: string, status: "scheduled" | "dismissed" = "scheduled") =>
    value.reminders.create(id, { interviewRoundId: null, title, remindAt, status, deliveredAt: null });
  await remind(first.id, "完成笔试", "2026-12-26T01:00:00.000Z");
  await remind(first.id, "回邮件", "2026-12-23T01:00:00.000Z");
  await remind(first.id, "不用做了", "2026-12-26T01:00:00.000Z", "dismissed");
  const { schedule } = await value.service.search({ days: 7 });
  assert.deepEqual(schedule!.map((item) => [item.kind, item.companyName, item.title ?? item.roundNumber, item.at, item.passed ?? false]), [
    ["reminder", "云海科技", "回邮件", "2026-12-23 09:00", true],
    ["interview", "字节跳动", 1, "2026-12-25 15:00", false],
    ["reminder", "云海科技", "完成笔试", "2026-12-26 09:00", false],
    ["interview", "云海科技", 1, null, false],
  ]);
});
