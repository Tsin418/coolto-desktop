/** Words by which a time is left to the reader to pick: it is no appointment yet. */
const TIME = "(?:场次|时间段|时间|时段)";
const ASKS = new RegExp([
  "哪(?:一?个|一)?(?:时间段|时间|时段|场次|天)|哪个(?:更)?(?:方便|合适)|什么(?:时间段|时间|时候)[^，,。]{0,6}(?:方便|合适|可以|有空)",
  "几点(?:[您你])?(?:方便|合适)|[您你]看[^，,。]{0,14}(?:合适|方便|行|可以)|有空吗|方便吗|什么时候(?:过来|来)都(?:行|可以)",
  `自行(?:预约|选择|挑选)|请[^，,。]{0,12}(?:选择|预约|挑选|选定)[^，,。会]{0,8}${TIME}|(?:选择|预约|挑选)(?:面试|笔试)?场次`,
  `(?:场次|时间|时段)的?预约(?!成功|好)|可选(?:的)?${TIME}|(?:以下|下列)${TIME}|从中?(?:任)?选(?:一|1)个|任选(?:一|1)?个?${TIME}|[您你]方便的${TIME}`,
  "\\b(?:pick|choose|select|book|schedule|reserve|grab)\\b[^.,;\\n]{0,40}\\b(?:slot|time|session)s?\\b",
  "\\b(?:pick|choose|select|book|schedule)\\b[^.;\\n]{0,40}\\binterview\\b[^.;\\n]{0,30}\\b(?:link|here|below)\\b",
  "\\b(?:which|what) (?:time|slot|day|date|one)s?\\b|\\bworks? (?:best )?for you\\b|\\b(?:your|share) availability\\b",
  "\\bare you (?:available|free)\\b|\\bany ?time between\\b|\\b(?:available (?:slots|times)|slots available)\\b|\\byou(?:'d)? prefer\\b|\\bsuits you\\b",
].join("|"), "iu");
/** "您已成功预约面试时间" and "thanks for booking" tell of a choice that is made. */
const CHOSEN = /已(?:经)?(?:为[您你])?(?:成功)?(?:预约|选择|选定)|预约成功|\b(?:you(?:'ve| have)? (?:booked|picked|chosen|selected|scheduled)|is (?:booked|confirmed)|has been (?:booked|confirmed))\b/iu;
/** "如需改期请自行选择其他时间" leaves the named time as it is. */
const IF = /如(?!下|期|约|上|此)|若|倘|万一|改期|\b(?:if|should you|unless|in case|reschedul\w*)\b/iu;

/** `text`: the words of the message itself, simplified, without those on how to do something. */
export function asksToChoose(text: string): boolean {
  return text.split(/[，,。；;！!\n]|(?<=[？?])|\.(?=\s|$)/u).some((clause, index, all) =>
    ASKS.test(clause) && !CHOSEN.test(clause) && !IF.test(clause) && !IF.test(all[index - 1] ?? ""));
}

const WHOLE_DAY = /全天|现场|线下|到(?:公司|场)|\bon-?site\b|\bin[- ]person\b|\b(?:full|all)[- ]day\b|\binterview day\b|\bsuper ?day\b|\bassessment (?:day|cent)/iu;
const LONG_MINUTES = 180;

/** A talk does not take three hours; such a span is when it can be, unless the day is spent there. */
export function isOpenSpan(duration: number | null | undefined, text: string): boolean {
  return (duration ?? 0) >= LONG_MINUTES && !WHOLE_DAY.test(text);
}
