import assert from "node:assert/strict";
import test from "node:test";

import { MailTrackerUpdateService, type MailUpdateInput } from "../src/desktop/main/mail-connections/mail-tracker-update-service.js";
import type { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import { InterviewProposalService } from "../src/desktop/main/tracker/interview-proposal-service.js";
import type { InterviewSyncStore } from "../src/desktop/main/tracker/interview-sync-store.js";
import { createMailUpdateApprovalDraft } from "../src/inbox-signals/mail-update-approval.js";
import type { InterviewInput, InterviewRound } from "../src/tracker/child-types.js";
import type { ApplicationRecord, ApplicationStatus } from "../src/tracker/types.js";
import { resolveInstant } from "../src/tracker/zoned-instant.js";

const MAIL = [
  "发件人：王经理 <hr@xinghe.example>", "主题：星河科技面试邀请", "",
  "您好，恭喜您通过后端开发工程师的简历筛选。", "面试时间：12月28日（周一）下午2点",
  "会议链接：https://meeting.example/j/1", "面试官：王经理",
].join("\n");
const INVITE = `${MAIL}\n\n日历邀请\n标题: 一面\n开始: 2026-12-28 14:00 (Asia/Shanghai)\n结束: 2026-12-28 15:00 (Asia/Shanghai)`;
const invited = (interview: MailUpdateInput["interview"] = {}, extra: Partial<MailUpdateInput> = {}): MailUpdateInput => ({
  applicationRef: "app_1", change: "interview_invited", evidenceQuotes: ["恭喜您通过后端开发工程师的简历筛选"],
  interview: { interviewType: "video", startsAt: "2026-12-28T14:00", timeQuote: "12月28日（周一）下午2点",
    locationOrLink: "https://meeting.example/j/1", interviewer: "王经理", ...interview },
  ...extra,
});

function application(id: string, companyName: string, status: ApplicationStatus = "applied"): ApplicationRecord {
  return {
    id, jdId: "jd-1", resumeId: "resume-1", companyName, roleName: "后端开发工程师",
    jdTitleSnapshot: null, resumeTitleSnapshot: null, resumeContentHashSnapshot: "a".repeat(64),
    deliveryMethod: "manual", targetUrl: null, appliedAt: null, status, pendingConfirmation: false,
    source: "manual", dedupeKey: null, companyBusiness: null, roleSummary: null, companyCulture: null,
    rejectionReason: null, entityVersion: 1, createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z", deletedAt: null, syncStatus: "pending",
  };
}

function setup(texts: string[] = [MAIL], options: { now?: string } = {}) {
  const records = [application("a-1", "云海科技"), application("a-2", "星河科技（虚构）")];
  const rounds: InterviewRound[] = [];
  const writes: string[] = [];
  const applications = {
    listApplications: async () => ({ items: structuredClone(records), nextCursor: null }),
    getApplication: async (id: string) => structuredClone(records.find((item) => item.id === id)!),
    transitionApplication: async (id: string, input: { toStatus: ApplicationStatus; reason: string }) => {
      const record = records.find((item) => item.id === id)!;
      record.status = input.toStatus;
      writes.push(`${input.toStatus}: ${input.reason}`);
      return structuredClone(record);
    },
  } as unknown as ApplicationSyncStore;
  // Like the real store: a wall time belongs to the interview's zone and is kept as a UTC instant.
  const stored = (input: InterviewInput) => input.scheduledAt
    ? { ...input, scheduledAt: new Date(resolveInstant(input.scheduledAt, input.timezone)).toISOString() } : input;
  const interviews = {
    list: async (id?: string) => structuredClone(rounds.filter((item) => !id || item.applicationId === id)),
    get: async (id: string) => structuredClone(rounds.find((item) => item.id === id)!),
    create: async (applicationId: string, input: InterviewInput, id: string) => {
      writes.push("interview");
      const at = "2026-12-01T00:00:00Z";
      rounds.push({ durationMinutes: null, locationOrLink: null, interviewer: null, scheduledAt: null, ...stored(input), id,
        applicationId, entityVersion: 1, createdAt: at, updatedAt: at, deletedAt: null, syncStatus: "pending" } as InterviewRound);
      return structuredClone(rounds.at(-1)!);
    },
    update: async (id: string, input: InterviewInput) => {
      writes.push("interview update");
      return structuredClone(Object.assign(rounds.find((item) => item.id === id)!, stored(input)));
    },
  } as unknown as InterviewSyncStore;
  const service = new MailTrackerUpdateService({
    applications, interviews, interviewProposals: new InterviewProposalService(interviews),
    userTexts: () => texts, deviceZone: "Asia/Shanghai", now: () => Date.parse(options.now ?? "2026-12-22T00:00:00Z"),
  });
  return { service, records, rounds, writes };
}
const card = (view: Awaited<ReturnType<MailTrackerUpdateService["prepare"]>>) => {
  const { preview } = createMailUpdateApprovalDraft(view);
  return {
    rows: Object.fromEntries(preview.summary.map((field) => [field.label, field.value])),
    notes: preview.warnings ?? [],
  };
};

test("an invitation moves the right application to 面试中 and adds the interview, after one approval", async () => {
  const value = setup();
  const found = await value.service.search({});
  assert.deepEqual(found.items.map((item) => [item.applicationRef, item.companyName, item.namedInMail]),
    [["app_1", "星河科技（虚构）", true], ["app_2", "云海科技", false]], "the company the mail names comes first");
  const view = await value.service.prepare(invited());
  assert.deepEqual(value.writes, [], "nothing is written before the approval");
  const { rows, notes } = card(view);
  assert.equal(rows["岗位"], "星河科技（虚构） · 后端开发工程师");
  assert.equal(rows["投递状态"], "applied → screening → interviewing");
  assert.equal(rows["邮件中的时间"], "12月28日（周一）下午2点");
  assert.equal(rows["时间"], "2026-12-28 14:00");
  assert.equal(rows["时区"], "Asia/Shanghai");
  assert.equal(rows["地点或链接"], "https://meeting.example/j/1");
  assert.match(rows["邮件原文"]!, /恭喜您通过后端开发工程师的简历筛选/u);
  assert.deepEqual(notes, ["邮件没有写明时区，这里按这台电脑的时区计算。"]);

  await value.service.execute(view.id);
  assert.deepEqual(value.writes, ["screening", "interviewing"].map((status) =>
    `${status}: 恭喜您通过后端开发工程师的简历筛选`).concat("interview"));
  assert.equal(value.rounds[0]!.scheduledAt, "2026-12-28T06:00:00.000Z");
  await value.service.execute(view.id);
  assert.equal(value.writes.length, 3, "a repeated approval writes nothing");
});

test("facts must stand in the mail: quotes, link, interviewer and time zone", async () => {
  const { service } = setup();
  await service.search({});
  await assert.rejects(service.prepare(invited({}, { evidenceQuotes: ["您已被录用"] })), /逐字/u);
  await assert.rejects(service.prepare(invited({ locationOrLink: "https://evil.example" })), /地点或链接/u);
  await assert.rejects(service.prepare(invited({ interviewer: "李总" })), /面试官/u);
  await assert.rejects(service.prepare(invited({ timeQuote: "12月29日" })), /逐字/u);
  await assert.rejects(service.prepare(invited({ timezone: "America/New_York" })), /timezoneQuote/u);
  await assert.rejects(service.prepare(invited({ startsAt: "2026-12-28T14:00-05:00" })), /timezoneQuote/u);
  await assert.rejects(service.prepare(invited({}, { applicationRef: "a-2" })), /search_tracked_applications/u);
});

test("a time zone the user names later is taken from that message", async () => {
  const { service } = setup([MAIL, "是香港时间"]);
  await service.search({});
  const view = await service.prepare(invited({ timezone: "Asia/Hong_Kong", timezoneQuote: "香港时间" }));
  assert.equal(card(view).rows["时区"], "Asia/Hong_Kong");
  assert.deepEqual(card(view).notes, []);
});

test("the calendar invitation decides the time", async () => {
  const { service } = setup([INVITE]);
  await service.search({});
  await assert.rejects(service.prepare(invited({ startsAt: "2026-12-28T02:00" })), /2026-12-28 14:00/u);
  const view = await service.prepare(invited());
  assert.deepEqual(card(view).notes, [], "the invitation names the zone");
});

test("the same invitation again, or a rejected application, ends before the approval", async () => {
  const value = setup();
  await value.service.search({});
  await value.service.execute((await value.service.prepare(invited())).id);
  await value.service.search({});
  await assert.rejects(value.service.prepare(invited()), /同一时间/u);
  value.records[1]!.status = "rejected";
  await value.service.search({});
  await assert.rejects(value.service.prepare(invited()), /已结束/u);
});

test("a mail about another company is not hidden: the card says the name is missing", async () => {
  const { service } = setup();
  await service.search({});
  const view = await service.prepare(invited({}, { applicationRef: "app_2" }));
  assert.ok(card(view).notes.includes("邮件里没有出现这家公司的名称，请确认是同一个岗位。"));
});

test("moving and cancelling change the saved round and keep what the mail leaves out", async () => {
  const value = setup([MAIL, "面试改到12月30日上午10点", "很抱歉，面试取消"]);
  await value.service.search({});
  await value.service.execute((await value.service.prepare(invited({ durationMinutes: 45 }))).id);
  let [item] = (await value.service.search({})).items;
  assert.deepEqual(item!.interviews.map((round) => [round.interviewRef, round.startsAt]), [["round_1", "2026-12-28 14:00"]]);
  const moved = await value.service.prepare({ applicationRef: "app_1", change: "interview_changed",
    evidenceQuotes: ["面试改到12月30日上午10点"],
    interview: { interviewRef: "round_1", startsAt: "2026-12-30T10:00", timeQuote: "12月30日上午10点" } });
  assert.match(card(moved).rows["时间"]!, /2026-12-28 14:00 → 2026-12-30 10:00/u);
  assert.equal(card(moved).rows["投递状态"], undefined);
  await value.service.execute(moved.id);
  assert.deepEqual([value.rounds[0]!.durationMinutes, value.rounds[0]!.interviewer], [45, "王经理"]);
  [item] = (await value.service.search({})).items;
  const canceled = await value.service.prepare({ applicationRef: "app_1", change: "interview_canceled",
    evidenceQuotes: ["面试取消"], interview: { interviewRef: item!.interviews[0]!.interviewRef } });
  await value.service.execute(canceled.id);
  assert.equal(value.rounds[0]!.status, "canceled");
});

test("an edit made while the card waits is not overwritten", async () => {
  const value = setup();
  await value.service.search({});
  const view = await value.service.prepare(invited());
  value.records[1]!.roleName = "资深后端开发工程师";
  await assert.rejects(value.service.execute(view.id), /已变化/u);
  assert.deepEqual(value.writes, []);
});

test("an invitation without a time only changes the status; a past time is pointed out", async () => {
  const value = setup();
  await value.service.search({});
  const view = await value.service.prepare({ applicationRef: "app_1", change: "interview_invited",
    evidenceQuotes: ["恭喜您通过后端开发工程师的简历筛选"] });
  assert.equal(view.interview, null);
  assert.equal(card(view).rows["时间"], undefined);
  const late = setup([MAIL], { now: "2027-01-05T00:00:00Z" });
  await late.service.search({});
  assert.ok(card(await late.service.prepare(invited())).notes.includes("这个面试时间已经过去。"));
});

test("a rejection is one step", async () => {
  const value = setup(["很遗憾，您未能进入下一轮。星河科技 HR"]);
  await value.service.search({});
  const view = await value.service.prepare({ applicationRef: "app_1", change: "rejected", evidenceQuotes: ["很遗憾，您未能进入下一轮"] });
  assert.equal(card(view).rows["投递状态"], "applied → rejected");
  await value.service.execute(view.id);
  assert.equal(value.records[1]!.status, "rejected");
});
