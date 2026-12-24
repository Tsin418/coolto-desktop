import assert from "node:assert/strict";
import test from "node:test";

import { cardOf, noticeTracker } from "./support/notice-tracker.js";

test("“字节约我周四下午三点一面” moves the application on and adds the interview, with the user's words as proof", async () => {
  const said = "字节约我周五下午三点一面";
  const value = await noticeTracker([said]);
  const saved = await value.apply("字节跳动");
  await value.apply("云海科技");
  const found = await value.service.search({});
  const { applicationRef } = found.items.find((item) => item.companyName === "字节跳动")!;
  const view = await value.service.prepare({
    applicationRef, change: "interview_invited", evidenceQuotes: [said],
    interview: { interviewType: "video", roundNumber: 1, startsAt: "2026-12-25T15:00", timeQuote: "周五下午三点" },
  });
  const { title, rows, notes } = cardOf(view);
  assert.equal(title, "按你说的更新「投递与面试」");
  assert.equal(rows["你说的话"], `“${said}”`);
  assert.equal(rows["时间"], "2026-12-25 15:00", "the card shows the date, not “周五”");
  assert.equal(rows["时区"], "Asia/Shanghai");
  assert.deepEqual(notes, [], "nobody has to say the full company name or a time zone");
  await value.service.execute(view.id);
  assert.equal((await value.applications.getApplication(saved.id)).status, "interviewing");
  assert.equal((await value.interviews.list(saved.id))[0]!.scheduledAt, "2026-12-25T07:00:00.000Z");
});

test("a wrong date for the user's words is refused, not put on the card", async () => {
  const value = await noticeTracker(["字节约我周五下午三点一面"]);
  await value.apply("字节跳动");
  await value.service.search({});
  await assert.rejects(value.service.prepare({
    applicationRef: "app_1", change: "interview_invited", evidenceQuotes: ["字节约我周五下午三点一面"],
    interview: { startsAt: "2026-12-26T15:00", timeQuote: "周五下午三点" },
  }), /2026-12-25 15:00/u);
});

test("“没下文了” is recorded as 无回应", async () => {
  const value = await noticeTracker(["云海科技那个没下文了"]);
  const saved = await value.apply("云海科技", "数据分析师", "screening");
  await value.service.search({});
  const view = await value.service.prepare({
    applicationRef: "app_1", change: "no_response", evidenceQuotes: ["云海科技那个没下文了"],
  });
  assert.equal(cardOf(view).rows["投递状态"], "screening → no_response");
  await value.service.execute(view.id);
  assert.equal((await value.applications.getApplication(saved.id)).status, "no_response");
});

test("“一面过了，等二面” completes the first round and leaves the second open", async () => {
  const value = await noticeTracker(["云海科技一面过了，等二面"]);
  const saved = await value.apply("云海科技", "数据分析师", "interviewing");
  const round = await value.interview(saved.id, "2026-12-23T06:00:00.000Z");
  await value.service.search({});
  const say = { applicationRef: "app_1", change: "interview_completed" as const, evidenceQuotes: ["云海科技一面过了"] };
  await assert.rejects(value.service.prepare(say), /interviewRef/u, "a saved round has to be named");
  const view = await value.service.prepare({ ...say, interview: { interviewRef: "round_1" } });
  assert.equal(cardOf(view).rows["状态"], "scheduled → completed");
  assert.deepEqual(cardOf(view).notes, []);
  await value.service.execute(view.id);
  assert.equal((await value.interviews.get(round.id)).status, "completed");
  assert.equal((await value.interviews.list(saved.id)).length, 1, "a round without a time is not made up");
});

test("a finished round that was never recorded is added as finished, without a time", async () => {
  const value = await noticeTracker(["云海科技一面过了"]);
  const saved = await value.apply("云海科技");
  await value.service.search({});
  const view = await value.service.prepare({
    applicationRef: "app_1", change: "interview_completed", evidenceQuotes: ["云海科技一面过了"], interview: { roundNumber: 1 },
  });
  await value.service.execute(view.id);
  const [round] = await value.interviews.list(saved.id);
  assert.deepEqual([round!.roundNumber, round!.status, round!.scheduledAt], [1, "completed", null]);
  assert.equal((await value.applications.getApplication(saved.id)).status, "interviewing");
});

test("“一面过了，二面周五下午三点”: one card finishes a round and adds the next", async () => {
  const said = "云海科技一面过了，二面周五下午三点";
  const value = await noticeTracker([said]);
  const saved = await value.apply("云海科技", "数据分析师", "interviewing");
  const first = await value.interview(saved.id, "2026-12-23T06:00:00.000Z");
  const other = await value.apply("字节跳动", "后端开发工程师", "interviewing");
  await value.interview(other.id, "2026-12-25T07:30:00.000Z");
  const found = await value.service.search({});
  const item = found.items.find(({ companyName }) => companyName === "云海科技")!;
  const view = await value.service.prepare({
    applicationRef: item.applicationRef, change: "interview_invited", evidenceQuotes: [said],
    finishedInterviewRef: item.interviews[0]!.interviewRef,
    interview: { roundNumber: 2, startsAt: "2026-12-25T15:00", timeQuote: "二面周五下午三点" },
  });
  const { rows } = cardOf(view);
  assert.equal(rows["已完成的轮次"], "1");
  assert.match(rows["时间相近的面试"]!, /字节跳动.*2026-12-25 15:30/u, "the user hears of the clash before accepting");
  await value.service.execute(view.id);
  assert.equal((await value.interviews.get(first.id)).status, "completed");
  assert.deepEqual((await value.interviews.list(saved.id)).map(({ roundNumber, status }) => [roundNumber, status]),
    [[1, "completed"], [2, "scheduled"]]);
});

test("an interview saved in the meantime does not pass unseen", async () => {
  const value = await noticeTracker(["云海科技一面过了"]);
  const saved = await value.apply("云海科技", "数据分析师", "interviewing");
  const round = await value.interview(saved.id, "2026-12-23T06:00:00.000Z");
  await value.service.search({});
  const view = await value.service.prepare({
    applicationRef: "app_1", change: "interview_completed", evidenceQuotes: ["云海科技一面过了"], interview: { interviewRef: "round_1" },
  });
  const { roundNumber, interviewType, timezone, durationMinutes, locationOrLink, interviewer, status } = round;
  await value.interviews.update(round.id, {
    roundNumber, interviewType, timezone, durationMinutes, locationOrLink, interviewer, status, scheduledAt: "2026-12-26T06:00:00.000Z",
  });
  await assert.rejects(value.service.execute(view.id), /已变化/u);
});
