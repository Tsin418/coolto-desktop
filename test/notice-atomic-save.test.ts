import assert from "node:assert/strict";
import test from "node:test";

import { createMailUpdateApprovalExecutor } from "../src/inbox-signals/inbox-action-approval-executor.js";
import type { MailUpdateInput } from "../src/inbox-signals/mail-update-types.js";
import { noticeDialog, noticeTracker } from "./support/notice-tracker.js";
import type { LocalSyncStore } from "../src/desktop/main/sync/local-sync-store.js";

const OFFER = "【星河科技】张同学，我们决定录用您为数据分析师。月薪 25,000 元，15 薪。请于12月30日前回复。";
const KINDS = ["job_description", "application", "application_status_event", "interview_round", "reminder"] as const;
const dump = (store: LocalSyncStore) => KINDS.map((kind) => store.listEntities(kind).length);

/** Makes the `nth` write fail, as a full disk or a killed app would; returns a way to mend it. */
function failAt(store: LocalSyncStore, nth: number): () => void {
  const { enqueue, enqueueMany } = store;
  let count = 0;
  const step = () => { if (++count === nth) throw new Error("disk full"); };
  store.enqueue = (mutation) => { step(); return enqueue.call(store, mutation); };
  store.enqueueMany = (mutations) => { step(); return enqueueMany.call(store, mutations); };
  return () => { Object.assign(store, { enqueue, enqueueMany }); };
}

test("a notice for a new offer is saved whole or not at all, whichever write fails", async () => {
  for (let nth = 1; ; nth += 1) {
    const value = await noticeDialog();
    const view = await value.notices.check({ text: OFFER, target: { companyName: "星河科技", roleName: "数据分析师" } });
    assert.ok(view.recognized && view.update && view.offer, JSON.stringify(view));
    const mend = failAt(value.store, nth);
    const failed = await value.notices.save(view.update.id, view.offer.values).then(() => false, () => true);
    mend();
    if (failed) {
      assert.deepEqual(dump(value.store), [0, 0, 0, 0, 0], `write ${nth} left part of the notice`);
      await value.notices.save(view.update.id, view.offer.values);
    }
    assert.deepEqual(dump(value.store), [1, 1, 1, 0, 1], `after write ${nth}`);
    const [saved] = (await value.applications.listApplications()).items;
    assert.deepEqual([saved!.status, saved!.offer?.salary], ["offer", 25_000]);
    if (!failed) return;
  }
});

test("an invitation confirmed in a chat is saved whole or not at all, and a second try writes it once", async () => {
  const mail = "【星河科技】邀请您参加后端开发工程师面试，时间：2026年12月28日14:00。请在12月27日18:00前回复确认。";
  const input: MailUpdateInput = {
    applicationRef: "app_1", change: "interview_invited", evidenceQuotes: ["邀请您参加后端开发工程师面试"],
    interview: { startsAt: "2026-12-28T14:00", timeQuote: "2026年12月28日14:00" },
    deadline: { title: "回复确认", dueAt: "2026-12-27T18:00", timeQuote: "12月27日18:00前" },
  };
  for (let nth = 1; ; nth += 1) {
    const value = await noticeTracker([mail]);
    const saved = await value.apply("星河科技");
    await value.service.search({ query: "星河" });
    const view = await value.service.prepare(input);
    const before = dump(value.store);
    const mend = failAt(value.store, nth);
    const failed = await value.service.execute(view.id).then(() => false, () => true);
    mend();
    if (failed) {
      assert.deepEqual(dump(value.store), before, `write ${nth} left part of the notice`);
      assert.equal((await value.applications.getApplication(saved.id)).status, "applied");
      await value.service.execute(view.id);
    }
    assert.equal((await value.applications.getApplication(saved.id)).status, "interviewing");
    assert.deepEqual([(await value.interviews.list()).length, (await value.reminders.list()).length], [1, 1]);
    if (!failed) return;
  }
});

test("the same notice confirmed in several places at the same moment is saved once", async () => {
  for (const known of [false, true]) {
    const value = await noticeDialog();
    if (known) await value.apply("星河科技", "数据分析师");
    const target = known ? {} : { target: { companyName: "星河科技", roleName: "数据分析师" } };
    const cards = await Promise.all([1, 2, 3].map(async () => {
      const notices = value.open(value.applications);
      const view = await notices.check({ text: OFFER, ...target });
      assert.ok(view.recognized && view.update && view.offer, JSON.stringify(view));
      return () => notices.save(view.update!.id, view.offer!.values);
    }));
    const results = await Promise.allSettled(cards.map((save) => save()));
    assert.deepEqual(results.map((item) => item.status), ["fulfilled", "rejected", "rejected"]);
    const [saved, ...others] = (await value.applications.listApplications()).items;
    assert.deepEqual([others.length, saved!.offer?.salary, (await value.reminders.list(saved!.id)).length], [0, 25_000, 1]);
  }
});

test("two cards that only add a reminder for the same task add one", async () => {
  const mail = "【星河科技】感谢您投递后端开发工程师岗位，请在12月28日18:00前完成在线测评。";
  const input: MailUpdateInput = {
    applicationRef: "app_1", change: "deadline_only", evidenceQuotes: ["请在12月28日18:00前完成在线测评"],
    deadline: { title: "完成在线测评", dueAt: "2026-12-28T18:00", timeQuote: "12月28日18:00前" },
  };
  const value = await noticeTracker([mail]);
  const saved = await value.apply("星河科技");
  await value.applications.transitionApplication(saved.id, { toStatus: "screening" });
  await value.service.search({ query: "星河" });
  const cards = [await value.service.prepare(input), await value.service.prepare(input)];
  await Promise.allSettled(cards.map((card) => value.service.execute(card.id)));
  assert.equal((await value.reminders.list(saved.id)).length, 1);
});

test("after a save that failed with another last day, the day of the notice still gets its reminder", async () => {
  const value = await noticeDialog();
  const view = await value.notices.check({ text: OFFER, target: { companyName: "星河科技", roleName: "数据分析师" } });
  assert.ok(view.recognized && view.update && view.offer);
  const mend = failAt(value.store, 1);
  await assert.rejects(value.notices.save(view.update.id, { ...view.offer.values, replyBy: "2027-01-05" }), /disk full/u);
  mend();
  const { applicationId } = await value.notices.save(view.update.id, view.offer.values);
  assert.equal((await value.applications.getApplication(applicationId)).offer?.replyBy, "2026-12-30");
  assert.equal((await value.reminders.list(applicationId)).length, 1);
});

test("a record changed by somebody else while the notice was being written is not overwritten", async () => {
  const value = await noticeTracker([]);
  const saved = await value.apply("星河科技");
  let release!: () => void;
  const staged = value.applications.atomically(async () => {
    await value.applications.transitionApplication(saved.id, { toStatus: "screening" });
    await new Promise<void>((resolve) => { release = resolve; });
  });
  await new Promise((resolve) => setImmediate(resolve));
  // Outside the transaction nothing of it is visible yet.
  assert.equal((await value.applications.getApplication(saved.id)).status, "applied");
  await value.applications.transitionApplication(saved.id, { toStatus: "rejected" });
  release();
  await assert.rejects(staged, /投递记录已变化/u);
  assert.equal((await value.applications.getApplication(saved.id)).status, "rejected");
});

test("what a chat saves from a message somebody sent can be answered, not what the user only said", async () => {
  const sent = "【星河科技】邀请您参加后端开发工程师面试，时间：2026年12月28日14:00。";
  for (const [text, expected] of [[sent, sent], ["星河约我12月28日14:00面试", undefined]] as const) {
    const value = await noticeTracker([text]);
    await value.apply("星河科技");
    await value.service.search({ query: "星河" });
    const view = await value.service.prepare({
      applicationRef: "app_1", change: "interview_invited", evidenceQuotes: [text.slice(0, 8)],
      interview: { startsAt: "2026-12-28T14:00", timeQuote: "12月28日14:00" },
    });
    const done = await createMailUpdateApprovalExecutor(value.service).execute({ payload: { proposalId: view.id } } as never);
    assert.equal((done.details as { reply?: { notice: string } }).reply?.notice, expected);
  }
});
