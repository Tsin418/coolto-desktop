import assert from "node:assert/strict";
import test from "node:test";

import { readNotice } from "../src/inbox-signals/notice-reading.js";
import { CHATS } from "./support/notice-corpus-chats.js";
import { noticeDialog } from "./support/notice-tracker.js";

/** A Friday, 10:00 in Shanghai. */
const now = Date.parse("2026-12-25T02:00:00Z");

test("a wrong day, time, length or name is never taken from a copied chat", () => {
  const wrong = CHATS.flatMap(([text, want]) => {
    const { update, about } = readNotice(text, { now, deviceZone: "Asia/Shanghai" });
    const { startsAt, durationMinutes, interviewer } = update?.interview ?? {};
    const got = !update ? "no" : startsAt ? [startsAt, durationMinutes, interviewer].filter(Boolean).join(" ")
      : update.deadline ? `due${about.estimated ? "+est" : ""} ${update.deadline.dueAt}` : update.change;
    return got === want ? [] : [{ text, want, got }];
  });
  assert.deepEqual(wrong, []);
});

test("a chat that names no company and only asks can still be saved with a time the user types", async () => {
  const { notices, apply, interviews } = await noticeDialog();
  const saved = await apply("微光科技");
  const text = "李婷\n昨天 18:32\n你好，明天下午3点方便来公司面试吗？";
  const view = await notices.check({ text });
  assert.ok(!view.recognized && view.manual, "the way on is in this window, not at the assistant");
  assert.deepEqual([view.manual.as, view.manual.target], ["interview", null], "nothing says which one, so nothing is guessed");
  assert.equal(view.manual.doubt, "open", "it is an interview; only the time is not settled");
  const typed = await notices.check({ text, target: { applicationId: saved.id }, manual: { as: "interview", at: "2026-12-26T15:00" } });
  assert.ok(typed.recognized && typed.update);
  await notices.save(typed.update.id);
  assert.equal((await interviews.list(saved.id))[0]!.scheduledAt, "2026-12-26T07:00:00.000Z");
});

test("a typed last day for a reply is not called a test", async () => {
  const { notices, apply, reminders } = await noticeDialog();
  const saved = await apply("微光科技");
  const typed = await notices.check({ text: "【微光科技】请尽快回复我们", manual: { as: "due", at: "2026-12-26T18:00" } });
  assert.ok(typed.recognized && typed.update);
  await notices.save(typed.update.id);
  assert.match((await reminders.list(saved.id))[0]!.title, /^回复对方/u);
});

test("a last day that is over says so, when nothing else is left to change", async () => {
  const { notices, apply, applications } = await noticeDialog();
  const saved = await apply("微光科技");
  await applications.transitionApplication(saved.id, { toStatus: "screening", reason: null });
  const view = await notices.check({ text: "【微光科技】请于12月20日18:00前完成在线测评" });
  assert.ok(view.recognized);
  assert.equal(view.problem, "这个截止时间已经过去，没有需要更新的内容");
});
