import type { InterviewType } from "../tracker/child-types.js";
import { blankHowTo } from "./notice-how-to.js";
import { simplified } from "./simplified-text.js";

/** What a notice says, told from fixed phrases. Null when nothing, or more than one thing, fits. */
export type NoticeKind =
  | "rejected" | "offer" | "canceled" | "changed" | "invited" | "assessment" | "confirmed" | "screening";

/** "如需改期请联系我们" is an offer of help, no news; "周五下午有空来面试吗" is no appointment yet. */
const CONDITION = /[吗嘛么]$|有空|方便(?:的|时|吗|面试|参加|过来)|哪天|什么时候|\bare you (?:available|free)\b|如果|如需|如有|如您|如无|如未|如不|如遇|如因|如面试|(?:如|若)(?:推迟|改期|延期|提前|取消)|假如|倘若|若您?|万一|否则|是否|\b(?:if|should (?:you|your|we|it|th(?:e|is|at))|in (?:case|the event)|unless|whether)\b/iu;
/** Events an applicant can visit; "现场面试" in their text is no invitation of the user. */
const EVENT = /宣讲会|双选会|招聘会|直播|开放日|\b(?:career fair|info(?:rmation)? session|webinar|open day)\b/iu;
/** Takes back something said before, which nobody can tell from this text alone. */
const TAKEN_BACK = new RegExp([
  "照常|误发|发错|更正|作废|忽略(?!.{0,2}[本此该])|(?:不会|不用|没有?|未|并非)(?:被)?取消",
  "\\b(?:disregard|ignore)\\b|\\b(?:not|never|n't)\\s+(?:\\w+\\s+){0,2}cancel",
].join("|"), "iu");
/** Told to the people who hold the interviews: "候选人李四的面试已改到…". The user is addressed otherwise. */
const NOT_THE_USER = /面试官(?:请)?知悉|安排(?:一下)?候选人|(?<!的)候选人\p{Script=Han}{2,3}的?(?:面试|笔试)/u;
/** What is over already: "您已通过笔试" invites to no test, "感谢您参加昨天的面试" to no interview. */
const PAST = new RegExp([
  "已(?:经)?(?:通过|完成|结束)|通过了|(?:面试|笔试|测评|初试|复试|[一二三四终群初]面)通过(?!后|者|的)|顺利通过|恭喜您?通过|感谢[您你]?(?:的)?(?:参加|出席|前来)|错过|缺席|未(?:能)?(?:到场|出席|按时参加)|反馈(?:已|结果)|表现",
  "\\b(?:have|has) (?:passed|completed)\\b|\\bthank(?:s| you) for (?:interviewing|attending|meeting|speaking|joining|coming)\\b",
].join("|"), "iu");

const INTERVIEW = /面试(?!官)|初试|复试|面谈|(?:技术|业务|主管|部门|交叉|HR)面(?![试广对向板积议])|[一二三四终群初]面(?!试|之|积|议|向|对|板|包|部|料)|\binterview(?:s|ing)?\b/iu;
const TEST = /笔试|测评|机考|在线(?:考试|编程|测试)|\b(?:online|coding|skills?) (?:assessment|test|challenge)\b|\bassessment\b/iu;
export const AI_INTERVIEW = /AI\s*(?:视频)?(?:面试|初面|面)|智能面试|\bAI(?:-based)? interview\b/iu;
const REJECTED = new RegExp([
  "遗憾.{0,40}(?:[未没无]|不[能再予合匹符]|差距|[招已]满|停止|关闭|其他(?:候选|人选))|[未没]能(?:够)?(?:进入|通过|入选)|(?:未|没有|没)通过(?:本次|此次|我司|我们的|简历|初|面试|笔试|测评|筛选|评估|审核|，|$)|(?:经历|背景|岗位|职位|需求|要求).{0,12}(?:暂不|不太?)(?:匹配|合适|符合)|不予录用",
  "\\bunfortunately\\b.{0,120}\\b(?:not|unable|cannot|other candidates|closed|filled)\\b|\\bregret to inform\\b|\\bnot (?:be )?(?:mov(?:e|ing)|proceed(?:ing)?) (?:forward|ahead|with)\\b|\\bdecided (?:not to|to (?:move|go) (?:forward|ahead) with other)\\b|\\b(?:with|pursue|selected|chosen) other candidates\\b",
  "\\b(?:your application\\b.{0,60}|you (?:have |were )?(?:not )?(?:been )?)(?:unsuccessful|not (?:been )?successful)\\b",
  "\\b(?:won['’]t|will not|not) be (?:moving forward|proceeding|progressing (?:with )?your|taking your application (?:any )?(?:further|forward))\\b|\\bwon['’]t (?:move forward|proceed|progress)\\b",
  "\\b(?:unable|not (?:be )?(?:able|in a position)) to offer you (?:the|this|a) (?:position|role|job)\\b|\\b(?:position|role|vacancy) has (?:now |already )?been filled\\b",
].join("|"), "iu");
/** "暂不考虑录用您", but not "未录用者不另行通知", a rule for everybody. */
const NOT_HIRED = /(?<!视为|视作|即|即为|表示|代表)(?:未|没有?|无法|不能|不予|不会|不再|不拟|暂不|不考虑|难以)(?:能够?|被|予以?|以|获得?|得到|考虑|打算|继续|最终|正式|再|给予|我司|我们|公司|对[您你])*(?:录用|录取|聘用)(?=[您你为了，,。！!；;\s]|担任|$)/u;
/** "Please assume it was unsuccessful", "open until the position has been filled": what holds later, or for some. */
const NOT_YET = /\b(?:assum\w+|presum\w+|consider(?:ed)?|treat(?:ed)?|deem(?:ed)?|take it that|may|might|could|would|only)\b[^,;]{0,80}\b(?:unsuccessful|not (?:been )?successful)\b|\b(?:until|once|when(?:ever)?|as soon as|after|before|by the time|in cases? where)\b[^,;]{0,60}\bhas (?:now |already )?been filled\b/iu;
/** Nothing is decided yet. */
const UNDECIDED = /[尚还仍](?:未|没)/u;
/** "很遗憾没能联系上您" is about a call. */
const MISSED_CALL = /联系[不]?[上到]|接通|致电|回电|打电话|\b(?:reach you|call|voicemail)\b/iu;
const OFFER = new RegExp([
  "录用通知|录用意向|录取通知|决定[录聘]用|正式录用|(?<!未|没|没有|不)被(?:我司|我们|公司)?(?:录用|录取)|录用为|[录聘]用[您你](?:为|担任)|恭喜[您你]?录用|恭喜[您你].{0,10}获得.{0,8}offer|(?:发放|发出|发送).{0,10}(?:offer|录用)",
  "\\b(?:pleased|delighted|happy|excited|thrilled) to (?:offer you|extend)\\b|\\boffer letter\\b",
].join("|"), "iu");
/** An offer that is still to come, or a warning about offers. */
const NO_OFFER_YET = /将|会在|会于|预计|统一|陆续|之后|过后|[请切]?勿|谨防|警惕|不要|审批|流程|直通|\b(?:will|once|after|before|pending|upon|next (?:week|month))\b/iu;
/** An offer that is taken back: what becomes of the application is for the user to say. */
const WITHDRAWN = new RegExp([
  "(?:取消|撤销|撤回|收回|终止).{0,16}(?:录用|录取|聘用|offer)|(?:录用|录取|聘用|offer).{0,24}(?:取消|撤销|撤回|收回)",
  "\\b(?:withdraw(?:ing)?|rescind(?:ed|ing)?|revok(?:e|ed|ing))\\b.{0,40}\\boffer\\b|\\boffer\\b.{0,40}\\b(?:withdrawn|rescinded|revoked)\\b",
].join("|"), "iu");
/** "逾期将取消录用" is a rule of the house. */
const WITHDRAW_RULE = /有权|保留|可能|可以|视为|自动|资格|逾期|过期|超时|未(?:按|在|能|及时|回复|确认|提供|通过|如实)|不实|虚假|造假|情形|\b(?:may|reserve|right|expire\w*)\b/iu;
const CANCELED = new RegExp([
  "(?:面试|笔试|测评|初试|复试|[一二三四终群]面).{0,16}取消|取消.{0,16}(?:面试|笔试|测评|初试|复试|[一二三四终群]面)",
  "\\b(?:interview|event|meeting|appointment|booking)\\b.{0,60}\\bcancell?ed\\b|\\bcancel(?:l?ed|ling)?\\b.{0,40}\\binterview\\b",
].join("|"), "iu");
/** "迟到视为取消面试" is a rule of the house. */
const CANCEL_RULE = /视为|过时|过期|超时|自动取消|资格|迟到|逾期|缺席|缺考|作弊|\b(?:late|no-show|automatically)\b/iu;
const TIME_AHEAD = "(?:了)?\\s*[:：]?\\s*[（(]?(?:\\d(?!\\d*\\s*(?:号?楼|层|室|栋|座|分钟|个?小时))|[今明]|大?后天|次日|翌日|第二天|隔天|[本这下]*个?(?:周|星期|礼拜)[一二三四五六日天末]|上午|下午|中午|晚上|早上|[一二三四五六七八九十]+\\s*[月日号点])";
/** A new time. "提前到场" and "形式改为线上" name none. */
const CHANGED = new RegExp([
  `(?:改|更改|修改|调整|变更|调|挪|推|提前|推迟|延期|延后|顺延)(?:为|到|至|成|在)${TIME_AHEAD}`,
  "(?<![不无勿]|不[可能得予再会]|无法)(?:改期|改约|推迟|延期|延后|顺延)",
  "\\bre-?schedul(?:e|ed|ing)\\b|\\bpostponed\\b|\\bmoved (?:to|from|back|up|earlier|later)\\b|\\bpushed back\\b|\\bbrought forward\\b",
].join("|"), "iu");
/** Something else about an interview is new, which the saved one would not show. */
const CHANGED_OTHERWISE = /(?:改(?:为|到|至|成|在)|(?:调整|变更)(?:为|到|至))(?!\s*\d+\s*(?:分钟|个?小时))/u;
const CONFIRMED = new RegExp([
  "(?:已|成功)(?:经|成功)?(?:收到|接收|投递)|投递成功|感谢您?(?:的)?(?:投递|应聘|申请)",
  "\\b(?:received your application|thank(?:s| you) for (?:applying|your application)|application (?:has been |was )?(?:received|submitted))\\b",
].join("|"), "iu");
const SCREENING = /(?:简历|材料|申请).{0,8}(?:正在|进入|已进入|处于).{0,6}(?:筛选|评估|审核)|(?<![未没不]|[未没不]能)通过.{0,6}(?:简历)?(?:初筛|筛选|评估)|\bunder review\b|\breviewing your application\b/iu;

/** "…，如有疑问请联系HR" behind the news makes no condition of it, and "如需改期" there no change. */
const HELP = /[，,]\s*(?:如|若)(?:果)?[您你]?[^，,]{0,24}(?:问题|疑问|疑义|不便|改期|改约|取消|调整|变动|冲突|帮助|咨询|特殊情况|不能|无法)[^，,]*[，,]?[^，,]*(?:联系|联络|致电|来电|咨询|回复|告知|沟通|拨打|点击|登录|访问|前往|操作|办理)[^，,]*$/u;
/** "…取消，后续如有安排再联系您": the news stands; only what may come later is open. */
const LATER_WORD = /[，,]\s*(?:后续|之后|届时)?(?:如|若)(?:果)?有[^，,]{0,12}(?:安排|进展|消息|机会)[^，,]*(?:联系|通知|告知)[^，,]*$/u;
/** "取消线上形式" or "取消…时间不变" drops a way of holding it, not the interview. */
const STILL_ON = /取消(?:了)?(?:原定的?)?(?:线上|线下|视频|现场|电话)(?:面试)?的?(?:形式|方式|环节)|时间(?:保持|仍然?)?不变/u;
/** "另一位候选人的面试取消了，您的面试仍在…", "the parking is cancelled, the interview is unchanged": something else is off. */
const TAKES_PLACE = new RegExp([
  "(?:面试|笔试|测评|初试|复试|[一二三四终群]面)[^，,。；;\\n]{0,8}(?:(?:仍|依然|依旧|还是)(?![^，,。；;\\n]{0,6}取消)|(?<!不再|无法|不能|未能|难以|没法|不会)(?:照常|照旧|如期)|不变|不受影响|不取消)",
  "\\b(?:interview|assessment)\\b[^.,;\\n]{0,24}\\b(?:still (?:on|stands?|happening|taking place|going ahead)|unchanged|unaffected|not affected)\\b",
].join("|"), "iu");
/** "…，请回复是否参加": the time stands, only the answer is open. "是否方便" asks about the time itself. */
const RSVP = /[，,]\s*(?:请|烦请|麻烦|收到后?请?|需)(?![^，,]*(?:时间|方便))[^，,]{0,80}(?:回复|告知|确认|反馈)[^，,]{0,8}是否(?:能够?|可以|会)?(?:按时|准时|如期)?(?:参加|出席|到场|参与)[^，,]*$/u;
/** "请在12月27日前确认，否则视为放弃" makes no condition of what was said before it. */
const OTHERWISE = /[，,]\s*否则[^，,]*$/u;
/** `plain`: in simplified characters, to match; `text` is as written, to quote. */
export interface NoticeSentence { text: string; plain: string; condition: boolean; past: boolean }

/** The sentences of a notice; a comma stays inside its sentence. */
export function noticeSentences(text: string): NoticeSentence[] {
  return text.split(/[。！？!?；;\n]+|\.(?=\s)/u).map((item) => item.trim()).filter(Boolean)
    .map((item) => {
      const whole = simplified(item).replace(OTHERWISE, "").replace(HELP, "").replace(LATER_WORD, "").replace(RSVP, "");
      const plain = blankHowTo(whole);
      return { text: item, plain, condition: CONDITION.test(whole), past: PAST.test(plain) };
    });
}

/** `timed`: the notice names a time for something that takes place; `moved`: an old and a new one. */
export function noticeKind(sentences: readonly NoticeSentence[], timed: boolean, moved = false): NoticeKind | null {
  const facts = sentences.filter((item) => !item.condition).map((item) => item.plain);
  const says = (pattern: RegExp): boolean => facts.some((item) => pattern.test(item));
  if (says(EVENT) || says(TAKEN_BACK) || says(NOT_THE_USER) || facts.some(withdraws)) return null;
  // "笔试已通过，邀请您参加面试": only what lies ahead tells which of the two it is.
  const ahead = sentences.filter((item) => !item.condition).flatMap((item) =>
    item.plain.split(/[，,]/u)).filter((item) => !PAST.test(item)).join("\n");
  // "抱歉，周二面试官没有时间" invites to nothing, but an interviewer beside an old and a new time does tell.
  const [interview, test] = [INTERVIEW.test(ahead) || moved && /面试官[^，,\n]{0,8}(?:出差|有事|请假|冲突|没|行程|临时|会议|时间)/u.test(ahead), TEST.test(ahead)];
  const answers = ([["rejected", refuses], ["offer", offers], ["canceled", cancels]] as const)
    .filter(([, tells]) => facts.some(tells)).map(([kind]) => kind);
  if (answers.length > 1) return null;
  if (answers[0] === "canceled") {
    if (moved) return "changed";
    // Another event is off, or "邀请您参加面试，原定的笔试取消": the interview takes place.
    if (!interview && !test || says(TAKES_PLACE)) return null;
    return timed && says(CHANGED) || interview && test ? null : "canceled";
  }
  if (answers[0]) return timed ? null : answers[0];
  if (interview || test) {
    if (interview && test) return null;
    if (says(CHANGED)) return timed ? "changed" : null;
    if (says(CHANGED_OTHERWISE)) return null;
    // An AI interview is taken like a test: alone, before a deadline.
    return timed ? "invited" : test || AI_INTERVIEW.test(ahead) ? "assessment" : says(SCREENING) ? "screening" : null;
  }
  if (timed) return null;
  if (says(SCREENING)) return "screening";
  return says(CONFIRMED) ? "confirmed" : null;
}

const clauses = (sentence: string): string[] => sentence.split(/[，,]/u);

function refuses(sentence: string): boolean {
  return NOT_HIRED.test(sentence) && !UNDECIDED.test(sentence) || REJECTED.test(sentence) && !MISSED_CALL.test(sentence) && !NOT_YET.test(sentence);
}

function withdraws(sentence: string): boolean {
  return WITHDRAWN.test(sentence) && !WITHDRAW_RULE.test(sentence);
}

function offers(sentence: string): boolean {
  return OFFER.test(sentence) && !NOT_HIRED.test(sentence) && (!NO_OFFER_YET.test(sentence) ||
    clauses(sentence).some((item) => OFFER.test(item) && !NO_OFFER_YET.test(item)));
}

/** "18:00前未回复，面试取消" is a rule as well, unless it says that it has happened. */
const UNANSWERED = /(?:未|没有?|不)(?:及时|按时|能)?(?:回复|确认|操作|登录|完成|参加)/u;

/** Whether a sentence says that an interview or a test is off. */
export function cancels(sentence: string): boolean {
  return !STILL_ON.test(sentence) && !(UNANSWERED.test(sentence) && !/已(?:经|被|自动)*取消/u.test(sentence)) && CANCELED.test(clauses(sentence).filter((item) => !CANCEL_RULE.test(item)).join("，"));
}

const TYPES: readonly [InterviewType, RegExp][] = [
  ["assessment", TEST],
  ["ai", AI_INTERVIEW],
  ["group", /群面|群体面试|小组面试|无领导小组|集体面试|\bgroup (?:interview|discussion)\b/iu],
  ["case", /案例面试|\bcase interview\b/iu],
  ["hr", /HR\s*面|人力(?:资源)?面试|\bHR interview\b|\b(?:recruiter|HR) (?:call|screen)\b/iu],
  ["technical", /技术面|专业面试?|\btechnical (?:interview|screen)\b/iu],
  ["phone", /电话(?:面试|沟通|初面)|致电|\b(?:phone|telephone) (?:interview|call|screen)\b/iu],
  ["video", /视频(?:面试|会议|面)|线上面试|远程面试|腾讯会议|飞书(?:会议|视频)|钉钉(?:会议|视频)|\bvideo (?:interview|call)\b|\bzoom\b|\b(?:microsoft )?teams\b|\bgoogle meet\b/iu],
  ["onsite", /现场面试|线下面试|[到来]我?(?:公司|司|店|现场|场)(?:参加)?面试|面试(?:地点|地址)|\bon-?site\b|\bin[- ]person\b/iu],
];

/** The kind of talk, by the words of the notice; the first in the list wins over how it is held. */
export function noticeInterviewType(sentences: readonly NoticeSentence[]): InterviewType {
  const text = sentences.flatMap((item) => item.plain.split(/[，,]/u)).filter((item) => !PAST.test(item)).join("\n");
  return TYPES.find(([, pattern]) => pattern.test(text))?.[0] ?? "other";
}

/** What lies ahead by the words alone, also of a question such as "明天下午方便来面试吗". */
export function noticeSubject(sentences: readonly NoticeSentence[]): "interview" | "test" | null {
  const text = sentences.flatMap((item) => item.plain.split(/[，,]/u)).filter((item) => !PAST.test(item)).join("\n");
  return INTERVIEW.test(text) ? "interview" : TEST.test(text) ? "test" : null;
}

const ROUNDS: readonly [number, RegExp][] = [
  [1, /(?<![一二三四五六七八九十])一面(?!之|积|对)|初试|初面|第\s*[一1]\s*(?:轮|次面)|\bfirst[- ]round\b/iu],
  [2, /(?<![十])二面(?!角)|复试|第\s*[二2]\s*(?:轮|次面)|\bsecond[- ]round\b/iu],
  [3, /(?<![十])三面(?!角)|第\s*[三3]\s*(?:轮|次面)|\bthird[- ]round\b/iu],
  [4, /(?<![十])四面(?!八|体)|第\s*[四4]\s*(?:轮|次面)|\bfourth[- ]round\b/iu],
];

/** The rounds a notice names. */
export function noticeRounds(sentences: readonly NoticeSentence[]): number[] {
  const text = sentences.flatMap((item) => item.plain.split(/[，,]/u)).filter((item) => !PAST.test(item)).join("\n");
  return ROUNDS.filter(([, pattern]) => pattern.test(text)).map(([round]) => round);
}
