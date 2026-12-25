/** Words by which a time is left to the reader to pick: it is no appointment yet. */
const TIME = "(?:场次|时间段|时间|时段)";
const ASKS = new RegExp([
  "哪(?:一?个|一)?(?:时间段|时间|时段|场次|天)|哪个(?:更)?(?:方便|合适)|什么(?:时间段|时间|时候)[^，,。]{0,6}(?:方便|合适|可以|有空)",
  "几点(?:[您你])?(?:方便|合适)|[您你]看[^，,。]{0,14}(?:合适|方便|行|可以)|(?:有空|方便)[^，,。]{0,10}(?:吗|么|嘛)|\\d[^，,。]{0,8}(?:如何|怎么样|怎样)|哪(?:一?个|场|天)[^，,。]{0,6}(?:能来|可以|有空|行|ok)|什么时候(?:过来|来)都(?:行|可以)",
  `自行(?:预约|选择|挑选)|请[^，,。]{0,30}(?:选择|预约|挑选|选定|填写|登记)(?!的|了|成功|好|[^，,。]{0,6}(?:到岗|入职|毕业))[^，,。会]{0,8}${TIME}|(?:选择|预约|挑选)(?:面试|笔试)?场次`,
  `(?:预约|选择|挑选)(?:您的)?(?:面试|笔试|测评)${TIME}(?!\\s*(?:为|是|[:：])?\\s*\\d)|(?:选|挑)(?:一|1)?个?(?:合适|方便|具体|面试|笔试|[您你的]){0,4}${TIME}|选哪(?:场|个|天)|(?:选|挑)(?:一|1)个(?=\\s*(?:[:：]|$)|[^，,。]{0,4}(?:时间|时段|场次|告诉|回复|合适|方便|即可|就))|${TIME}(?:可选|任选)|可[选约]\\s*(?=[:：\\d周明后下])|请[^，,。]{0,30}预约(?:面试|笔试|测评)(?!成功)|[二两三四五六2-6]选(?:一|1)`,
  `重新(?:选择?|挑选|预约)|回复[^，,。]{0,4}(?:字母|数字|序号|编号|选项|场次)(?!\\s*["“「]?[\\dA-Z])|${TIME}[您你]定|[您你](?:来)?定(?:一|1)?个?${TIME}|先到先得`,
  "(?:可以|行|合适|有时间)(?:吗|么|嘛)|(?:可以|行|方便|合适)不(?:可以|行|方便|合适)?(?=\\s*[？?]?$)|请[您你]?(?:挑)?选(?:择|一下)?(?=\\s*(?:[:：]|$))",
  `(?:场次|时间|时段)的?预约(?!成功|好)|可选(?:的)?${TIME}|(?:以下|下列)${TIME}|从中?(?:任)?选(?:一|1)个|任选(?:一|1)?个?${TIME}|[您你]方便的${TIME}`,
  "\\b(?:pick|choose|select|book|schedule|reserve|grab)\\b[^.,;\\n]{0,40}\\b(?:slot|time|session)s?\\b",
  "\\b(?:pick|choose|select|book|schedule)\\b[^.;\\n]{0,40}\\binterview\\b[^.;\\n]{0,30}\\b(?:link|here|below)\\b",
  "\\b(?:which|what) (?:time|slot|day|date|one)s?\\b|(?<!\\bhope (?:this|that|it|the time) )\\bworks? (?:best |better )?for you\\b|\\bworks? (?:best|better)\\b|(?<!for )\\b(?:your|share) availability\\b",
  "\\b(?:book|schedule|sign up|pick|choose|select)\\b[^.;\\n]{0,12}\\b(?:here|via|using|through|at|on):? L\\b",
  "\\b(?:scheduling|booking|availability) (?:form|link|page|tool|calendar|portal|poll)\\b|\\b(?:times|slots) (?:left|open|remaining)\\b|\\bopen (?:times|slots)\\b|\\bfirst come\\b|\\bwhichever\\b|\\byour preference\\b",
  "\\bcould you (?:do|make)\\b(?! (?:sure|the|a|an|me)\\b)|\\b(?:can|could) we (?:do|meet|talk|speak)\\b|\\blet (?:me|us) know (?:which|when|what (?:time|day|date|works))\\b|\\bdo you prefer\\b",
  "\\bare you (?:available|free)\\b|\\bany ?time between\\b|\\b(?:available (?:slots|times)|slots available)\\b|\\byou(?:'d)? prefer\\b|\\bsuits? you\\b",
].join("|"), "iu");
/** "您已成功预约面试时间" and "thanks for booking" tell of a choice that is made. */
const CHOSEN = /已(?:经)?(?:为[您你])?(?:成功)?(?:预约|选择|选定|锁定|预留)|预约成功|[您你](?:选(?:择|定|中)?|约)了|(?:不用|无需|不必|不需要?)(?:再)?选|\bno need to\b|\b(?:you(?:'ve| have)? (?:booked|picked|chosen|selected|scheduled)|is (?:booked|confirmed)|has been (?:booked|confirmed))\b/iu;
/** "如需改期请自行选择其他时间" leaves the named time as it is. */
const IF = /如(?!下|期|约|上|此)|若|倘|万一|\b(?:if|should you|unless|in case|to (?:pick|choose|select|book|find) (?:another|a different))\b/iu;
/** "改期请自行选择其他时间", without saying "如需". */
const MOVING = /改期|\breschedul\w*/iu;

const AGREED = /(?:那就|就定|就约|定在|说定|敲定)[^，,。]*\d/u;
const agrees = (clause: string): boolean => AGREED.test(clause) && !/[？?吗或]|还是|\bor\b/iu.test(clause);
/** An address counts as one word: "请登录 https://… 预约面试时间". */
const ADDRESS = /https?:\/\/[^\s，。；、（）()【】《》"'<>]+/giu;

/** `text`: the words of the message itself, simplified, without those on how to do something. */
export function asksToChoose(text: string): boolean {
  const clauses = text.replace(ADDRESS, "L").split(/[，,。；;！!\n]|(?<=[？?])|\.(?=\s|$)/u);
  const asks = clauses.map((clause, index) => ASKS.test(clause) && !CHOSEN.test(clause) &&
    !IF.test(clause) && !MOVING.test(clause) && !IF.test(clauses[index - 1] ?? "")).lastIndexOf(true);
  // "哪个方便" … "好，那就周三上午10点" further down in the chat is the answer.
  return asks >= 0 && !clauses.slice(asks + 1).some(agrees);
}

/** A place for a test is booked, not only a moment within its days found. */
export function booksTest(text: string): boolean {
  return asksToChoose(text) && /(?:预约|选择|挑选)[^，,。]{0,6}(?:场次|笔试|考试|测评)|\b(?:book|schedule|choose|pick|select)\b[^.\n]{0,30}\b(?:slot|time|date)\b/iu.test(text.replace(ADDRESS, "L"));
}

/** The message says itself that the choice is made. */
export function isChosen(text: string): boolean {
  return text.split(/[，,。；;！!\n]|(?<=[？?])|\.(?=\s|$)/u).some((clause) => CHOSEN.test(clause) && !IF.test(clause) || agrees(clause));
}

const UNCONFIRMED = /暂定|初步(?:定|安排)|待[^，,。]{0,6}(?:定|确认|确定)|(?:时间|[尚还仍])[^，,。]{0,4}[未没](?:有)?(?:最终)?(?:确定|确认|定)|\b(?:tentative(?:ly)?|provisional(?:ly)?|TBC|TBD|to be confirmed|still need(?:s)? to (?:be )?confirm(?:ed)?|not (?:yet |been )*(?:confirmed|final(?:i[sz]ed)?)|aiming for|pencill?ed in)\b/iu;
/** "地点待定", "location TBC": the time stands. */
const OF_ELSE = /(?:地点|地址|链接|会议[号室]?|面试官|形式|房间)[^，,。待]{0,6}(?:待[^，,。]{0,6}(?:定|确认|确定|通知)|暂定|未定)|\b(?:location|place|address|link|room|interviewers?|format|panel)\b[^.,;]{0,12}\b(?:TBC|TBD|to be confirmed|tentative|not (?:yet )?(?:confirmed|final\w*))/giu;

/** "暂定12月29日14:00", "aiming for 2pm": a time is named, but not settled. */
export function isTentative(text: string): boolean {
  return text.split(/[，,。；;！!？?\n]|\.(?=\s|$)/u).some((clause) =>
    UNCONFIRMED.test(clause.replace(OF_ELSE, " ")) && !IF.test(clause));
}

const WHOLE_DAY = /全天|现场|线下|到(?:公司|场)|\bon-?site\b|\bin[- ]person\b|\b(?:full|all)[- ]day\b|\binterview day\b|\bsuper ?day\b|\bassessment (?:day|cent)|午餐|午饭|[两二三四五六2-6]\s*轮|\blunch\b/iu;
const LONG_MINUTES = 180;

/** A talk does not take three hours; such a span is when it can be, unless the day is spent there. */
export function isOpenSpan(duration: number | null | undefined, text: string): boolean {
  return (duration ?? 0) >= LONG_MINUTES && !WHOLE_DAY.test(text);
}
