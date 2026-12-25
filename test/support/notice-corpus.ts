/**
 * Messages as applicants copy them, made up for the tests. `want`: what the card must say —
 * a time (`YYYY-MM-DDTHH:mm`), `due <time>`, `due+est <time>` for a worked-out deadline,
 * `rejected`, or `no` when nothing may be taken from the words alone.
 */
// NOW is Thursday 2026-12-24 10:00 in Shanghai.
export const CORPUS: readonly [string, string, string][] = [
  // WeChat, one message with its header
  ["wx-clock", "张伟 10:02\n老陈，微光科技后端架构师的技术面约在12月28日（周一）下午2点，腾讯会议 888-222-333", "2026-12-28T14:00"],
  ["wx-yesterday", "王HR 昨天 21:15\n您好，邀请您12月29日 10:00 参加微光科技的视频面试", "2026-12-29T10:00"],
  ["wx-yesterday-tomorrow", "王HR 昨天 21:15\n你好，明天下午3点来公司面试", "2026-12-24T15:00"],
  ["wx-full-stamp", "2026-12-23 10:02:33 张伟\n明天下午2点视频面试，记得准时", "2026-12-24T14:00"],
  ["wx-hr-lisa", "HR-Lisa 下午 3:20\n面试时间定在12月30日 上午10点，线上进行", "2026-12-30T10:00"],
  ["wx-today-header", "小鹿 09:12\n今天下午4点电话面试，保持手机畅通", "2026-12-24T16:00"],
  ["wx-weekday-header", "陈经理 星期三 14:05\n那就下周一上午10点面试吧", "2026-12-28T10:00"],
  ["wx-date-header", "刘女士 12月22日 18:40\n明天上午11点视频面试", "2026-12-23T11:00"],
  ["wx-two", "张伟 10:02\n你好，我是星河科技的HR\n张伟 10:03\n12月28日下午2点来面试，就这么定了", "2026-12-28T14:00"],
  ["wx-three", "王HR 昨天 21:10\n在吗\n我 昨天 21:12\n在的\n王HR 昨天 21:15\n面试安排在12月28日14:00，视频面试", "2026-12-28T14:00"],
  ["wx-reply-later", "王HR 09:01\n面试定在12月28日14:00\n我 09:30\n好的收到", "2026-12-28T14:00"],
  ["wx-two-days-relative", "王HR 昨天 21:10\n明天下午3点面试\n李HR 09:05\n明天下午5点面试", "no"],
  ["wx-qq", "张伟 2026/12/23 10:02:11\n面试时间：12月28日 15:30", "2026-12-28T15:30"],
  ["wx-enterprise", "刘洋@星河科技 10:20\n您的一面安排在12月31日 16:00，飞书会议", "2026-12-31T16:00"],
  ["wx-name-ming", "张明 09:45\n周五下午2点面试，地点：上海市徐汇区漕溪路100号", "2026-12-25T14:00"],
  ["wx-header-only-time", "张伟 10:02\n你什么时候方便面试？", "no"],
  ["wx-schedule-list", "面试安排如下\n张伟 10:00\n李娜 10:30", "no"],
  // recruiting apps
  ["boss", "BOSS直聘 王女士 09:22\n您好，邀请您明天上午10点到公司面试，地址：北京市朝阳区望京街10号", "2026-12-25T10:00"],
  ["boss-two-times", "您好，面试时间周五10点或者周一14点，您选一个", "no"],
  ["liepin", "【猎聘】星河科技邀请您于12月28日14:30参加面试", "2026-12-28T14:30"],
  // text messages: deadlines counted from receipt
  ["sms-48h", "【牛客】云帆科技邀请您参加在线测评，请在收到短信后48小时内完成：https://exam.example/a", "due+est 2026-12-26T10:00"],
  ["sms-3days", "【北森测评】蓝鲸互动邀请您完成在线测评，请于3天内完成。", "due+est 2026-12-27T10:00"],
  ["sms-24h-cn", "【赛码】请您在二十四小时内完成笔试", "due+est 2026-12-25T10:00"],
  ["sms-valid", "【云帆科技】在线测评链接已发送，链接有效期48小时，请尽快作答", "due+est 2026-12-26T10:00"],
  ["sms-header-48h", "王HR 昨天 21:15\n请在收到后48小时内完成测评", "due+est 2026-12-25T21:15"],
  ["sms-tonight24", "【云帆科技】请于今晚24点前完成在线测评", "due 2026-12-25T00:00"],
  ["sms-friday", "【云帆科技】请在本周五前完成在线笔试", "due 2026-12-25"],
  ["sms-workdays", "【云帆科技】请在3个工作日内完成在线测评", "no"],
  ["sms-their-promise", "【云帆科技】您的简历正在筛选中，我们将在3天内回复您", "screening"],
  ["mail-48h", "发件人：云帆科技招聘 <hr@yunfan.example>\n主题：在线测评邀请\n时间：2026年12月23日 18:00\n\n请在收到邮件后48小时内完成测评。", "due+est 2026-12-25T18:00"],
  ["en-48h", "Hi, please complete the online assessment within 48 hours.", "due+est 2026-12-26T10:00"],
  // duration and interviewer
  ["extras", "【微光科技】技术面约在12月28日下午2点，腾讯会议 888-222-333，大概1小时，面试官是刘工", "2026-12-28T14:00"],
  ["extras-45", "【微光科技】12月28日14:00视频面试，约45分钟，面试官为陈经理。", "2026-12-28T14:00"],
  ["extras-half", "【微光科技】邀请您12月28日14:00电话面试，预计半小时", "2026-12-28T14:00"],
  ["extras-early", "【微光科技】12月28日14:00现场面试，请大约提前15分钟到场", "2026-12-28T14:00"],
  // mails
  ["mail-plain", "发件人：青岚科技招聘 <hr@q.example>\n主题：面试邀请\n时间：2026年12月23日 18:20\n\n邀请您参加面试。\n面试时间：12月29日 14:00-15:00", "2026-12-29T14:00"],
  ["mail-rejected", "【青岚科技】很遗憾，您未能通过本次面试。", "rejected"],
  // noise that must not become a time
  ["noise-no-time", "张伟 10:02\n面试通过后我们再约时间", "no"],
  ["noise-ask", "王HR 昨天 21:15\n明天下午有空来面试吗？", "no"],
  ["noise-two-real", "张伟 10:02\n一面12月28日14:00，笔试12月27日10:00", "no"],
  ["noise-range-days", "张伟 10:02\n面试时间12月28日或29日下午2点", "no"],
  ["noise-time-line", "面试时间\n12月28日 14:00", "2026-12-28T14:00"],
  ["noise-day-line", "视频面试安排\n周一 14:00", "2026-12-28T14:00"],
  ["noise-label-line", "邀请您参加面试，日期 12月28日\n签到 13:30\n开始 14:00", "no"],
  ["noise-promo", "【求职网】海量面试机会，今晚8点直播，回T退订", "no"],
  ["noise-vague", "王HR 10:02\n下周找个时间面试一下", "no"],
];
