import assert from "node:assert/strict";
import test from "node:test";

import type { NoticeCheckView } from "../src/desktop/shared/types.js";
import type { InterviewInput } from "../src/tracker/child-types.js";
import { mail } from "./support/mail-samples.js";
import { mailbox } from "./support/mailbox-fixture.js";
import { noticeDialog, NOW, ZONE } from "./support/notice-tracker.js";

const SECOND = "【星河科技】邀请您12月29日16:30参加面试";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function seen(view: NoticeCheckView) {
  assert.ok(view.recognized, "the notice is recognized");
  return view;
}

async function saved(first: Partial<InterviewInput> = {}) {
  const tracker = await noticeDialog();
  const { id } = await tracker.apply("星河科技", "数据分析师", "interviewing");
  const add = (roundNumber: number, scheduledAt: string | null, more: Partial<InterviewInput> = {}) => tracker.interviews.create(id, {
    roundNumber, interviewType: "video", scheduledAt, timezone: ZONE, durationMinutes: null,
    locationOrLink: null, interviewer: null, status: "scheduled", ...more,
  });
  const round = await add(1, "2026-12-28T14:00", first);
  const rounds = async () => (await tracker.interviews.list(id)).map((item) => `${item.roundNumber} ${item.scheduledAt?.slice(0, 16) ?? "-"} ${item.status}`);
  /** Checks a pasted notice and saves it when it asks nothing. */
  const paste = async (text: string, choice?: string) => {
    const view = seen(await tracker.notices.check({ text, ...choice ? { round: choice } : {} }));
    if (view.update) await tracker.notices.save(view.update.id);
    return view;
  };
  return { ...tracker, id, round, add, rounds, paste };
}

test("an invitation that explains how to cancel or reschedule leaves the saved interview alone", async () => {
  for (const help of ["取消面试请提前一天告知。", "改期请至少提前一天联系。", "回复1确认，回复2改期，回复3取消。"]) {
    const { paste, rounds } = await saved();
    const view = await paste(`${SECOND}。${help}`);
    assert.deepEqual([view.update, view.pick?.why, view.pick?.canceled], [null, "same_round", false], help);
    assert.deepEqual(await rounds(), ["1 2026-12-28T06:00 scheduled"], help);
  }
});

test("a written test and an interview are not taken for each other", async () => {
  const { add, paste, rounds } = await saved({ interviewType: "assessment" });
  await add(2, "2026-12-30T10:00");
  await paste("【星河科技】您的面试改到12月31日11:00");
  assert.deepEqual(await rounds(), ["1 2026-12-28T06:00 scheduled", "2 2026-12-31T03:00 scheduled"]);
  await paste("【星河科技】您的笔试改到12月29日9:00");
  assert.deepEqual(await rounds(), ["1 2026-12-29T01:00 scheduled", "2 2026-12-31T03:00 scheduled"]);
  await paste("【星河科技】很抱歉，笔试取消。");
  assert.deepEqual(await rounds(), ["1 2026-12-29T01:00 canceled", "2 2026-12-31T03:00 scheduled"]);
});

test("an interview that is long over is not moved without asking", async () => {
  const { paste, rounds, round } = await saved({ scheduledAt: "2026-12-20T14:00" });
  const view = await paste("【星河科技】您的面试改到12月29日16:30");
  assert.deepEqual([view.update, view.pick?.options.map((item) => item.value)], [null, [round.id, "new"]]);
  assert.deepEqual(await rounds(), ["1 2026-12-20T06:00 scheduled"]);
  // Named by its old time there is nothing to ask.
  await paste("【星河科技】原定12月20日14:00的面试改到12月29日16:30");
  assert.deepEqual(await rounds(), ["1 2026-12-29T08:30 scheduled"]);
});

test("a cancellation is about the day and the clock it names", async () => {
  const { add, paste, rounds } = await saved();
  await add(2, "2026-12-30T10:00");
  const other = await paste("【星河科技】很抱歉，12月28日16:00的面试取消。");
  assert.deepEqual([other.update, other.pick?.canceled], [null, true]);
  const both = await paste("【星河科技】12月28日14:00的面试取消，12月30日10:00的时间请留意。");
  assert.equal(both.update, null, "two days are named");
  assert.deepEqual(await rounds(), ["1 2026-12-28T06:00 scheduled", "2 2026-12-30T02:00 scheduled"]);
  await paste("【星河科技】很抱歉，12月30日10:00的面试取消。");
  assert.deepEqual(await rounds(), ["1 2026-12-28T06:00 scheduled", "2 2026-12-30T02:00 canceled"]);
});

test("the same change pasted again moves no second interview", async () => {
  const { add, paste, rounds } = await saved();
  await add(2, "2026-12-29T16:30");
  const view = await paste("【星河科技】您的面试改到12月29日16:30");
  assert.equal(view.update, null);
  assert.match(view.problem ?? "", /没有需要更新的内容/u);
  assert.deepEqual(await rounds(), ["1 2026-12-28T06:00 scheduled", "2 2026-12-29T08:30 scheduled"]);
});

test("an amount pasted a second time warns that the interview was changed just now", async () => {
  const { paste } = await saved();
  const text = "【星河科技】您的面试推迟一小时。";
  assert.equal((await paste(text)).update!.warnings.some((item) => /刚改过/u.test(item)), false);
  assert.equal((await paste(text)).update!.warnings.some((item) => /刚改过/u.test(item)), true);
});

test("the interview that is moved takes its reminder along, a new one leaves it and takes the next number", async () => {
  for (const [choice, reminded, after] of [
    ["round", "2026-12-28T08:30", ["1 2026-12-29T08:30 scheduled"]],
    ["new", "2026-12-27T06:00", ["1 2026-12-28T06:00 scheduled", "2 2026-12-29T08:30 scheduled"]],
  ] as const) {
    const { paste, rounds, round, id, reminders } = await saved();
    await reminders.create(id, { interviewRoundId: round.id, title: "前一天准备", remindAt: "2026-12-27T06:00:00.000Z", status: "scheduled", deliveredAt: null });
    await paste(SECOND, choice === "round" ? round.id : "new");
    assert.deepEqual(await rounds(), after, choice);
    assert.equal((await reminders.list(id)).find((item) => item.title === "前一天准备")!.remindAt.slice(0, 16), reminded, choice);
  }
});

test("the picked interview was changed or deleted elsewhere before it is saved", async () => {
  const changed = await saved();
  const view = seen(await changed.notices.check({ text: SECOND, round: changed.round.id }));
  const { id: _id, applicationId: _application, createdAt: _created, updatedAt: _updated, ...input } = changed.round;
  await changed.interviews.update(changed.round.id, { ...input, scheduledAt: "2026-12-31T09:00" } as InterviewInput);
  await assert.rejects(changed.notices.save(view.update!.id));
  assert.deepEqual(await changed.rounds(), ["1 2026-12-31T01:00 scheduled"], "the other change stays");
  // Read again, the choice is offered with what is saved now.
  const again = seen(await changed.notices.check({ text: SECOND, round: changed.round.id }));
  assert.match(again.update!.facts.find((item) => item.label === "时间")!.value, /^2026-12-31 09:00 → 2026-12-29 16:30$/u);

  const deleted = await saved();
  const other = await deleted.add(2, "2026-12-30T10:00");
  const before = seen(await deleted.notices.check({ text: SECOND, round: deleted.round.id }));
  await deleted.interviews.delete(deleted.round.id);
  await assert.rejects(deleted.notices.save(before.update!.id));
  assert.deepEqual(await deleted.rounds(), ["2 2026-12-30T02:00 scheduled"]);
  const rest = seen(await deleted.notices.check({ text: SECOND, round: deleted.round.id }));
  assert.deepEqual([rest.update, rest.pick?.options.map((item) => item.value)], [null, [other.id, "new"]], "it asks anew");
});

test("when the picked interview is gone, no other one takes its place unasked", async () => {
  for (const [text, before] of [["【星河科技】您的面试改到12月31日11:00", 3], [SECOND, 3], ["【星河科技】很抱歉，原定的面试取消。", 2]] as const) {
    const { add, notices, interviews, round, rounds, id } = await saved();
    const other = await add(2, "2026-12-30T10:00");
    const first = seen(await notices.check({ text, round: round.id }));
    assert.equal(first.pick?.options.length, before, text);
    await interviews.delete(round.id);
    await assert.rejects(notices.save(first.update!.id));
    const again = seen(await notices.check({ text, round: round.id }));
    const canceled = before === 2;
    assert.deepEqual([again.update, again.pick?.why, again.pick?.options.map((item) => item.value)],
      [null, "gone", canceled ? [other.id] : [other.id, "new"]], text);
    assert.deepEqual(await rounds(), ["2 2026-12-30T02:00 scheduled"], text);
    // Nothing is left to move: the user still says that it is an interview to add.
    await interviews.delete(other.id);
    const last = seen(await notices.check({ text, round: round.id }));
    assert.equal(last.update, null, text);
    if (!canceled) assert.deepEqual(last.pick?.options.map((item) => item.value), ["new"], text);
    assert.deepEqual(await interviews.list(id), []);
  }
});

test("pressed twice, the picked interview is saved once", async () => {
  const { notices, round, rounds } = await saved();
  for (const [choice, expected] of [
    [round.id, ["1 2026-12-29T08:30 scheduled"]],
    ["new", ["1 2026-12-29T08:30 scheduled", "2 2027-01-05T02:00 scheduled"]],
  ] as const) {
    const { update } = seen(await notices.check({ text: choice === "new" ? "【星河科技】邀请您1月5日10:00参加面试" : SECOND, round: choice }));
    await Promise.allSettled([notices.save(update!.id), notices.save(update!.id)]);
    assert.deepEqual(await rounds(), expected);
  }
});

test("one mail opened from the mailbox and pasted at the same time is recorded once", async () => {
  const text = "您好，星河科技邀请您12月29日16:30参加后端开发工程师岗位的面试，请准时参加。";
  const box = await mailbox({ mails: [mail({ uid: 2, from: "星河科技招聘 <hr@xinghe.example>", subject: "面试通知", text, receivedAt: "2026-12-24T01:00:00Z" })] });
  try {
    const { id } = await box.apply("星河科技", "后端开发工程师", "interviewing");
    const round = await box.interview(id, "2026-12-28T14:00");
    await box.connected();
    const [found] = await box.watch.found();
    const own = box.openDialog(box.applications);
    const [left, right] = await Promise.all([
      own.check({ text: await box.watch.text(found!.id), round: round.id }, found!.receivedAt),
      box.notices.check({ text, round: round.id }),
    ]);
    const results = await Promise.allSettled([own.save(seen(left).update!.id), box.notices.save(seen(right).update!.id)]);
    assert.deepEqual(results.map((item) => item.status).sort(), ["fulfilled", "rejected"]);
    assert.deepEqual((await box.interviews.list(id)).map((item) => item.scheduledAt), ["2026-12-29T08:30:00.000Z"]);
    assert.deepEqual(await box.watch.found(), [], "it is dealt with in the mailbox as well");
  } finally { await box.close(); }
});

test("a mail that puts an interview off by an hour leaves the invitation it counts from on the list", async () => {
  const from = "星河科技招聘 <hr@xinghe.example>";
  const box = await mailbox({ mails: [mail({ uid: 2, from, subject: "【星河科技】面试邀请", receivedAt: new Date(NOW - DAY).toISOString(),
    text: "您好，邀请您参加星河科技后端开发工程师岗位的一面，时间：2026年12月28日 14:00。" })] });
  try {
    await box.apply("星河科技", "后端开发工程师", "interviewing");
    await box.connected();
    box.server.mails.push(mail({ uid: 3, from, subject: "【星河科技】面试时间调整", receivedAt: new Date(NOW - HOUR).toISOString(),
      text: "您好，您在星河科技的面试推迟一小时，请知悉。" }));
    await box.watch.check();
    const kinds = (await box.watch.found()).map((item) => `${item.kind} ${item.at}`);
    assert.ok(kinds.includes("interview 2026-12-28T06:00:00.000Z"), kinds.join(" | "));
  } finally { await box.close(); }
});
