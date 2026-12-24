import assert from "node:assert/strict";
import test from "node:test";

import { cardOf, noticeTracker } from "./support/notice-tracker.js";

const SMS = "【星河科技】张同学您好，您投递的数据分析师岗位已通过初筛，现邀请您12月28日14:00参加视频面试，会议链接 https://meeting.example/j/9 。回T退订";
const invited = {
  change: "interview_invited" as const, evidenceQuotes: ["您投递的数据分析师岗位已通过初筛"],
  interview: { interviewType: "video" as const, startsAt: "2026-12-28T14:00", timeQuote: "12月28日14:00", locationOrLink: "https://meeting.example/j/9" },
};

test("a text message about an application nobody recorded: one card adds it with its interview", async () => {
  const value = await noticeTracker([SMS]);
  const view = await value.service.prepare({ ...invited, newApplication: { companyName: "星河科技", roleName: "数据分析师" } });
  const { title, rows, notes } = cardOf(view);
  assert.equal(title, "添加投递并记录进展");
  assert.equal(rows["新的投递"], "星河科技 · 数据分析师");
  assert.equal(rows["通知原文"], "“您投递的数据分析师岗位已通过初筛”");
  assert.deepEqual(notes, ["原文没有写明时区，这里按这台电脑的时区计算。"], "回T退订 does not make it advertising");
  assert.equal((await value.applications.listApplications({})).items.length, 0, "nothing is written before the approval");

  const done = await value.service.execute(view.id);
  const [saved] = (await value.applications.listApplications({})).items;
  assert.equal(done.applicationId, saved!.id);
  assert.deepEqual([saved!.companyName, saved!.roleName, saved!.status, saved!.appliedAt, saved!.resumeId],
    ["星河科技", "数据分析师", "interviewing", null, null], "what the message does not say stays empty");
  const job = await value.jobs.getJd(saved!.jdId!);
  assert.deepEqual([job.title, job.company, job.rawText], ["数据分析师", "星河科技", ""]);
  assert.equal((await value.interviews.list(saved!.id))[0]!.locationOrLink, "https://meeting.example/j/9");
  await value.service.execute(view.id);
  assert.equal((await value.applications.listApplications({})).items.length, 1, "a repeated approval adds nothing");
});

test("company and role have to stand in the message", async () => {
  const value = await noticeTracker([SMS]);
  await assert.rejects(value.service.prepare({ ...invited, newApplication: { companyName: "星河科技", roleName: "算法工程师" } }), /roleName/u);
  await assert.rejects(value.service.prepare({ ...invited, newApplication: { companyName: "银河科技", roleName: "数据分析师" } }), /companyName/u);
  await assert.rejects(value.service.prepare(invited), /newApplication/u);
});

test("the user's answer about the missing role counts as a source", async () => {
  const value = await noticeTracker([SMS, "是产品经理那个岗位"]);
  const view = await value.service.prepare({ ...invited, newApplication: { companyName: "星河科技", roleName: "产品经理" } });
  assert.equal(view.roleName, "产品经理");
});

test("an application that is recorded already is not added again", async () => {
  const value = await noticeTracker([SMS]);
  await value.apply("星河科技有限公司", "数据分析师");
  await assert.rejects(value.service.prepare({ ...invited, newApplication: { companyName: "星河科技", roleName: "数据分析师" } }), /已经有/u);
});

test("a job that is saved already is used for the new application", async () => {
  const value = await noticeTracker([SMS]);
  const job = await value.jobs.createJd({ title: "数据分析师", company: "星河科技", rawText: "完整的岗位描述" });
  const view = await value.service.prepare({ ...invited, newApplication: { companyName: "星河科技", roleName: "数据分析师" } });
  await value.service.execute(view.id);
  assert.equal((await value.applications.listApplications({})).items[0]!.jdId, job.id);
  assert.equal((await value.jobs.listJds({})).items.length, 1);
});

test("a job that was archived is used too, instead of an empty copy", async () => {
  const value = await noticeTracker([SMS]);
  const job = await value.jobs.createJd({ title: "数据分析师", company: "星河科技", rawText: "完整的岗位描述" });
  await value.jobs.proposals.execute((await value.jobs.proposals.prepareStatus(job.id, true)).id);
  const view = await value.service.prepare({ ...invited, newApplication: { companyName: "星河科技", roleName: "数据分析师" } });
  await value.service.execute(view.id);
  assert.equal((await value.applications.listApplications({})).items[0]!.jdId, job.id);
  assert.equal((await value.jobs.listJds({ includeArchived: true })).items.length, 1);
});

test("a rejection of an application nobody recorded is kept as history", async () => {
  const value = await noticeTracker(["【星河科技】感谢您应聘数据分析师，很遗憾未能进入下一轮。"]);
  const view = await value.service.prepare({
    newApplication: { companyName: "星河科技", roleName: "数据分析师" }, change: "rejected", evidenceQuotes: ["很遗憾未能进入下一轮"],
  });
  await value.service.execute(view.id);
  assert.equal((await value.applications.listApplications({})).items[0]!.status, "rejected");
});

test("“明天” in a message without a date says so on the card; with a mail header it does not", async () => {
  const text = "【星河科技】您好，邀请您明天14:00参加数据分析师面试";
  const input = {
    newApplication: { companyName: "星河科技", roleName: "数据分析师" }, change: "interview_invited" as const,
    evidenceQuotes: ["邀请您明天14:00参加数据分析师面试"], interview: { startsAt: "2026-12-25T14:00", timeQuote: "明天14:00" },
  };
  const warning = /按今天推算/u;
  assert.match(cardOf(await (await noticeTracker([text])).service.prepare(input)).notes.join(), warning);
  const mail = `发件人：HR <hr@xinghe.example>\n主题：面试邀请\n时间：2026年12月24日 09:00\n\n${text}`;
  assert.doesNotMatch(cardOf(await (await noticeTracker([mail])).service.prepare(input)).notes.join(), warning);
});

test("the way out of a text message makes an advert of it only when it is about no application", async () => {
  const notes = async (text: string, quote: string) => {
    const value = await noticeTracker([text]);
    await value.apply("星河科技", "数据分析师");
    await value.service.search({});
    return cardOf(await value.service.prepare({ applicationRef: "app_1", change: "screening", evidenceQuotes: [quote] })).notes.join();
  };
  assert.doesNotMatch(await notes("【星河科技】您投递的数据分析师简历已进入筛选，拒收请回复R退订", "简历已进入筛选"), /群发/u);
  assert.match(await notes("【星河科技】名企面试直通车，简历已进入筛选者优先，限时五折，退订回T", "简历已进入筛选"), /群发/u);
});
