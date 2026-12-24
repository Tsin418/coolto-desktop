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

test("an offer the user wrote down by hand is not asked about, nor is an old offer letter of an application that is over", async () => {
  const late = mail({ uid: 5, from: "长风出行招聘 <hr@changfeng.example>", subject: "录用通知", text: "张同学，您好。长风出行决定录用您为后端开发工程师。" });
  const box = await mailbox({ mails: [offer(2, "12月30日"), late] });
  try {
    const saved = await box.apply("星河科技");
    const over = await box.apply("长风出行");
    await box.applications.transitionApplication(saved.id, { toStatus: "offer" });
    const record = await box.applications.getApplication(saved.id);
    await box.applications.updateApplication(saved.id, { ...confirmedApplicationUpdate(record), offer: { ...emptyOffer(), replyBy: "2026-12-30", decision: "pending" } });
    await box.applications.transitionApplication(over.id, { toStatus: "rejected" });
    await box.connected();
    assert.deepEqual(lines(await box.watch.found()), []);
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
