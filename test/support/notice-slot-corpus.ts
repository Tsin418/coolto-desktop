/**
 * Messages as employers write them, read on Friday 2026-12-25 13:30 in Shanghai. `fixed`: the time that
 * is settled. Otherwise nothing may be taken as settled: `times` are the ones to pick from, `window`
 * the spans to take an hour of, `link` the page to book on.
 */
export interface SlotCase {
  text: string;
  fixed?: string;
  times?: string[];
  window?: [string, string][];
  link?: string;
  due?: string;
}

export const SLOT_NOW = Date.parse("2026-12-25T05:30:00Z");

export const SLOT_CASES: SlotCase[] = [
  // Asking which time
  { text: "您好，我是北辰科技HR，周四下午2点到5点哪个时间方便面试？", window: [["2026-12-31T14:00", "2026-12-31T17:00"]] },
  { text: "北辰科技：12月28日14:00-18:00之间您哪个时间段方便来面试后端开发？", window: [["2026-12-28T14:00", "2026-12-28T18:00"]] },
  { text: "【北辰科技】您已进入面试环节，面试时间段 9:00-17:00，日期12月29日，请自行预约场次：https://a.example/b", link: "https://a.example/b" },
  { text: "北辰科技邀请您面试，可选时间：12月28日 10:00、12月29日 14:00、12月30日 16:00，请回复您方便的时间。",
    times: ["2026-12-28T10:00", "2026-12-29T14:00", "2026-12-30T16:00"] },
  { text: "北辰科技HR：明天下午两点到四点之间你有空吗？想约个电话面试", window: [["2026-12-26T14:00", "2026-12-26T16:00"]] },
  { text: "北辰科技：面试时间暂定12月28日下午，具体几点您看3点到5点哪个合适", window: [["2026-12-28T15:00", "2026-12-28T17:00"]] },
  { text: "北辰科技一面，12月28日下午2点到3点，线上，请问您方便吗？", times: ["2026-12-28T14:00"] },
  { text: "我们12月28日 13:30-17:30 都有面试官在，你什么时候过来都行。北辰科技招聘", window: [["2026-12-28T13:30", "2026-12-28T17:30"]] },
  { text: "北辰科技面试：12月28日上午10点或下午3点，您哪个时间方便？", times: ["2026-12-28T10:00", "2026-12-28T15:00"] },
  { text: "【云帆科技】复试可选场次：1）12月29日 10:00；2）12月29日 15:00；3）12月30日 11:00。请回复场次编号。",
    times: ["2026-12-29T10:00", "2026-12-29T15:00", "2026-12-30T11:00"] },
  { text: "云帆科技：请从以下时间中选一个参加面试\n12月28日 10:00\n12月28日 14:00\n12月29日 10:00",
    times: ["2026-12-28T10:00", "2026-12-28T14:00", "2026-12-29T10:00"] },
  { text: "王女士 10:02\n我们想约您面试，12月28日14:00或者12月29日16:00，您看哪个合适",
    times: ["2026-12-28T14:00", "2026-12-29T16:00"] },
  { text: "云帆科技通知：请点击链接预约面试时间 https://hr.yunfan.example/book?id=7 ，请于12月27日18:00前完成。",
    link: "https://hr.yunfan.example/book?id=7", due: "2026-12-27T18:00" },
  { text: "请于12月27日18:00前完成面试时间预约：https://a.example/b 北辰科技", link: "https://a.example/b", due: "2026-12-27T18:00" },
  { text: "远山网络邀请您参加面试，请自行选择面试场次：https://campus.yuanshan.example/s/88", link: "https://campus.yuanshan.example/s/88" },
  { text: "Northwind: please pick a slot for your interview on December 29, 9:00 AM - 5:00 PM: https://cal.example/x", link: "https://cal.example/x" },
  { text: "Hi, are you available on Tuesday, December 29 between 2 PM and 5 PM for an interview with Northwind?",
    window: [["2026-12-29T14:00", "2026-12-29T17:00"]] },
  { text: "Could you let me know which time works for you: Dec 28 at 10:00 AM, Dec 29 at 2:00 PM or Dec 30 at 4:00 PM? Northwind recruiting",
    times: ["2026-12-28T10:00", "2026-12-29T14:00", "2026-12-30T16:00"] },
  { text: "Please choose a time for your interview with Contoso: https://calendly.com/contoso/interview", link: "https://calendly.com/contoso/interview" },
  { text: "Book your interview slot here: https://cal.com/fabrikam/30min. Please book before December 28.",
    link: "https://cal.com/fabrikam/30min", due: "2026-12-28" },
  { text: "Select a time that suits you for the phone interview on Dec 29: 10:00 AM, 11:30 AM or 3:00 PM.",
    times: ["2026-12-29T10:00", "2026-12-29T11:30", "2026-12-29T15:00"] },
  { text: "What is your availability for an interview on Monday, December 28? We have any time between 10am and 4pm.",
    window: [["2026-12-28T10:00", "2026-12-28T16:00"]] },
  { text: "We can interview you on December 30 at 3:00 PM. Does that work for you? Contoso HR", times: ["2026-12-30T15:00"] },
  { text: "Interview slots available: Dec 28 9:30, Dec 28 13:30. Reply with the one you prefer.",
    times: ["2026-12-28T09:30", "2026-12-28T13:30"] },
  { text: "Are you free for a quick interview call tomorrow from 3pm to 6pm? - Sam, Fabrikam recruiting",
    window: [["2026-12-26T15:00", "2026-12-26T18:00"]] },
  { text: "Please schedule your technical interview using this link: https://app.greenhouse.example/availability/abc", link: "https://app.greenhouse.example/availability/abc" },
  // A long span that is not said to be a whole day on site
  { text: "北辰科技邀请您面试，时间：12月29日 9:00-17:00", window: [["2026-12-29T09:00", "2026-12-29T17:00"]] },
  { text: "Northwind interview: December 29, 9:00 AM - 5:00 PM", window: [["2026-12-29T09:00", "2026-12-29T17:00"]] },
  // Settled
  { text: "北辰科技笔试通知：笔试时间 12月27日 19:00-21:00，请准时参加。", fixed: "2026-12-27T19:00" },
  { text: "北辰科技现场面试安排：12月29日 9:00-17:00，全天，请携带简历，共三轮。", fixed: "2026-12-29T09:00" },
  { text: "北辰科技 面试邀请 时间：2026年12月28日 14:00-15:00 腾讯会议 123-456-789", fixed: "2026-12-28T14:00" },
  { text: "Northwind onsite interview day: December 29, 9:00 AM - 3:00 PM at 1 Harbour Road.", fixed: "2026-12-29T09:00" },
  { text: "【远山网络】您的二面安排在12月30日 15:00，视频面试。如需改期请自行选择其他时间：https://y.example/r", fixed: "2026-12-30T15:00" },
  { text: "Your interview with Contoso is confirmed for December 29 at 2:00 PM. If that no longer works, pick another slot: https://cal.example/x", fixed: "2026-12-29T14:00" },
  { text: "北辰科技 面试时间：12月28日 14:00，请预约好会议室并准时参加", fixed: "2026-12-28T14:00" },
  { text: "您已成功预约面试时间：12月28日 10:00，北辰科技。", fixed: "2026-12-28T10:00" },
  { text: "微光科技：面试定在12月28日10:00，请提前十分钟到场，有任何问题随时联系。", fixed: "2026-12-28T10:00" },
  { text: "Thanks for picking a slot. Your interview is booked: December 28, 11:00 AM. Fabrikam", fixed: "2026-12-28T11:00" },
  // Noise: nothing to pick, nothing to book
  { text: "周四下午2点到5点哪个时间方便一起打球？" },
  { text: "【云帆科技】宣讲会时间 12月28日 14:00-17:00，欢迎选择场次报名：https://a.example/talk" },
  { text: "您好，您的快递请在12月27日18:00前到驿站领取，预约上门：https://a.example/parcel" },
  { text: "Pick a slot for your car service on December 29: https://cal.example/car" },
  { text: "很遗憾，您未能进入面试环节，欢迎之后选择其他岗位投递：https://a.example/jobs 北辰科技" },
  { text: "【北辰科技】原定12月28日10:00的面试取消。" },
  { text: "限时优惠：面试课程可选时间 12月28日 10:00、12月29日 10:00，点击预约 https://a.example/course 回复TD退订" },
];
