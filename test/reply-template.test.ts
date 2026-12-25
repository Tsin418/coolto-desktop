import assert from "node:assert/strict";
import test from "node:test";

import { missingDetails, replyContext } from "../src/reply/reply-context.js";
import { freeSlots, slotClash } from "../src/reply/reply-slots.js";
import { personName, replyLanguage, replySource, replySubject } from "../src/reply/reply-source.js";
import { salaryText } from "../src/reply/reply-terms.js";
import type { ReplyFacts, ReplyKind } from "../src/reply/reply-types.js";
import { writeReply } from "../src/reply/write-reply.js";
import { emptyOffer } from "../src/tracker/offer.js";
import { resolveInstant, wallTimeOf } from "../src/tracker/zoned-instant.js";
import { unfilledParts } from "../src/apply/unfilled-parts.js";

const ZONE = "Asia/Shanghai";
const at = (wall: string, zone = ZONE) => resolveInstant(wall, zone);
const KINDS: ReplyKind[] = ["confirm", "times", "ask", "thanks", "follow_up", "accept", "extend", "decline", "withdraw"];
const bare: ReplyFacts = { company: "星河科技", role: "后端开发工程师", name: "", phone: "", contact: "", slots: [], zone: ZONE, missing: [] };
const round = (over: Record<string, unknown> = {}) => ({
  id: "r1", applicationId: "a", roundNumber: 1, interviewType: "video", status: "scheduled", timezone: ZONE,
  scheduledAt: new Date(at("2026-12-28T14:00")).toISOString(), durationMinutes: 45, locationOrLink: "https://m.example/1", ...over,
}) as any;

test("every reply can be sent as it is when nothing but the job is known", () => {
  for (const kind of KINDS) {
    for (const lang of ["zh", "en"] as const) {
      for (const length of ["short", "mail"] as const) {
        const { body, subject } = writeReply(kind, lang, length, bare);
        const all = `${subject}\n${body}`;
        assert.deepEqual(unfilledParts(all), [], all);
        assert.doesNotMatch(all, /undefined|null|NaN|\{|\}|我是[。，]|，，|。。| {2}|——/u, all);
        assert.equal(length === "mail", subject !== "");
        if (length === "short") assert.ok(!body.includes("\n"), body);
      }
    }
  }
});

test("a confirmation and new times name the zone", () => {
  const interview = { round: 1, type: "video" as const, start: at("2026-12-28T14:00"), timeZone: ZONE };
  const zh = writeReply("confirm", "zh", "short", { ...bare, name: "李敏", contact: "王女士", interview }).body;
  assert.match(zh, /^王女士，您好！我是李敏。收到星河科技后端开发工程师岗位的面试通知，我会准时参加12月28日（周一）14:00（北京时间）的视频面试。/u);
  const slots = [{ start: at("2026-12-29T10:00"), end: at("2026-12-29T10:45") }];
  const moved = writeReply("times", "zh", "mail", { ...bare, interview, slots }).body;
  assert.match(moved, /临时无法参加。能否改到以下任一时间（北京时间）？\n1\. 12月29日（周二）10:00–10:45/u);
  const english = writeReply("times", "en", "mail", { ...bare, company: "Acme", role: "Engineer", interview, slots }).body;
  assert.match(english, /Beijing time, UTC\+8/u);
  assert.match(english, /- Tue, Dec 29, 10:00–10:45/u);
});

test("an offer is answered with no term the user did not write down", () => {
  const plain = writeReply("accept", "zh", "mail", bare).body;
  assert.doesNotMatch(plain, /薪资|入职日期/u);
  const salary = salaryText({ ...emptyOffer(), salary: 25_000, salaryMonths: 15 }, "zh");
  const named = writeReply("accept", "zh", "mail", { ...bare, salary, startDate: "2027-01-11" }).body;
  assert.match(named, /税前 25,000元\/月（15 薪）/u);
  assert.match(named, /1月11日（周一）/u);
  assert.match(writeReply("extend", "zh", "short", { ...bare, replyBy: "2027-01-05" }).body, /目前的答复期限是1月5日.*宽限几天/u);
  assert.match(writeReply("extend", "en", "short", { ...bare, extendTo: "2027-01-12" }).body, /until Tue, Jan 12/u);
});

test("only what is unknown is asked for", () => {
  assert.deepEqual(missingDetails(round()), []);
  assert.deepEqual(missingDetails(round({ interviewType: "onsite", locationOrLink: "", durationMinutes: null })), ["place", "duration"]);
  assert.match(writeReply("ask", "zh", "short", { ...bare, missing: ["link", "duration"] }).body, /会议链接和预计时长/u);
});

test("times to propose are working hours that no interview takes, and never in the user's night", () => {
  const now = at("2026-12-25T09:00");
  const busy = [
    round({ scheduledAt: new Date(at("2026-12-28T10:30")).toISOString() }),
    round({ id: "x", applicationId: "b", scheduledAt: new Date(at("2026-12-28T14:00")).toISOString(), status: "canceled" }),
  ];
  const walls = freeSlots({ now, zone: ZONE, deviceZone: ZONE, minutes: 60, interviews: busy })
    .map((slot) => wallTimeOf(new Date(slot.start).toISOString(), ZONE));
  // The weekend and New Year's day are left out; 10:00 on the 28th is taken.
  assert.deepEqual(walls, ["2026-12-28T14:00", "2026-12-29T14:00", "2026-12-30T16:00"]);
  assert.deepEqual(freeSlots({ now, zone: "America/New_York", deviceZone: ZONE, minutes: 60, interviews: [] }), []);
});

test("the replies on offer follow the state of the application", () => {
  const now = at("2026-12-25T09:00");
  const of = (status: string, interviews: any[], more: Record<string, unknown> = {}) =>
    replyContext({ application: { status } as any, interviews, now, ...more });
  const coming = of("interviewing", [round()]);
  assert.equal(coming.suggested, "confirm");
  assert.ok(coming.kinds.includes("times") && !coming.kinds.includes("accept"));
  const offered = of("offer", []);
  assert.deepEqual(offered.kinds, ["accept", "negotiate", "extend", "decline"]);
  assert.equal(offered.suggested, undefined, "no answer to an offer is presumed");
  assert.equal(of("screening", [], { answering: true }).suggested, "times");
  assert.equal(of("applied", []).suggested, "follow_up");
  assert.deepEqual(of("applied", []).kinds, ["follow_up", "withdraw"]);
  const held = round({ status: "completed", scheduledAt: new Date(at("2026-12-24T14:00")).toISOString() });
  assert.equal(of("interviewing", [held]).suggested, "thanks");
  assert.deepEqual(of("rejected", []).kinds, []);
});

test("who to answer comes from the message, and a sender that takes no mail is not used", () => {
  const mail = "发件人：星河科技招聘 <hr@xinghe.example>\n主题：回复：【星河科技】面试邀请\n\n您好";
  assert.deepEqual(replySource(mail), { to: "hr@xinghe.example", subject: "回复：【星河科技】面试邀请", noReply: false });
  assert.equal(replySubject(replySource(mail).subject, "zh"), "回复：【星河科技】面试邀请");
  assert.deepEqual(replySource("From: no-reply@beidou.example\nSubject: Test"), { to: "", subject: "Test", noReply: true });
  assert.equal(replySource("您好，面试时间改到周五，可以发邮件到 a@b.example").to, "");
  assert.equal(replyLanguage("Dear Li, we would like to invite you to an interview.", "后端开发"), "en");
  assert.equal(replyLanguage("", "星河科技 Java 工程师"), "zh");
  assert.equal(personName("HR 王女士 13800000000"), "王女士");
  assert.equal(personName("张伟（后端负责人）"), "张伟");
  assert.equal(personName("内推人小李"), "");
  assert.equal(personName("hr@xinghe.example"), "");
});

test("a written test is not called an interview, and Chinese names are joined as people write them", () => {
  const interview = { round: 1, type: "assessment" as const, start: at("2026-12-28T14:00"), timeZone: ZONE };
  const asked = writeReply("ask", "zh", "mail", { ...bare, interview, missing: ["time", "format"] });
  assert.equal(asked.subject, "咨询笔试安排-后端开发工程师");
  assert.match(asked.body, /笔试的具体时间和笔试形式/u);
  assert.equal(writeReply("confirm", "en", "mail", { ...bare, interview }).subject, "Confirming the assessment: 后端开发工程师");
  assert.match(writeReply("decline", "zh", "short", { ...bare, role: "后端开发岗" }).body, /非常感谢星河科技后端开发岗的 Offer/u);
  assert.match(writeReply("decline", "zh", "short", { ...bare, company: "Acme" }).body, /Acme的后端开发工程师岗位/u);
  assert.match(writeReply("confirm", "en", "short", { ...bare, contact: "王女士" }).body, /^Hello, /u);
  for (const field of ["腾讯校招", "星河科技HR", "暂无", "校招组", "招聘部"]) assert.equal(personName(field), "", field);
});

test("a reply about changed times asks a question, and a clock change is not given one offset", () => {
  const zone = "America/New_York";
  const interview = { round: 1, type: "video" as const, start: at("2027-03-10T14:00", zone), timeZone: zone };
  const slots = ["2027-03-12T10:00", "2027-03-15T10:00"].map((wall) => ({ start: at(wall, zone), end: at(wall, zone) + 3_600_000 }));
  const body = writeReply("times", "en", "short", { ...bare, interview, slots, zone }).body;
  assert.match(body, /\(America\/New_York local time\): .*11:00\?/u);
});

test("no long interview is proposed into the evening, and a name that looks like an address is not answered", () => {
  const long = freeSlots({ now: at("2026-12-25T09:00"), zone: ZONE, deviceZone: ZONE, minutes: 240, interviews: [] });
  for (const slot of long) assert.ok(wallTimeOf(new Date(slot.end).toISOString(), ZONE).slice(11) <= "19:00");
  assert.equal(long.length, 3);
  assert.equal(replySource('From: "hr@xinghe.example" <other@evil.example>\n').to, "other@evil.example");
});

test("a time typed into a reply is checked against the interviews that are written down", () => {
  const round = (id: string, scheduledAt: string, status = "scheduled") =>
    ({ id, applicationId: id, scheduledAt, timezone: "Asia/Shanghai", durationMinutes: 60, status }) as never;
  const interviews = [round("other", "2026-12-28T06:00:00.000Z"), round("moved", "2026-12-29T02:00:00.000Z"),
    round("off", "2026-12-30T02:00:00.000Z", "canceled")];
  const at = (start: string) => {
    const found = slotClash({ start: Date.parse(start), end: Date.parse(start) + 3_600_000 }, "Asia/Shanghai", interviews, "moved");
    return found && [(found.interview as { id: string }).id, found.overlaps];
  };
  assert.deepEqual(at("2026-12-28T06:30:00.000Z"), ["other", true]);
  assert.deepEqual(at("2026-12-28T07:10:00.000Z"), ["other", false], "too close");
  assert.deepEqual([at("2026-12-28T08:00:00.000Z"), at("2026-12-29T02:00:00.000Z"), at("2026-12-30T02:00:00.000Z")],
    [undefined, undefined, undefined]);
});

test("asking for more names only the figures the user has, and leaves the rest blank to fill in", () => {
  for (const lang of ["zh", "en"] as const) {
    for (const length of ["short", "mail"] as const) {
      const empty = writeReply("negotiate", lang, length, bare);
      assert.match(empty.body, /____/u, "the figure is the user's to say");
      assert.doesNotMatch(`${empty.subject}\n${empty.body}`, /undefined|null|NaN|\d|另一家|别家|其他公司|other offer|another (?:offer|company)/iu);
      assert.equal(length === "mail", empty.subject !== "");
    }
  }
  const salary = salaryText({ ...emptyOffer(), salary: 25_000, salaryMonths: 15 }, "zh");
  const asked = writeReply("negotiate", "zh", "mail", { ...bare, salary, wanted: " 月薪 30,000 元 " }).body;
  assert.match(asked, /税前 25,000元\/月（15 薪）/u);
  assert.match(asked, /能否调整到月薪 30,000 元/u);
  assert.doesNotMatch(asked, /____/u);
  assert.match(writeReply("negotiate", "en", "short", { ...bare, wanted: "CNY 30,000 a month" }).body, /CNY 30,000 a month/u);
});
