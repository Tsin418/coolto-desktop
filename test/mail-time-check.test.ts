import assert from "node:assert/strict";
import test from "node:test";

import { checkMailTime, type MailTimeInput } from "../src/inbox-signals/mail-time-check.js";
import { resolveInstant } from "../src/tracker/zoned-instant.js";

const HERE = "Asia/Shanghai";
/** Tuesday. */
const SENT = "2026-12-22";
const headed = (body: string, date = `${SENT} 10:00`): string => `From: HR <hr@firm.example>\nSubject: Interview\nDate: ${date}\n\n${body}`;

function check(body: string, wall: string, extra: Partial<MailTimeInput> = {}) {
  const timezone = extra.timezone ?? HERE;
  return checkMailTime({
    source: headed(body), quote: body.split("\n")[0]!, instant: resolveInstant(wall, timezone), day: wall.slice(0, 10),
    timezone, deviceZone: HERE, now: Date.parse("2026-12-24T01:00:00Z"), kind: "event", ...extra,
  });
}

test("a day and a clock time are read the way people write them", () => {
  const cases: [string, string, string?][] = [
    ["下周三下午3点", "2026-12-30T15:00"], ["本周五 16:00（北京时间）", "2026-12-25T16:00"],
    ["明早9点半", "2026-12-23T09:30"], ["后天晚上8点", "2026-12-24T20:00"],
    ["十二月二十九日上午十点一刻", "2026-12-29T10:15"], ["12.29 下午 2 点", "2026-12-29T14:00"],
    ["１月５日（周二）１４：３０", "2027-01-05T14:30"], ["2026/12/29 中午12:15-13:00", "2026-12-29T12:15"],
    ["2027年1月5日（星期二）下午3時正", "2027-01-05T15:00"], ["31日下午两点", "2026-12-31T14:00"],
    ["Tuesday, January 5, 2027 at 2:30 PM", "2027-01-05T14:30"], ["next Tuesday, 9:00-10:30", "2026-12-29T09:00"],
    ["Mon 4th Jan 10.30am", "2027-01-04T10:30"], ["Tue 5 Jan 10am", "2027-01-05T10:00"], ["tomorrow at noon", "2026-12-23T12:00"],
    ["29 December, 3pm GMT", "2026-12-29T15:00", "Europe/London"], ["January 6, 2027, 1 pm CT", "2027-01-06T13:00", "America/Chicago"],
    ["Jan 6, 14:00-15:00 (GMT+8)", "2027-01-06T14:00"], ["Wed 6 Jan 2027, 09:00-09:45 (London)", "2027-01-06T09:00", "Europe/London"],
  ];
  for (const [words, wall, timezone = HERE] of cases) {
    assert.equal(check(words, wall, { timezone }).problem, null, words);
    const shifted = (hours: number): string => new Date(Date.parse(`${wall}:00Z`) + hours * 3_600_000).toISOString().slice(0, 16);
    for (const hours of [24, -168, 12, 1]) {
      assert.ok(check(words, shifted(hours), { timezone }).problem, `${words} is not ${shifted(hours)}`);
    }
  }
});

test("the same moment written for another zone is right, another zone at the same clock is not", () => {
  assert.equal(check("29 December, 3pm GMT", "2026-12-29T23:00").problem, null);
  assert.match(check("29 December, 3pm GMT", "2026-12-29T15:00").problem!, /时区是邮件写明的“GMT”/u);
  assert.match(check("Jan 6, 2pm ET", "2027-01-06T14:00", { timezone: "America/Los_Angeles" }).problem!, /ET/u);
});

test("“tomorrow” counts from the mail it stands in, and an older mail below does not decide", () => {
  const older = "\n\nOn Mon, 21 Dec 2026 at 09:00, Wei <me@mail.example> wrote:\n> Tomorrow at 10:00?";
  assert.equal(check(`Let us say tomorrow at 15:00.${older}`, "2026-12-23T15:00").problem, null);
  assert.match(check(`Let us say tomorrow at 15:00.${older}`, "2026-12-22T10:00", { quote: "Tomorrow at 10:00" }).problem!, /更早邮件/u);
  const forwarded = `请看下面\n\n-------- 转发邮件 --------\n发件人：HR <hr@firm.example>\n日期：2026年12月18日 09:00\n主题：面试\n\n下周一上午10点面试`;
  assert.equal(check(forwarded, "2026-12-21T10:00", { quote: "下周一上午10点面试" }).problem, null);
});

test("what the mail leaves open is said, not decided", () => {
  assert.deepEqual(check("Wednesday, December 29 at 2 PM", "2026-12-29T14:00").notes, ["weekday_differs"]);
  assert.deepEqual(check("04/01/2027 14:00", "2027-01-04T14:00").notes, ["date_unclear"]);
  assert.deepEqual(check("12月29日3点", "2026-12-29T15:00").notes, ["clock_unclear"]);
  assert.deepEqual(check("可选时间：12月28日 10:00\n12月29日 14:00", "2026-12-28T10:00").notes, ["several_times"]);
  assert.match(check("12月29日面试，时间另行通知", "2026-12-29T09:00").problem!, /没有写几点/u);
  assert.match(check("请在12月29日18:00前完成笔试", "2026-12-29T18:00").problem!, /截止时间/u);
});

test("words the host cannot read are left to the Agent", () => {
  const result = check("Same time as always", "2026-12-29T14:00");
  assert.deepEqual([result.problem, result.notes, result.zoneStated], [null, [], false]);
});

test("a written range gives the length", () => {
  assert.equal(check("12月29日 14:00-15:30", "2026-12-29T14:00").duration, 90);
  assert.equal(check("Start: 2026-12-29 18:00\nEnd: 2026-12-29 18:30", "2026-12-29T18:00").duration, 30);
});
