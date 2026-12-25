import assert from "node:assert/strict";
import test from "node:test";

import { readNotice } from "../src/inbox-signals/notice-reading.js";

/** A Thursday, 10:00 in Shanghai. */
const now = Date.parse("2026-12-24T02:00:00Z");
const read = (text: string, language?: "en") => readNotice(text, { now, deviceZone: "Asia/Shanghai", ...language ? { language } : {} });
const change = (text: string) => read(text).update?.change;
const interview = (text: string) => read(text).update?.interview;

test("an offer that is still to come, or a warning about one, is no offer", () => {
  for (const text of [
    "本次招聘录用通知将于12月30日统一发放，请耐心等待。", "面试通过后将发送录用通知，请您耐心等待结果。",
    "请勿轻信任何以录用通知为名要求付款的短信。", "恭喜您获得星河科技暑期实习offer面试直通卡",
    "Congratulations, you passed the interview. We will send the offer letter next week.",
  ]) assert.equal(read(text).update, null, text);
  assert.equal(change("恭喜您被星河科技正式录用，我们将为您安排入职。"), "offer", "what comes later is the first day");
});

test("words that take a refusal or a cancellation back are not read as one", () => {
  for (const text of [
    "您好，您的面试不会取消，请按时参加", "面试没有取消，12月28日14:00正常进行",
    "Please do not reply. Your interview has not been cancelled.",
    "您好，很遗憾刚才没能联系上您，我们稍后会再次致电",
    "We were unable to reach you. Unfortunately our call did not go through; we will try again.",
  ]) assert.equal(read(text).update, null, text);
  assert.equal(change("很抱歉，您的简历没能通过筛选，感谢投递"), "rejected", "通过筛选 alone would be good news");
  assert.equal(change("【云海科技】面试时间：12月28日14:00。迟到15分钟视为自动取消面试"), "interview_invited", "a rule of the house");
  assert.equal(change("很遗憾地通知您，原定12月28日14:00的面试因故取消"), "interview_canceled");
});

test("only a new time is a change; '提前到场' is none", () => {
  for (const text of ["【云海科技】邀请您参加二面，时间12月30日14:00，请提前到达公司前台登记", "【云海科技】二面时间：12月30日14:00，请提前到场"]) {
    assert.equal(change(text), "interview_invited", text);
    assert.equal(interview(text)?.roundNumber, 2, text);
  }
  assert.equal(change("【星河科技】面试时间改成12月30日10:00"), "interview_changed");
  assert.equal(change("【星河科技】您的面试提前到12月26日10:00"), "interview_changed");
  assert.equal(read("面试12月30日14:00，形式改为线上").update, null, "how it is held changes, or the time too: not certain");
  assert.equal(read("二面改到12月29日10:00，三面时间待定").doubt, "round");
});

test("an interview that is over is no invitation", () => {
  for (const text of [
    "感谢您参加12月23日14:00的面试，结果将在一周内通知", "您12月23日14:00的面试反馈已提交",
    "【云海科技】您错过了今天14:00的面试", "面试通过，明天10点来公司谈薪资",
    "Thank you for interviewing with Northwind on December 22, 2026 at 2:00 PM. We will be in touch.",
    "候选人李四的面试已改到12月28日14:00，请面试官知悉", "我方便的时间：12月28日14:00，可以电话面试",
  ]) assert.equal(read(text).update, null, text);
  assert.equal(change("感谢您参加一面，邀请您12月29日14:00参加二面"), "interview_invited");
});

test("the place is where the interview is, not a map, a form or the rest of the sentence", () => {
  const place = (text: string) => interview(`面试时间：12月28日14:00，${text}`)?.locationOrLink;
  assert.equal(place("面试地址：上海市徐汇区漕溪北路88号；乘车路线见 https://map.example/1"), "上海市徐汇区漕溪北路88号");
  assert.equal(place("请先填写登记表 https://form.example/1"), undefined);
  assert.equal(place("地点：线上；会议链接：\nhttps://meeting.example/room/1\n公司官网：https://xinghe.example"), "https://meeting.example/room/1");
  assert.equal(place("地点为上海市徐汇区漕溪北路88号，预计时长45分钟"), "上海市徐汇区漕溪北路88号");
  assert.equal(place("地点另行通知"), undefined);
  assert.equal(interview("面试地点：上海市浦东新区张江路100号，面试时间：12月28日14:00，请携带身份证")?.locationOrLink, "上海市浦东新区张江路100号");
  assert.equal(interview("面试时间：12月28日14:00，预计时长45分钟，请提前15分钟到场")?.durationMinutes, 45);
});

test("the text a meeting app copies is read, also with its offset", () => {
  const text = ["张三 邀请您参加腾讯会议", "会议主题：星河科技数据分析师面试", "会议时间：2026/12/28 14:00-15:00 (GMT+08:00) 中国标准时间 - 北京",
    "", "点击链接入会，或添加至会议列表：", "https://meeting.tencent.com/dm/abc123", "", "#腾讯会议：123-456-789"].join("\n");
  assert.deepEqual({ ...interview(text), timeQuote: "" }, {
    startsAt: "2026-12-28T14:00", timeQuote: "", timezone: "Asia/Shanghai", timezoneQuote: "GMT+08:00", interviewType: "video",
    durationMinutes: 60, locationOrLink: "https://meeting.tencent.com/dm/abc123",
  });
  assert.equal(read("张三邀请您参加腾讯会议\n会议主题：面试\n时间：2026/12/28 14:00").names.companyName, undefined, "a person");
  const abroad = interview("面试时间：2026/12/28 14:00 (GMT+01:00)");
  assert.deepEqual([abroad?.startsAt, abroad?.timezone], ["2026-12-28T21:00", "Asia/Shanghai"], "exact, though it names no place");
});

test("the date under a formal letter is no second time", () => {
  const letter = "尊敬的张三：\n现诚邀您参加面试。\n面试时间：2026年12月28日14:00\n\n星河科技人力资源部\n2026年12月24日";
  assert.equal(interview(letter)?.startsAt, "2026-12-28T14:00");
});

test("what is due is told by the words around its time, in the language of the user", () => {
  const due = (text: string, language?: "en") => read(text, language).update?.deadline?.title;
  assert.equal(due("笔试时间：12月26日19:00，请在12月25日18:00前确认参加"), "确认是否参加笔试", "the test itself is later");
  assert.equal(due("【云海科技】一面时间12月28日14:00，请于12月26日18:00前回复确认"), "确认是否参加面试");
  assert.equal(due("Please complete the coding assessment by December 27, 2026 8:00 PM", "en"), "Complete the assessment");
});

test("somebody who is not hired is never told of an offer", () => {
  for (const text of [
    "【星河科技】您好，经评估暂不考虑录用您为后端开发工程师，祝您求职顺利。", "【星河科技】您好，我们无法录用您担任产品经理一职。",
    "【星河科技】您好，经综合考虑，您未被录用为产品经理。", "【星河科技】很遗憾，我们最终没有录用您为后端开发工程师。",
    "【星河科技】感谢您参加面试，但经过评估，公司不考虑录用。", "【星河科技】因名额已满，暂未录用您，已将您列入候补。",
  ]) assert.equal(change(text), "rejected", text);
  for (const text of [
    "【星河科技】您好，此岗位暂不录用应届生，您的简历已进入人才库。", "【星河科技】您的录用流程仍在审批，尚未正式录用，请耐心等待。",
    // Taken back: the user says what becomes of the application.
    "【星河科技】录用通知书\n因业务调整，我司决定撤回对您的录用，深表歉意。", "【星河科技】我们取消录用您为产品经理的决定。",
    "Subject: Your offer letter\n\nWe are sorry to tell you that we have to withdraw the offer.",
  ]) assert.equal(read(text).update, null, text);
});

test("the rules of the house in an offer or an invitation change nothing about it", () => {
  for (const text of [
    "【星河科技】我们决定录用您为数据分析师，逾期未回复视为放弃录用。", "【星河科技】录用通知书：录用您为数据分析师。未按时报到者，公司将取消录用。",
    "【星河科技】恭喜您被录用为数据分析师。背景调查发现信息不实的，公司有权撤销录用。", "【星河科技】我们没有录用其他候选人，决定录用您为数据分析师。",
    "We are pleased to offer you the role of Data Analyst. We reserve the right to withdraw this offer after a failed background check.",
  ]) assert.equal(change(text), "offer", text);
  for (const rule of ["未录用者恕不另行通知", "未被录用的同学不再另行通知", "3日内未通知者视为未录用"]) {
    assert.equal(change(`【星河科技】邀请您12月28日14:00参加视频面试，${rule}。`), "interview_invited", rule);
  }
});
