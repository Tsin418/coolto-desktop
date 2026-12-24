import assert from "node:assert/strict";
import test from "node:test";

import { readNotice } from "../src/inbox-signals/notice-reading.js";

/** A Thursday, 10:00 in Shanghai. */
const now = Date.parse("2026-12-24T02:00:00Z");
const read = (text: string) => readNotice(text, { now, deviceZone: "Asia/Shanghai" });

test("text messages, chats and mails are read without a model", () => {
  const sms = read("【星河科技】张同学您好，您投递的数据分析师岗位已通过初筛，现邀请您12月28日14:00参加视频面试，会议链接 https://meeting.example/abc 。回T退订");
  assert.deepEqual(sms, {
    names: { companyName: "星河科技", roleName: "数据分析师" }, about: { days: ["2026-12-28"] }, doubt: null,
    update: {
      change: "interview_invited", evidenceQuotes: ["现邀请您12月28日14:00参加视频面试"],
      interview: {
        startsAt: "2026-12-28T14:00", timeQuote: "现邀请您12月28日14:00参加视频面试",
        interviewType: "video", locationOrLink: "https://meeting.example/abc",
      },
    },
  });

  const chat = read("你好，周五下午3点来公司面试，地址：上海市浦东新区张江路100号3号楼，联系人李经理 13800000000");
  assert.equal(chat.update?.interview?.startsAt, "2026-12-25T15:00", "counted from today");
  assert.equal(chat.update?.interview?.interviewType, "onsite");
  assert.equal(chat.update?.interview?.locationOrLink, "上海市浦东新区张江路100号3号楼", "the address without the contact");

  const mail = read(["发件人：青岚科技招聘 <hr@qinglan.example>", "主题：面试邀请 - 算法工程师", "时间：2026年12月23日 18:20", "",
    "恭喜你通过简历筛选，现邀请你参加算法工程师岗位的第一轮技术面试。", "", "面试时间：12月29日 14:00-15:00",
    "会议链接：https://meeting.example/j/88", "面试官：李工", "", "收到请于12月26日18:00前回复确认。"].join("\n"));
  assert.deepEqual(mail.names, { companyName: "青岚科技", roleName: "算法工程师" });
  assert.deepEqual(mail.update?.deadline, {
    title: "确认是否参加面试", dueAt: "2026-12-26T18:00", timeQuote: "收到请于12月26日18:00前回复确认",
  });
  assert.deepEqual(mail.update?.interview, {
    startsAt: "2026-12-29T14:00", timeQuote: "面试时间：12月29日 14:00-15:00", interviewType: "technical",
    roundNumber: 1, durationMinutes: 60, locationOrLink: "https://meeting.example/j/88", interviewer: "李工",
  });

  const english = read(["From: Northwind Recruiting <jobs@northwind.example>", "Subject: Interview invitation",
    "Date: Wed, 23 Dec 2026 10:00:00 +0800", "", "Hi Alex,", "", "Thanks for applying for the Backend Engineer role at Northwind. "
    + "We'd like to invite you to a video interview on December 29, 2026 at 2:00 PM (Beijing time)."].join("\n"));
  assert.deepEqual(english.names, { companyName: "Northwind", roleName: "Backend Engineer" });
  assert.equal(english.update?.interview?.startsAt, "2026-12-29T14:00");
  assert.equal(english.update?.interview?.timezone, "Asia/Shanghai");
});

test("tests, group and AI interviews are told apart", () => {
  const type = (text: string) => read(text).update?.interview?.interviewType;
  assert.equal(type("【青岚科技】您应聘的测试工程师岗位笔试时间为12月27日 14:00-16:00，请登录 https://exam.example/1 参加。"), "assessment");
  assert.equal(type("【云海科技】您已通过笔试，现邀请您参加12月29日14:00的群面"), "group", "the test is over");
  assert.equal(type("【云海科技】邀请您12月29日14:00参加AI面试"), "ai");
  // Taken alone before a deadline: a task, not an appointment.
  for (const [text, title, dueAt] of [
    ["【牛客网】青岚网络邀请您参加在线笔试，请于12月27日20:00前完成", "完成笔试", "2026-12-27T20:00"],
    ["【北森测评】蓝鲸互动邀请您完成在线测评，截止时间：2026-12-26 23:59。", "完成测评", "2026-12-26T23:59"],
    ["【云海科技】请您在12月27日18:00前完成AI面试", "完成 AI 面试", "2026-12-27T18:00"],
  ] as const) {
    const { update } = read(text);
    assert.equal(update?.change, "screening", text);
    assert.deepEqual([update?.deadline?.title, update?.deadline?.dueAt], [title, dueAt]);
  }
  assert.deepEqual(read("【牛客网】青岚网络邀请您参加在线笔试，请于12月27日20:00前完成").names, { companyName: "青岚网络" },
    "the platform that sends the test is not the company");
});

test("only a job is taken for the role", () => {
  for (const kind of ["视频", "电话", "HR ", "技术", "第一轮", "现场", "下一轮"]) {
    assert.equal(read(`【星河科技】邀请您12月28日14:00参加${kind}面试`).names.roleName, undefined, kind);
  }
  assert.equal(read("【星河科技】邀请您12月28日14:00参加数据分析师的面试").names.roleName, "数据分析师");
  assert.equal(read("青木游戏的HR小王邀请你参加游戏客户端开发岗位的二面，1月6日14:00").names.roleName, "游戏客户端开发");
  for (const [open, close] of [["“", "”"], ["「", "」"], ["《", "》"]]) {
    assert.equal(read(`青禾生物邀请您参加${open}软件测试工程师${close}岗位的面试，时间：1月5日 10:30`).names.roleName,
      "软件测试工程师", open);
  }
});

test("results, changes and receipts are told apart", () => {
  const change = (text: string) => read(text).update?.change;
  assert.equal(change("【星河科技】感谢您应聘产品经理岗位，很遗憾您未能进入下一轮，您的简历将进入我司人才库。"), "rejected");
  assert.equal(change("Unfortunately, we have decided to move forward with other candidates."), "rejected");
  assert.equal(change("【星河科技】恭喜您！您已被录用为数据分析师，请于12月30日前回复offer邮件。"), "offer");
  assert.equal(change("由于面试官临时有事，原定的面试取消，后续时间另行通知，抱歉。"), "interview_canceled");
  assert.equal(change("张同学你好，你的面试改到周六上午10点，其他不变"), "interview_changed");
  assert.equal(change("我们已收到您投递的数据分析师简历，会在7个工作日内与您联系。"), "application_confirmed");
  assert.equal(change("你的简历已进入筛选阶段，请耐心等待"), "screening");
  assert.equal(change("如需取消或改期面试，请提前一天联系。面试时间：12月30日 15:00"), "interview_invited",
    "an offer to change the time changes nothing");
});

test("what can be read in two ways is left to the Agent", () => {
  for (const [text, doubt] of [
    ["您好，我是云海科技的HR，看了您的简历觉得挺合适，方便明天下午三点电话沟通吗？", "kind"],
    ["【BOSS直聘】您有一条新的面试邀请，请登录APP查看", "kind"],
    ["您好，下周二或周三下午您哪天方便？我们安排一次面试", "kind"],
    ["【星河科技】您的面试时间有调整，请留意后续通知", "kind"],
    ["【云海科技】您好，因您未按时参加面试，本次应聘流程已结束。", "kind"],
    ["【星河科技】名企内推通道开启，12月31日20:00直播带你拿offer，回T退订", "kind"],
    ["一面 12月28日14:00，二面 12月29日 10:00，请准时参加面试", "time"],
    ["您好，面试安排在12月28日2点，请准时", "time"],
    ["面试时间：2026年12月28日（周二）14:00", "time"],
    ["面试时间：12月28日14:00。".padEnd(6_100, "其他说明"), "length"],
  ] as const) {
    assert.deepEqual([read(text).update, read(text).doubt], [null, doubt], text.slice(0, 40));
  }
});

test("what is no appointment, or takes one back, is left to the Agent", () => {
  for (const text of [
    "张三，今天下午4点有空来面试吗",
    "宣讲会邀请：星河科技2027校园招聘宣讲会，12月28日19:00，清华大学主楼，现场可投递简历、安排面试",
    "【星河科技】您好，因系统故障，请忽略刚才发送的面试取消通知，面试照常进行。",
    "【星河科技】12月28日的面试请您带上作品集，另外入职体检安排在12月30日9:00。",
    "您好，您投递的岗位已关闭，简历已转至人才库",
  ]) assert.equal(read(text).update, null, text);
  assert.deepEqual(read("面试邀请\n公司：青岚网络\n职位：前端开发\n时间：2026-12-28 14:00\n地点：北京市朝阳区望京SOHO T1").names,
    { companyName: "青岚网络", roleName: "前端开发" });
  assert.deepEqual(read("【智联招聘】张三，星河科技有限公司邀请您参加面试，时间：12月29日 10:00").names, { companyName: "星河科技有限公司" });
});

test("an appointment line under the greeting is not the header of the mail", () => {
  const text = ["主题：【腾讯】后端开发工程师面试邀请", "发件人：hr@tencent.example.com", "", "陈晓岚，您好！",
    "您的简历已通过筛选，诚邀您参加第一轮视频面试。", "时间：2030年1月8日 15:00", "面试官：周老师"].join("\n");
  const reading = readNotice(text, { now: Date.parse("2030-01-02T10:00:00Z"), deviceZone: "Asia/Shanghai" });
  assert.equal(reading.update?.change, "interview_invited");
  assert.equal(reading.update?.change === "interview_invited" && reading.update.interview?.interviewType, "video");
  assert.equal(reading.about.roundNumber, 1);
});

test("the role of an offer is read from the words that say what somebody is hired as", () => {
  for (const [text, role] of [
    ["【星河科技】我们决定录用您为星河科技的平台开发工程师。", "平台开发工程师"],
    ["【星河科技】张同学，恭喜您被录用为 数据运营 岗位，请留意后续邮件。", "数据运营"],
    ["【星河科技】恭喜您被录用为XX岗位。", "XX"],
    ["【星河科技】拟录用您为基础架构部的后端开发工程师，欢迎加入。", "后端开发工程师"],
    ["【星河科技】恭喜您获得星河科技的 Offer！岗位：Java开发工程师，薪资：18K*14薪。", "Java开发工程师"],
    ["【星河科技】录用通知 岗位：插画师 薪资：每日300元", "插画师"],
    ["【星河科技】我们决定录用您为C++开发工程师，薪资20000元/月。", "C++开发工程师"],
    ["【星河科技】我们决定聘用您为高级UI/UX设计师。", "高级UI/UX设计师"],
    ["We are delighted to offer you the role of Marketing Associate. Welcome!", "Marketing Associate"],
    ["【星河科技】恭喜您被录用为我们的一员！", undefined],
  ]) {
    const found = read(text!);
    assert.deepEqual([found.update?.change, found.names.roleName], ["offer", role], text);
  }
  assert.equal(read("【星河科技】恭喜您被录用为正式员工。").names.roleName, undefined);
});

test("an invitation that only gives a street address is an interview on site", () => {
  const type = (place: string) => {
    const reading = read(`【星河科技】邀请您12月28日14:00参加面试。\n地点：${place}`);
    return reading.update?.change === "interview_invited" ? reading.update.interview?.interviewType : reading.doubt;
  };
  assert.equal(type("上海市浦东新区张江路100号3号楼"), "onsite");
  assert.equal(type("北京市朝阳区望京SOHO T1"), "onsite");
  assert.equal(type("腾讯会议 123 456 789"), "video");
});
