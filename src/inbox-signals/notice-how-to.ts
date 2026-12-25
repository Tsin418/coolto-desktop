/**
 * How to reschedule or to call off, which most invitations explain: "取消面试请提前一天告知",
 * "To reschedule, click here". It is no news, and taking it for some would cancel the interview.
 */
const ACT = "(?:改期|改约|延期|推迟|顺延|取消|(?:更改|修改|调整|变更)(?:面试)?时间)";
/** What may stand in front: a clause that names the interview by its day or time tells news. */
const AHEAD = "^(?:[您你]|如|若|需要?|想要?|要|申请|确认|接受|同意|拒绝|放弃|参加|自助|在线|临时|面试|预约|时间|或者?|及|和|与|[\\s、/|:：【】-])*";
const THING = "(?:了?(?:本次|此次|该)?(?:面试|预约|时间)|的话|或者?|及|和|与|[\\s、/|]|" + ACT + ")*";
const HOW_TO = new RegExp([
  `${AHEAD}${ACT}${THING}(?:请|须|需(?!要)|可(?!能))(?![^，,]*(?:查看|查收|新的?时间|另行|知悉|留意|等))[^，,]*(?:至少|最迟|务必|提前|尽早|及时|联系|联络|致电|来电|告知|通知|回复|点击|点此|登录|前往|访问|通过|拨打|进入|操作|填写)`,
  `${AHEAD}${ACT}${THING}(?:次数|上限|规则|政策|说明|流程|入口|链接|方式|按钮|功能|操作)`,
  `回复\\s*["“「]?[\\dA-Za-z]{1,2}["”」]?\\s*(?:即?可|为|[:：-])?\\s*${ACT}|${ACT}(?:面试|预约)?\\s*(?:请)?(?:回复|按|输入)\\s*["“「]?[\\dA-Za-z]{1,2}(?![\\dA-Za-z])`,
  `(?:可以?(?!能)|不能|不得|不予|不支持|无法|支持|点击|点此|自助|随时)(?:点击|点此|自助|在线|申请|随时|自行|再次?|免费)*${ACT}(?!\\s*(?:到|至|为|成|在|\\d))`,
  `(?:点击|点此|选择|按钮)[^，,]{0,12}${ACT}|可(?!能)[^，,]{0,12}(?:前|内)(?:\\d+\\s*(?:分钟|个?小时|天))?(?:自助|在线|申请|随时)*${ACT}|(?:我们?|我司)(?:才|也)?好(?:再)?${ACT}`,
  `${AHEAD}${ACT}[】」”"]*$`,
].join("|"), "u");
const ACT_EN = "(?:re-?schedule|cancel)";
const HOW_TO_EN = new RegExp([
  `^\\W*(?:or |and |if )?(?:(?:you )?(?:need|want|wish|would like) )?to ${ACT_EN}\\b`,
  `^\\W*(?:need|want) to (?:re-?schedule|cancel|make (?:a )?change)`,
  `\\b(?:click|tap|use|visit|log ?in|follow|reply|call|contact|e-?mail|notice|hours|days|link|button)\\b[^,]*\\bto (?:\\w+ or )?${ACT_EN}\\b`,
  `\\byou (?:can|may|could|must|cannot|can't|are able to|will be able to)\\b[^,]{0,30}\\b${ACT_EN}\\b`,
  `^\\W*${ACT_EN}(?:\\s*(?:or|and|/|&|\\|)\\s*${ACT_EN})?(?:\\s+(?:here|link|policy|(?:your |the |this )?(?:interview|booking|appointment|event)))?(?=\\W*(?:$|https?:|[|]))`,
  `\\b(?:can|may|could|must) (?:only )?be ${ACT_EN}`,
  "\\bmanage (?:your )?(?:booking|appointment|interview|event)\\b",
].join("|"), "iu");

/** `clause`: without a comma, in simplified characters. */
export function isHowTo(clause: string): boolean {
  return HOW_TO.test(clause.trim()) || HOW_TO_EN.test(clause.trim());
}

const CHANGING = /(?:如|若)[^，,]{0,8}(?:更换|更改|修改|改期|改约|调整|变更|取消)|\b(?:if you (?:need|want|wish|would like)|to)\b[^,]{0,20}\b(?:re-?schedule|cancel|change)\b/iu;

/** "若需更换场次请于12月28日前登录": the last moment to change something is no task. */
export function isLastDayToChange(text: string, index: number): boolean {
  return CHANGING.test(text.slice(0, index).split(/[。！!？?；;\n]|\.\s/u).at(-1)!);
}

/** The same text with spaces in those places, so that everything else stays where it was. */
export function blankHowTo(text: string): string {
  return text.split(/([，,。；;！!？?\n]|\.(?=\s|$))/u).map((item) => isHowTo(item) ? " ".repeat(item.length) : item).join("");
}
