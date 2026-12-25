import assert from "node:assert/strict";
import test from "node:test";

import { mail, gbkMail, calendarMail } from "./support/mail-samples.js";
import { ACCOUNT, lines, mailbox } from "./support/mailbox-fixture.js";

const INVITE = "您好，感谢您投递星河科技的后端开发工程师岗位，诚邀您参加一面。\n面试时间：2026年12月30日（周三）14:00\n面试方式：腾讯会议";
const invite = (uid: number, more: Partial<Parameters<typeof mail>[0]> = {}) => mail({ uid, from: "星河科技招聘 <hr@xinghe.example>", subject: "【星河科技】面试邀请", text: INVITE, ...more });

test("a connected mailbox shows the notices of the last 14 days and nothing else", async () => {
  const box = await mailbox({ style: "netease", pieces: 900, mails: [
    mail({ uid: 1, subject: "旧的面试邀请", text: INVITE, receivedAt: "2026-11-20T02:00:00Z" }),
    invite(2), gbkMail(3), calendarMail(4, 400_000),
    mail({ uid: 5, from: "北斗数据 <no-reply@beidou.example>", subject: "在线测评邀请", text: "您好，感谢您投递北斗数据的数据分析师岗位。请在12月28日 18:00前完成在线测评。" }),
    mail({ uid: 6, from: "长风出行招聘 <hr@changfeng.example>", subject: "应聘结果通知", text: "您好，感谢您投递长风出行的产品经理岗位。很遗憾，您未能通过本次筛选，祝您早日找到合适的工作。" }),
    mail({ uid: 7, from: "店铺 <ad@shop.example>", subject: "双十二大促", text: "全场五折，回T退订。取消订阅", headers: ["List-Unsubscribe: <https://shop.example/u>"] }),
    mail({ uid: 8, from: "朋友 <friend@example.com>", subject: "周三一起吃饭", text: "12月30日 18:00 老地方见？" }),
    mail({ uid: 9, from: "银行 <no-reply@bank.example>", subject: "贷款审批结果", text: "很遗憾，您的申请未通过审核。" }),
    mail({ uid: 10, from: "某刷题网 <news@tiku.example>", subject: "大厂面试题库精选", text: "12月30日 20:00 直播讲解" }),
    mail({ uid: 11, from: "Acme Careers <jobs@acme-corp.example>", subject: "Thank you for applying", text: "We have received your application for the position of Backend Engineer at Acme." }),
  ] });
  try {
    await box.connected();
    assert.deepEqual(lines(await box.watch.found()).sort(), [
      "interview 面试邀请 - 后端工程师 2026-12-30T06:00:00.000Z", "interview 北辰科技 2026-12-30T06:00:00.000Z", "interview 星河科技 2026-12-30T06:00:00.000Z",
      "rejected 长风出行", "test 北斗数据 2026-12-28T10:00:00.000Z due",
    ].sort());
    // Advertising and the like are not even fetched.
    assert.equal(box.server.commands.some((item) => item.startsWith("UID FETCH 7 (")), false);
    assert.deepEqual(box.notified, []);
    // Nothing is written to the tracker by reading.
    assert.deepEqual((await box.applications.listApplications({ limit: 10 })).items, []);
  } finally { await box.close(); }
});

test("a new mail is found once, told once, and leads to the saved application", async () => {
  const box = await mailbox();
  try {
    const saved = await box.apply("星河科技有限公司");
    await box.connected();
    box.server.mails.push(invite(20));
    await box.watch.check();
    const [found] = await box.watch.found();
    assert.deepEqual([found!.companyName, found!.roleName], ["星河科技有限公司", "后端开发工程师"]);
    assert.deepEqual(box.notified.map(lines), [["interview 星河科技有限公司 2026-12-30T06:00:00.000Z"]]);
    // The same mail in another folder, and a reminder of the same talk.
    box.server.mails.push(invite(21, { id: "<20@acme.example>" }), invite(22, { subject: "面试提醒", text: `温馨提醒：\n${INVITE}` }));
    await box.watch.check();
    assert.equal((await box.watch.found()).length, 1);
    assert.equal(box.notified.length, 1);
    // What the dialog saves takes it off the list.
    const text = await box.watch.text(found!.id);
    const view = await box.notices.check({ text });
    assert.ok(view.recognized && view.update);
    await box.notices.save(view.update.id);
    assert.deepEqual(await box.watch.found(), []);
    assert.equal((await box.interviews.list(saved.id)).length, 1);
    box.server.mails.push(invite(23, { subject: "再次提醒" }));
    await box.watch.check();
    assert.deepEqual(await box.watch.found(), []);
  } finally { await box.close(); }
});

test("an ignored notice does not come back, not even when the server numbers its mails anew", async () => {
  const box = await mailbox({ mails: [invite(2)] });
  try {
    await box.connected();
    const [found] = await box.watch.found();
    await box.watch.dismiss(found!.id);
    await assert.rejects(box.watch.text(found!.id), /已经处理过/u);
    box.server.validity += 1;
    box.server.mails = [invite(1, { id: "<2@acme.example>" }), invite(2, { id: "<other@acme.example>" })];
    await box.watch.check();
    assert.deepEqual(await box.watch.found(), []);
    // Also after a restart of the app.
    assert.deepEqual(await box.open().found(), []);
    assert.equal(JSON.stringify(box.saved.value).includes("腾讯会议"), false);
  } finally { await box.close(); }
});

test("a later mail about another time takes the place of the first", async () => {
  const box = await mailbox({ mails: [invite(2)] });
  try {
    await box.connected();
    box.server.mails.push(invite(3, {
      subject: "【星河科技】面试时间调整", receivedAt: "2026-12-24T01:00:00Z",
      text: "您好，感谢您投递星河科技的后端开发工程师岗位，您的一面时间调整为 2026年12月31日 10:00，请准时参加。",
    }));
    await box.watch.check();
    assert.deepEqual(lines(await box.watch.found()), ["changed 星河科技 2026-12-31T02:00:00.000Z"]);
    box.server.mails.push(invite(4, { subject: "【星河科技】面试取消", receivedAt: "2026-12-24T01:30:00Z", text: "您好，很抱歉，您在星河科技的面试已取消。" }));
    await box.watch.check();
    // Nothing was recorded, but the user may have seen the invitation here.
    assert.deepEqual(lines(await box.watch.found()), ["canceled 星河科技"]);
    box.server.mails.push(mail({ uid: 5, from: "长风出行招聘 <hr@changfeng.example>", subject: "面试取消通知", text: "您好，很抱歉，您在长风出行的面试已取消。" }));
    await box.watch.check();
    assert.deepEqual(lines(await box.watch.found()), ["canceled 星河科技"]);
  } finally { await box.close(); }
});

test("a mail whose subject tells more than its text is shown without a time", async () => {
  const box = await mailbox({ mails: [
    invite(2, { subject: "【星河科技】面试邀请", text: "您好，请在下面的链接里选择方便的时间。\nhttps://xinghe.example/pick" }),
    mail({ uid: 3, from: "招聘速递 <news@jobs.example>", subject: "10 家公司邀请你面试", text: "本周热招岗位推荐\n取消订阅" }),
    mail({ uid: 4, from: "长风出行招聘 <hr@changfeng.example>", subject: "【长风出行】面试邀请", text: "您好，恭喜您通过简历筛选。请在下面的链接里选择方便的面试时间。\nhttps://pick.example/x" }),
    mail({ uid: 5, from: "长风出行招聘 <hr@changfeng.example>", subject: "【长风出行】简历筛选结果", text: "您好，您的简历已通过筛选，后续会有同事联系您。" }),
  ] });
  try {
    await box.connected();
    assert.deepEqual(lines(await box.watch.found()), ["interview ? 星河科技", "interview ? 长风出行"]);
  } finally { await box.close(); }
});

test("a refused code stops the mailbox until the user acts", async () => {
  const box = await mailbox({ mails: [invite(2)] });
  try {
    await box.connected();
    box.server.code = "another-code";
    const refused = await box.watch.check();
    assert.deepEqual(refused.mailboxes.map(({ problem, stopped }) => [problem, stopped]), [["rejected", true]]);
    const visits = box.server.visits;
    box.time.now += 3 * 3_600_000;
    await box.watch.checkDue();
    await box.watch.check();
    assert.equal(box.server.visits, visits);
    // The user may try the same code again, or give another one; what was found stays.
    assert.equal((await box.watch.check(refused.mailboxes[0]!.id)).mailboxes[0]!.stopped, true);
    assert.equal(box.server.visits, visits + 1);
    const result = await box.watch.connect({ ...ACCOUNT, address: "ME@qq.com", code: "another-code" });
    assert.ok(result.ok);
    const state = await box.watch.check();
    assert.deepEqual(state.mailboxes.map(({ id, problem, stopped }) => [id, problem, stopped]), [[refused.mailboxes[0]!.id, null, false]]);
    assert.equal((await box.watch.found()).length, 1);
  } finally { await box.close(); }
});

test("without a network the mailbox is tried again at the next turn", async () => {
  const box = await mailbox();
  try {
    await box.connected();
    const visits = box.server.visits;
    await box.watch.checkDue();
    assert.equal(box.server.visits, visits, "not due yet");
    box.server.answer = (command, _tag, socket) => { if (command === "(connect)") socket.destroy(); return null; };
    box.time.now += 21 * 60_000;
    await box.watch.checkDue();
    assert.deepEqual((await box.watch.state()).mailboxes.map(({ problem, stopped }) => [problem, stopped]), [["network", false]]);
    box.server.answer = undefined;
    box.server.mails.push(invite(9));
    box.time.now += 21 * 60_000;
    await box.watch.checkDue();
    assert.equal((await box.watch.state()).mailboxes[0]!.problem, null);
    assert.equal((await box.watch.found()).length, 1);
  } finally { await box.close(); }
});

test("disconnecting forgets the code and everything found", async () => {
  const box = await mailbox({ mails: [invite(2)] });
  try {
    const { mailboxes } = await box.connected();
    assert.match(JSON.stringify(box.saved.value), /abcdefghijklmnop/u);
    assert.equal(JSON.stringify([await box.watch.state(), await box.watch.found()]).includes(ACCOUNT.code), false);
    // A look is on its way: it must not bring anything back.
    box.server.mails.push(invite(3, { subject: "二", id: "<x>", text: INVITE.replace("30日（周三）", "31日") }));
    const looking = box.watch.check();
    assert.deepEqual((await box.watch.disconnect(mailboxes[0]!.id)).mailboxes, []);
    await looking;
    assert.equal(box.saved.value, undefined);
    assert.deepEqual(await box.watch.found(), []);
  } finally { await box.close(); }
});

test("says what is wrong with the fields before asking any server", async () => {
  const box = await mailbox();
  try {
    for (const [input, problem] of [
      [{ address: "me" }, "address"], [{ address: "me@outlook.com" }, "outlook"], [{ address: "me@hotmail.co.uk" }, "outlook"],
      [{ code: " " }, "code"], [{ code: "密码" }, "code"], [{ service: "other" }, "host"], [{ service: "other", host: "192.168.1.1" }, "host"],
      [{ service: "other", host: "nas.local" }, "host"], [{ service: "other", host: "mail.example.com:143" }, "host"], [{ service: "other", host: "localhost" }, "host"], [{ service: "other", host: "outlook.office365.com" }, "outlook"],
    ] as const) {
      assert.deepEqual(await box.watch.connect({ ...ACCOUNT, ...input }), { ok: false, problem, oddCode: false }, JSON.stringify(input));
    }
    assert.equal(box.server.visits, 0);
    // A code is 16 characters long; this looks like the password of the mailbox.
    assert.deepEqual(await box.watch.connect({ ...ACCOUNT, code: "Passw0rd!" }), { ok: false, problem: "rejected", oddCode: true });
    assert.deepEqual(await box.watch.connect({ ...ACCOUNT, code: "ponmlkjihgfedcba" }), { ok: false, problem: "rejected", oddCode: false });
    assert.equal(box.saved.value, undefined);
  } finally { await box.close(); }
});

test("news about what is saved already is not shown", async () => {
  const box = await mailbox();
  try {
    const { id } = await box.apply("长风出行", "产品经理", "rejected");
    await box.apply("北斗数据", "数据分析师", "offer");
    const talk = await box.apply("星河科技");
    await box.interview(talk.id, "2026-12-30T06:00:00.000Z");
    box.server.mails.push(
      invite(1),
      mail({ uid: 2, from: "长风出行招聘 <hr@changfeng.example>", subject: "应聘结果", text: "您好，感谢您投递长风出行的产品经理岗位。很遗憾，您未能通过本次筛选。" }),
      mail({ uid: 3, from: "北斗数据招聘 <hr@beidou.example>", subject: "录用通知", text: "恭喜您！我们决定录用您为北斗数据的数据分析师，这是您的录用通知。" }),
      mail({ uid: 4, from: "星河科技招聘 <hr@xinghe.example>", subject: "投递成功", text: "您好，您投递的星河科技后端开发工程师岗位，我们已收到您的简历。" }),
      mail({ uid: 5, from: "长风出行招聘 <hr@changfeng.example>", subject: "面试安排", text: "您好，邀请您参加长风出行产品经理岗位的面试，时间：12月29日 10:00。" }),
      mail({ uid: 6, from: "星河科技招聘 <hr@xinghe.example>", subject: "面试改期", text: "您好，您在星河科技的面试时间调整为 12月31日 10:00。" }),
    );
    await box.connected();
    // A company that comes back after a rejection is news; so is another time.
    assert.deepEqual(lines(await box.watch.found()).sort(), ["changed 星河科技 2026-12-31T02:00:00.000Z", "interview 长风出行 2026-12-29T02:00:00.000Z"]);
    assert.equal((await box.applications.getApplication(id)).status, "rejected");
    // The time passes, and with it the notice.
    box.time.now = Date.parse("2026-12-29T09:00:00Z");
    assert.deepEqual(lines(await box.watch.found()), ["changed 星河科技 2026-12-31T02:00:00.000Z"]);
  } finally { await box.close(); }
});

test("an invitation of a recruiting system is found although it can be unsubscribed from", async () => {
  const box = await mailbox();
  try {
    await box.apply("星河科技");
    const footer = "\n\n如不想再收到此类邮件，请点击取消订阅";
    box.server.mails.push(
      invite(1, { from: "Moka <no-reply@mokahr.example>", subject: "来自星河科技的通知", text: INVITE + footer, headers: ["List-Unsubscribe: <https://x.example>"] }),
      mail({ uid: 2, from: "招聘网 <job@site.example>", subject: "星河科技等公司正在招聘", text: `星河科技 后端开发工程师 岗位推荐${footer}`, headers: ["List-Unsubscribe: <https://x.example>"] }),
    );
    await box.connected();
    const found = await box.watch.found();
    assert.deepEqual(lines(found), ["interview 星河科技 2026-12-30T06:00:00.000Z"]);
    assert.doesNotMatch(await box.watch.text(found[0]!.id), /取消订阅/u);
  } finally { await box.close(); }
});

test("a long mail is cut down to what is new in it", async () => {
  const box = await mailbox({ mails: [
    invite(1, { subject: "Re: 面试邀请 - 星河科技", text: `${INVITE}\n\n\n发件人：我 <me@qq.com>\n发送时间：2026年12月20日 10:00\n收件人：星河科技招聘\n主题：询问\n\n${"此前的内容。\n".repeat(1_500)}` }),
  ] });
  try {
    await box.connected();
    const found = await box.watch.found();
    assert.deepEqual(lines(found), ["interview 星河科技 2026-12-30T06:00:00.000Z"]);
    assert.doesNotMatch(await box.watch.text(found[0]!.id), /此前的内容/u);
  } finally { await box.close(); }
});

test("pressed several times, the mailbox is looked into once", async () => {
  const box = await mailbox();
  try {
    const { mailboxes: [connected] } = await box.connected();
    const visits = box.server.visits;
    await Promise.all([box.watch.check(), box.watch.check(), box.watch.check()]);
    assert.equal(box.server.visits, visits + 1);
    await Promise.all([box.watch.check(connected!.id), box.watch.check(connected!.id)]);
    assert.equal(box.server.visits, visits + 2);
    await box.watch.check();
    assert.equal(box.server.visits, visits + 3);
  } finally { await box.close(); }
});

test("disconnecting in the middle of many mails keeps none of them", async () => {
  const box = await mailbox();
  try {
    const { mailboxes: [connected] } = await box.connected();
    box.server.mails.push(...Array.from({ length: 60 }, (_, index) => invite(index + 1, { id: `<n${index}>`, text: INVITE.replace("14:00", `1${index % 9}:${10 + index % 50}`) })));
    let disconnected: Promise<unknown> | undefined;
    // While the mails that were fetched are gone through.
    box.server.answer = (command) => {
      if (command === "LOGOUT") setTimeout(() => { disconnected ??= box.watch.disconnect(connected!.id); }, 1);
      return undefined;
    };
    await box.watch.check();
    await disconnected;
    assert.ok(disconnected);
    assert.deepEqual([box.saved.value, await box.watch.found(), box.notified], [undefined, [], []]);
  } finally { await box.close(); }
});

test("the list tells the address a mail came from, whatever the mail calls itself", async () => {
  const box = await mailbox({ mails: [
    mail({ uid: 1, from: "腾讯招聘 <hr@evil.example>", subject: "腾讯面试邀请", text: "您好，邀请您参加腾讯的面试，时间：12月30日 14:00。" }),
    mail({ uid: 2, from: "长风出行招聘 <hr@changfeng.example>", subject: "面试取消通知", text: "您好，原定的安排有变，请看附件。" }),
    mail({ uid: 3, from: "云帆科技招聘 <hr@yunfan.example>", subject: "面试时间变更", text: "您好，原定于12月28日 14:00的面试调整至12月30日 16:00。" }),
  ] });
  try {
    await box.connected();
    const found = (await box.watch.found()).sort((one, other) => one.sender.localeCompare(other.sender));
    // A cancellation that is not clear must not look like an invitation.
    assert.deepEqual(found.map(({ sender, kind, unclear }) => [sender, kind, unclear]),
      [["hr@changfeng.example", "canceled", true], ["hr@evil.example", "interview", false], ["hr@yunfan.example", "changed", false]]);
  } finally { await box.close(); }
});

test("a mail in one long line is shown with its beginning", async () => {
  const box = await mailbox({ mails: [invite(1, { subject: "面试邀请", text: `您好，请尽快登录系统选择面试时间。${"我们期待您的加入 ".repeat(1_000)}` })] });
  try {
    await box.connected();
    const text = await box.watch.text((await box.watch.found())[0]!.id);
    assert.match(text, /请尽快登录系统/u);
    assert.ok(text.length <= 6_000);
  } finally { await box.close(); }
});

test("a mailbox of a service this version does not know is still read", async () => {
  const box = await mailbox();
  try {
    await box.connected();
    (box.saved.value as { mailboxes: { service: string }[] }).mailboxes[0]!.service = "service-of-tomorrow";
    assert.deepEqual((await box.open().state()).mailboxes.map(({ service, host }) => [service, host]), [["other", "imap.qq.com"]]);
  } finally { await box.close(); }
});
