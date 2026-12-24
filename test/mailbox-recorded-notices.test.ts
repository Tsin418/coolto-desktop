import assert from "node:assert/strict";
import test from "node:test";

import { mail } from "./support/mail-samples.js";
import { lines, mailbox } from "./support/mailbox-fixture.js";
import { emptyOffer } from "../src/tracker/offer.js";
import { confirmedApplicationUpdate } from "../src/desktop/main/agent-task/inbox-signal-application-service.js";

const offer = (uid: number, until: string) => mail({
  uid, from: "星河科技招聘 <hr@xinghe.example>", subject: "【星河科技】录用通知",
  text: `张同学，您好。我们决定录用您为后端开发工程师。月薪 25,000 元。请于${until}前回复是否接受。`,
});

/** Saves the found notice, then answers the offer and connects the mailbox again. */
async function saveFound(box: Awaited<ReturnType<typeof mailbox>>) {
  const [found] = await box.watch.found();
  const view = await box.notices.check({ text: await box.watch.text(found!.id) });
  assert.ok(view.recognized && view.update && view.offer, JSON.stringify(view));
  await box.notices.save(view.update.id, view.offer.values);
}

async function reconnect(box: Awaited<ReturnType<typeof mailbox>>) {
  for (const { id } of (await box.watch.state()).mailboxes) await box.watch.disconnect(id);
  await box.connected();
}

for (const decision of ["pending", "accepted", "declined"] as const) {
  test(`an offer that is saved and ${decision} is not asked about again after connecting the mailbox anew`, async () => {
    const box = await mailbox({ mails: [offer(2, "12月30日")] });
    try {
      const saved = await box.apply("星河科技");
      await box.connected();
      await saveFound(box);
      const record = await box.applications.getApplication(saved.id);
      await box.applications.updateApplication(saved.id, { ...confirmedApplicationUpdate(record), offer: { ...record.offer!, decision } });
      await reconnect(box);
      assert.deepEqual(await box.watch.found(), []);
    } finally { await box.close(); }
  });
}

test("a new last day to answer is still shown for an offer that waits for its answer", async () => {
  const box = await mailbox({ mails: [offer(2, "12月30日")] });
  try {
    await box.apply("星河科技");
    await box.connected();
    await saveFound(box);
    box.server.mails.push(offer(3, "2027年1月5日"));
    await box.watch.check();
    assert.equal((await box.watch.found()).length, 1);
  } finally { await box.close(); }
});

test("an offer the user wrote down by hand is not asked about, nor is the letter of one that came to nothing", async () => {
  const late = mail({ uid: 5, from: "长风出行招聘 <hr@changfeng.example>", subject: "录用通知", text: "张同学，您好。长风出行决定录用您为后端开发工程师。" });
  const box = await mailbox({ mails: [offer(2, "12月30日"), late] });
  try {
    const saved = await box.apply("星河科技");
    const over = await box.apply("长风出行");
    await box.applications.transitionApplication(saved.id, { toStatus: "offer" });
    const record = await box.applications.getApplication(saved.id);
    await box.applications.updateApplication(saved.id, { ...confirmedApplicationUpdate(record), offer: { ...emptyOffer(), replyBy: "2026-12-30", decision: "pending" } });
    await box.applications.transitionApplication(over.id, { toStatus: "offer" });
    await box.applications.transitionApplication(over.id, { toStatus: "rejected", correction: true });
    await box.connected();
    assert.deepEqual(lines(await box.watch.found()), []);
  } finally { await box.close(); }
});

test("an offer is news to an application that was refused or fell silent, however the two crossed", async () => {
  for (const status of ["rejected", "no_response"] as const) {
    const box = await mailbox({ mails: [offer(2, "12月30日")] });
    try {
      await box.apply("星河科技", "后端开发工程师", status);
      await box.connected();
      assert.deepEqual(lines(await box.watch.found()), ["offer 星河科技 2026-12-30T15:59:00.000Z due"], status);
    } finally { await box.close(); }
  }
});

/** After everything the test has saved by then. */
const later = () => new Date(Date.now() + 60_000).toISOString();

test("a letter that brings the terms of an offer told by phone is shown, and so is a better one after a refusal", async () => {
  const letter = (uid: number, text: string) => mail({ uid, receivedAt: later(), from: "星河科技招聘 <hr@xinghe.example>", subject: "【星河科技】录用通知", text });
  const box = await mailbox();
  try {
    const saved = await box.apply("星河科技", "后端开发工程师", "offer");
    await box.connected();
    box.server.mails.push(letter(2, "张同学，您好。我们决定录用您为后端开发工程师。月薪 25,000 元。"));
    await box.watch.check();
    assert.equal((await box.watch.found()).length, 1);
    await saveFound(box);
    assert.equal((await box.applications.getApplication(saved.id)).offer?.salary, 25_000);
    const record = await box.applications.getApplication(saved.id);
    await box.applications.updateApplication(saved.id, { ...confirmedApplicationUpdate(record), offer: { ...record.offer!, decision: "declined" } });
    // The letter that was saved, sent once more under another subject.
    box.server.mails.push(mail({ uid: 3, receivedAt: later(), from: "星河科技招聘 <hr@xinghe.example>", subject: "重要：您的录用通知（再次发送）", text: "张同学，您好。我们决定录用您为后端开发工程师。月薪 25,000 元。" }));
    await box.watch.check();
    assert.deepEqual(await box.watch.found(), []);
    box.server.mails.push(letter(4, "张同学，您好。我们决定录用您为后端开发工程师。月薪 30,000 元，请于2027年1月5日前回复。"));
    await box.watch.check();
    assert.equal((await box.watch.found()).length, 1);
  } finally { await box.close(); }
});

test("two jobs at one company with the same last day are two pieces of news", async () => {
  const letter = (uid: number, role: string) => mail({ uid, from: "星河科技招聘 <hr@xinghe.example>", subject: "【星河科技】录用通知", text: `张同学，您好。我们决定录用您为${role}。请于12月30日前回复是否接受。` });
  const exam = (uid: number, role: string) => mail({ uid, from: "星河科技招聘 <hr@xinghe.example>", subject: "【星河科技】在线测评邀请", text: `您好，感谢您投递星河科技的${role}岗位。请在12月28日 18:00前完成在线测评。` });
  const box = await mailbox({ mails: [letter(2, "后端开发工程师"), letter(3, "数据分析师"), exam(4, "算法工程师"), exam(5, "测试工程师")] });
  try {
    await box.connected();
    assert.deepEqual((await box.watch.found()).map((item) => item.roleName).sort(), ["后端开发工程师", "数据分析师", "测试工程师", "算法工程师"].sort());
    const first = (await box.watch.found()).find((item) => item.roleName === "后端开发工程师")!;
    const view = await box.notices.check({ text: await box.watch.text(first.id) });
    assert.ok(view.recognized && view.update, JSON.stringify(view));
    await box.notices.save(view.update.id, view.offer?.values);
    assert.deepEqual((await box.watch.found()).map((item) => item.roleName).sort(), ["数据分析师", "测试工程师", "算法工程师"].sort());
  } finally { await box.close(); }
});

const talk = (uid: number, words: string, receivedAt?: string) => mail({
  uid, ...receivedAt ? { receivedAt } : {}, from: "星河科技招聘 <hr@xinghe.example>", subject: "【星河科技】面试通知",
  text: `您好，感谢您投递星河科技的后端开发工程师岗位，${words}`,
});

test("an interview that is moved back, or arranged again after it was called off, is shown", async () => {
  const box = await mailbox({ mails: [talk(2, "邀请您参加面试，时间：2026年12月30日 14:00。")] });
  const save = async (): Promise<void> => {
    const [found] = await box.watch.found();
    const view = await box.notices.check({ text: await box.watch.text(found!.id) });
    assert.ok(view.recognized && view.update, JSON.stringify(view));
    await box.notices.save(view.update.id);
    assert.deepEqual(await box.watch.found(), []);
  };
  try {
    const { id } = await box.apply("星河科技");
    await box.connected();
    await save();
    for (const [uid, words] of [
      [3, "您的面试时间调整为 2026年12月31日 14:00。"], [4, "您的面试时间调整为 2026年12月30日 14:00。"],
      [5, "很抱歉，您的面试已取消。"], [6, "邀请您参加面试，时间：2026年12月30日 14:00。"],
    ] as const) {
      box.server.mails.push(talk(uid, words, later()));
      await box.watch.check();
      assert.equal((await box.watch.found()).length, 1, words);
      await save();
    }
    const rounds = await box.interviews.list(id);
    assert.deepEqual(rounds.map(({ status, scheduledAt }) => [status, scheduledAt]),
      [["canceled", "2026-12-30T06:00:00.000Z"], ["scheduled", "2026-12-30T06:00:00.000Z"]]);
  } finally { await box.close(); }
});

test("of an interview moved twice before the mailbox was read, the last time is the one shown", async () => {
  const day = (hour: number) => `2026-12-23T${String(hour).padStart(2, "0")}:00:00.000Z`;
  const box = await mailbox({ mails: [
    talk(2, "邀请您参加面试，时间：2026年12月30日 14:00。", day(1)), talk(3, "您的面试时间调整为 2026年12月31日 14:00。", day(2)),
    talk(4, "您的面试时间调整为 2026年12月30日 14:00。", day(3)),
  ] });
  try {
    await box.connected();
    assert.deepEqual(lines(await box.watch.found()), ["changed 星河科技 2026-12-30T06:00:00.000Z"]);
  } finally { await box.close(); }
});

test("a mailbox connected again does not ask about an interview that was called off, or of an application that is over", async () => {
  for (const end of ["canceled", "rejected"] as const) {
    const box = await mailbox({ mails: [talk(2, "邀请您参加面试，时间：2026年12月30日 14:00。")] });
    try {
      const { id } = await box.apply("星河科技", "后端开发工程师", "interviewing");
      const round = await box.interview(id, "2026-12-30T06:00:00.000Z");
      if (end === "rejected") await box.applications.transitionApplication(id, { toStatus: "rejected" });
      else await box.interviews.update(round.id, { ...round, status: "canceled" });
      await box.connected();
      assert.deepEqual(await box.watch.found(), [], end);
    } finally { await box.close(); }
  }
});

test("a task that is saved stays known on the days after, when it would be reminded of at another hour", async () => {
  const exam = mail({ uid: 2, from: "星河科技招聘 <hr@xinghe.example>", subject: "【星河科技】在线测评邀请", text: "您好，感谢您投递星河科技的后端开发工程师岗位。请在12月28日 18:00前完成在线测评。" });
  const box = await mailbox({ mails: [exam] });
  try {
    await box.apply("星河科技");
    await box.connected();
    const [found] = await box.watch.found();
    const view = await box.notices.check({ text: await box.watch.text(found!.id) });
    assert.ok(view.recognized && view.update);
    await box.notices.save(view.update.id);
    box.time.now = Date.parse("2026-12-28T00:30:00Z");
    await reconnect(box);
    assert.deepEqual(await box.watch.found(), []);
  } finally { await box.close(); }
});

test("a change of time that is saved is not asked about again, a further one is", async () => {
  const change = (uid: number, day: string, receivedAt: string) => mail({
    uid, receivedAt, from: "星河科技招聘 <hr@xinghe.example>", subject: "【星河科技】面试时间调整",
    text: `您好，感谢您投递星河科技的后端开发工程师岗位，您的面试时间调整为 ${day} 10:00，请准时参加。`,
  });
  const box = await mailbox({ mails: [change(2, "2026年12月31日", "2026-12-24T01:00:00Z")] });
  try {
    const saved = await box.apply("星河科技");
    await box.interviews.create(saved.id, {
      roundNumber: 1, interviewType: "video", scheduledAt: "2026-12-31T02:00:00.000Z", timezone: "Asia/Shanghai",
      durationMinutes: null, locationOrLink: null, interviewer: null, status: "scheduled",
    });
    await box.connected();
    assert.deepEqual(lines(await box.watch.found()), []);
    box.server.mails.push(change(3, "2027年1月4日", "2026-12-24T01:30:00Z"));
    await box.watch.check();
    assert.equal((await box.watch.found()).length, 1);
  } finally { await box.close(); }
});
