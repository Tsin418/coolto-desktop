/** Written like real notices. `to`: the new time read; null: nothing may be saved from the words alone. */
export interface Sample {
  text: string;
  to: string | null;
  /** The old time the notice names: a day, a clock or both. */
  from?: string;
  /** Minutes a notice moves an interview by, without naming the new time. */
  shift?: number;
}

/** Sent and read on Thursday 2026-12-24, 10:00 in Shanghai. */
export const SAMPLES: readonly Sample[] = [
  // Old time first.
  { text: "【星河科技】您的面试时间有调整。原面试时间：12月28日 14:00，新的面试时间：12月29日 16:30，请准时参加。", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "【星河科技】原定于12月28日14:00的面试改为12月29日16:30，给您带来不便敬请谅解。", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "【星河科技】您12月28日14:00的面试改到12月29日16:30。", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "【星河科技】12月28日的面试时间由 14:00 改到 16:30，地点不变。", from: "2026-12-28 14:00", to: "2026-12-28T16:30" },
  { text: "【星河科技】面试时间由 14:00 改到 16:30，请知悉。", from: "14:00", to: null },
  { text: "你好，面试从周四下午两点调整到周五上午十点哈", from: "14:00", to: "2026-12-25T10:00" },
  { text: "【星河科技】原定12月28日的面试改到下午4点。", from: "2026-12-28", to: "2026-12-28T16:00" },
  { text: "【星河科技】原定12月28日14:00的面试推迟到12月30日10:00。", from: "2026-12-28 14:00", to: "2026-12-30T10:00" },
  { text: "【星河科技】原定12月29日14:00的二面提前到12月28日10:00，请确认。", from: "2026-12-29 14:00", to: "2026-12-28T10:00" },
  { text: "面试改期通知\n公司：星河科技\n原时间：12月28日（周一）14:00\n现时间：12月29日（周二）16:30", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "【星河科技】面试官临时出差，之前约定的时间12月28日14:00需要调整，现改为12月29日16:30。", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "【星河科技】您的面试由12月28日14:00调整至12月29日16:30，会议链接 https://meeting.example/a 。", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  // New time first.
  { text: "【星河科技】您的面试改为12月29日16:30（原12月28日14:00）。", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "【星河科技】面试推迟到12月29日 16:30（原定时间：12月28日 14:00）", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "【星河科技】面试提前到12月28日10:00，原定时间为12月28日14:00。", from: "2026-12-28 14:00", to: "2026-12-28T10:00" },
  { text: "【星河科技】新的面试时间：12月29日16:30\n原面试时间：12月28日14:00", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "【星河科技】面试改到12月29日16:30，原定的14:00取消不了请忽略。", to: null },
  { text: "【星河科技】面试时间调整为：下周三下午3点，原定时间：12月28日下午2点。", from: "2026-12-28 14:00", to: "2026-12-30T15:00" },
  // Traditional Chinese.
  { text: "【星河科技】您好，原定於12月28日14:00的面試改為12月29日16:30，敬請留意。", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "面試時間更改通知：原面試時間：12月28日下午2點；新面試時間：12月29日下午4點半。（星河科技）", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "星河科技：你的面試由週一下午兩點延後至週二上午十點。", from: "2026-12-28 14:00", to: "2026-12-29T10:00" },
  // English.
  { text: "Your interview originally scheduled for Dec 28 2pm has been moved to Dec 29 4:30pm. Northwind Recruiting", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "Hi Alex, your interview has been rescheduled from December 28 at 2:00 PM to December 29 at 4:30 PM. Northwind", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "Your interview on Monday, December 28 at 2pm has been rescheduled to Tuesday, December 29 at 4:30pm.", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "We have moved your interview to Dec 29 at 4:30 PM (previously Dec 28 at 2:00 PM).", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "Interview rescheduled\nPrevious time: 28 December 2026, 14:00\nNew time: 29 December 2026, 16:30", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "Your interview on 28 December has been moved from 2pm to 4:30pm.", from: "2026-12-28 14:00", to: "2026-12-28T16:30" },
  { text: "The interview will now be on Dec 29 at 10am instead of Dec 28 at 2pm.", from: "2026-12-28 14:00", to: "2026-12-29T10:00" },
  // Only an amount.
  { text: "【星河科技】面试官会议延时，您的面试推迟一小时，请谅解。", shift: 60, to: null },
  { text: "【星河科技】您的面试顺延一天，时间点不变。", shift: 1440, to: null },
  { text: "【星河科技】明天的面试提前30分钟开始。", from: "2026-12-25", shift: -30, to: null },
  { text: "Sorry, your interview has been pushed back by one hour.", shift: 60, to: null },
  { text: "【星河科技】原定12月28日14:00的面试推迟一小时。", from: "2026-12-28 14:00", shift: 60, to: "2026-12-28T15:00" },
  // Noise around one invitation or one move.
  { text: "【星河科技】邀请您12月28日14:00参加视频面试，请提前10分钟进入会议室。", to: "2026-12-28T14:00" },
  { text: "【星河科技】原面试时间：12月28日14:00，新面试时间：12月29日16:30。咨询电话 021-12345678（工作日 9:00-18:00）。", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "发件人：星河科技招聘 <hr@xinghe.example>\n主题：面试时间调整\n时间：2026年12月23日 18:20\n\n原面试时间：12月28日14:00\n新面试时间：12月29日16:30\n\n星河科技\n2026年12月23日", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "【星河科技】原定12月31日16:00的面试改到1月4日上午10点。", from: "2026-12-31 16:00", to: "2027-01-04T10:00" },
  { text: "Your interview has been moved from December 28 at 9:00 AM to December 29 at 9:00 AM (London time).", from: "2026-12-28 09:00", to: "2026-12-29T09:00" },
  { text: "【星河科技】原定于12月28日14:00的面试改为12月29日16:30，请于12月26日18:00前回复确认。", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "Your interview originally scheduled for Dec 28 2pm has been moved to Dec 29 4:30pm. Please confirm by Dec 26 at 6pm. Northwind", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  { text: "【星河科技】原定12月28日14:00-15:00的面试改到12月29日16:30-17:30。", from: "2026-12-28 14:00", to: "2026-12-29T16:30" },
  // Not certain: nothing is saved from these.
  { text: "【星河科技】原定于12月28日14:00的面试需要改期，新时间另行通知。", to: null },
  { text: "【星河科技】您12月28日14:00的面试要推迟了，具体时间稍后再约。", to: null },
  { text: "【星河科技】原定12月28日14:00的面试改到次日16:30。", to: null },
  { text: "【星河科技】原定下午两点的面试改到4点。", to: null },
  { text: "【星河科技】面试时间调整：12月28日14:00、12月29日16:30。", to: null },
  { text: "【星河科技】原定12月28日14:00的面试改到下周，时间下午3点。", to: null },
  { text: "【星河科技】一面改到12月29日10:00，二面改到12月30日14:00。", to: null },
  { text: "【星河科技】原笔试时间12月28日14:00，面试时间12月29日16:30，均改到线上。", to: null },
  { text: "【星河科技】原定12月28日14:00的面试改到12月29日16:30或12月30日10:00，请回复。", to: null },
  { text: "【星河科技】原面试时间：12月28日14:00，新面试时间：12月29日16:30，请于16:00到前台报到。", to: null },
  { text: "【星河科技】如需改期，原定12月28日14:00可改为12月29日16:30，是否可以？", to: null },
];
