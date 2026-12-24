import assert from "node:assert/strict";
import test from "node:test";

import type { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import type { NoticeCheckView } from "../src/desktop/shared/types.js";
import { noticeDialog, noticeTracker } from "./support/notice-tracker.js";

const INVITATION = "【星河科技】邀请您12月28日14:00参加数据分析师岗位的面试";
function seen(view: NoticeCheckView) {
  assert.ok(view.recognized, "the notice is recognized");
  return view;
}

test("the oldest of several hundred applications is still found", async () => {
  const { notices, apply, service } = await noticeDialog(["【星河科技】邀请您参加面试"]);
  const first = await apply("星河科技", "数据分析师");
  for (let index = 0; index < 520; index += 1) await apply(`公司${index}号`, "产品经理");
  assert.deepEqual(seen(await notices.check({ text: INVITATION })).target, { applicationId: first.id });
  assert.equal((await service.search({})).items[0]!.companyName, "星河科技", "in a chat too");
});

test("Save writes once, however often it is pressed, and two cards add one application", async () => {
  const { notices, applications, interviews } = await noticeDialog();
  const { update } = seen(await notices.check({ text: INVITATION }));
  await Promise.all([notices.save(update!.id), notices.save(update!.id)]);
  const { items } = await applications.listApplications({});
  assert.equal(items.length, 1);
  assert.equal((await interviews.list(items[0]!.id)).length, 1);

  const chat = await noticeTracker([INVITATION]);
  const input = {
    newApplication: { companyName: "星河科技", roleName: "数据分析师" }, change: "interview_invited" as const,
    evidenceQuotes: ["邀请您12月28日14:00参加"], interview: { startsAt: "2026-12-28T14:00", timeQuote: "12月28日14:00" },
  };
  const [one, two] = [await chat.service.prepare(input), await chat.service.prepare(input)];
  await chat.service.execute(one.id);
  await assert.rejects(chat.service.execute(two.id), /已经有/u);
  assert.equal((await chat.applications.listApplications({})).items.length, 1);
});

test("an earlier check that ends later does not void the one on the screen", async () => {
  const { applications, open } = await noticeDialog();
  let first = true;
  const slow = new Proxy(applications, { get: (target, key: keyof ApplicationSyncStore) => {
    const value = target[key];
    if (typeof value !== "function") return value;
    if (key !== "listApplications" || !first) return value.bind(target);
    first = false;
    return async (options: object) => { await new Promise((resolve) => setTimeout(resolve, 60)); return target.listApplications(options); };
  } });
  const notices = open(slow);
  const earlier = notices.check({ text: INVITATION });
  const shown = seen(await notices.check({ text: INVITATION }));
  await earlier;
  await notices.save(shown.update!.id);
  assert.equal((await applications.listApplications({})).items.length, 1);
});

test("a notice about one round never moves or cancels another", async () => {
  const { notices, apply, interview, interviews } = await noticeDialog();
  const saved = await apply("云海科技", "数据分析师", "interviewing");
  const one = await interview(saved.id, "2026-12-25T14:00", 1);
  for (const text of ["【云海科技】二面改到12月30日14:00", "【云海科技】原定12月30日的面试取消，抱歉", "【云海科技】二面取消，抱歉"]) {
    const view = seen(await notices.check({ text }));
    assert.deepEqual([view.update, /对不上/u.test(view.problem!)], [null, true], text);
  }
  const added = seen(await notices.check({ text: "【云海科技】邀请您参加二面，时间12月30日14:00，请提前到达公司前台登记" }));
  await notices.save(added.update!.id);
  const rounds = await interviews.list(saved.id);
  assert.equal(rounds.length, 2);
  assert.equal(rounds.find((round) => round.id === one.id)!.scheduledAt, one.scheduledAt);
  // Two rounds are open now, and the notice names one of them.
  await notices.save(seen(await notices.check({ text: "【云海科技】您的二面取消，抱歉" })).update!.id);
  assert.deepEqual((await interviews.list(saved.id)).filter((round) => round.status === "canceled").map((round) => round.roundNumber), [2]);
});

test("the first interview after a written test is not taken for the test", async () => {
  const { notices, interviews, applications } = await noticeDialog();
  await notices.save(seen(await notices.check({ text: "【星河科技】您应聘的数据分析师岗位笔试时间为12月27日 14:00-16:00，请准时参加" })).update!.id);
  const [saved] = (await applications.listApplications({})).items;
  await notices.save(seen(await notices.check({ text: "【星河科技】邀请您12月30日14:00参加数据分析师岗位的一面" })).update!.id);
  const moved = seen(await notices.check({ text: "【星河科技】您的一面改到12月31日14:00" }));
  await notices.save(moved.update!.id);
  const rounds = (await interviews.list(saved!.id)).sort((left, right) => left.roundNumber - right.roundNumber);
  assert.deepEqual(rounds.map((round) => [round.interviewType === "assessment", round.scheduledAt]),
    [[true, "2026-12-27T06:00:00.000Z"], [false, "2026-12-31T06:00:00.000Z"]]);
});

test("Tencent Meeting, or an address next to another employer, does not decide the company", async () => {
  const { notices, apply } = await noticeDialog();
  await apply("腾讯", "后端开发工程师");
  await apply("Microsoft", "Backend Engineer");
  for (const text of [
    "【星河科技】邀请您12月28日14:00参加面试，腾讯会议：123-456-789",
    "【星河科技】邀请您12月28日14:00参加面试，链接 https://teams.microsoft.com/l/abc",
    "【星河科技】邀请您12月28日14:00参加面试，链接 https://meeting.tencent.com/dm/abc",
  ]) assert.deepEqual(seen(await notices.check({ text })).target, { companyName: "星河科技", roleName: "" }, text);
  const near = seen(await notices.check({ text: "【星河科技】邀请您12月28日14:00参加面试，地址：深圳市南山区腾讯大厦旁科兴园A座" }));
  assert.equal(near.target, null, "the user decides");
  assert.equal(near.applications[0]!.companyName, "腾讯");
  const tencent = seen(await notices.check({ text: "【腾讯招聘】邀请您12月28日14:00参加面试，腾讯会议：123-456-789" }));
  assert.ok(tencent.target && "applicationId" in tencent.target);
});

test("a short name in the signature or in the user's words finds the saved company", async () => {
  const { notices, apply } = await noticeDialog();
  const saved = await apply("星河科技有限公司", "数据分析师");
  assert.deepEqual(seen(await notices.check({ text: "【星河】邀请您12月28日14:00参加面试" })).target, { applicationId: saved.id });

  const chat = await noticeTracker(["字节后端约我周五下午三点一面"]);
  await chat.apply("字节跳动", "后端");
  for (let index = 0; index < 25; index += 1) await chat.apply(`公司${index}号`, "产品经理");
  assert.equal((await chat.service.search({})).items[0]!.companyName, "字节跳动", "it must not look unrecorded");
  await assert.rejects(chat.service.prepare({
    newApplication: { companyName: "字节", roleName: "后端" }, change: "interview_invited",
    evidenceQuotes: ["字节后端约我周五下午三点一面"], interview: { startsAt: "2026-12-25T15:00", timeQuote: "周五下午三点" },
  }), /已经有「字节跳动 · 后端」/u);
});

test("a demand for money is the first warning", async () => {
  const { notices } = await noticeDialog();
  const { update } = seen(await notices.check({ text: "【云海科技】您应聘的后端开发岗位一面定于12月30日10:30，请先缴纳报名费200元" }));
  assert.match(update!.warnings[0]!, /对方要求付款/u);
  assert.match(update!.warnings.at(-1)!, /没有写明时区/u);
});

test("a notice that names no company leaves the choice to the user", async () => {
  const { notices, apply } = await noticeDialog();
  const text = "您的面试改到12月29日14:00";
  assert.deepEqual(seen(await notices.check({ text })).target, { companyName: "", roleName: "" }, "nothing is saved: it is a new one");
  const saved = await apply("云海科技", "数据分析师", "interviewing");
  const view = seen(await notices.check({ text }));
  assert.deepEqual([view.target, view.applications.map(({ id }) => id)], [null, [saved.id]], "most likely it is a saved one");
});

test("a time for a round that was saved without one keeps how it is held", async () => {
  const { notices, apply, interview, interviews } = await noticeDialog();
  const saved = await apply("云海科技", "数据分析师", "interviewing");
  const round = await interview(saved.id, null, 1);
  await notices.save(seen(await notices.check({ text: "【云海科技】您的一面定于12月28日14:00" })).update!.id);
  const after = await interviews.get(round.id);
  assert.deepEqual([after.interviewType, after.scheduledAt], [round.interviewType, "2026-12-28T06:00:00.000Z"]);
});
